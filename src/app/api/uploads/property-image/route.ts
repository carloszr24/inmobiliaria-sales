import { mkdir, unlink, writeFile } from 'fs/promises'
import path from 'path'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminTokenFromRequest, verifyAdminSessionToken } from '@/lib/admin-session'
import { variantPaths } from '@/lib/image-url'
import { createSupabaseAdmin, isSupabaseConfigured, PROPERTY_IMAGES_BUCKET } from '@/lib/supabase-server'

const MAX_BYTES = 5 * 1024 * 1024
const MAX_VARIANT_BYTES = 1024 * 1024
// Las fotos tienen nombre unico (uuid) y nunca cambian: el navegador puede guardarlas un ano
const CACHE_SECONDS = '31536000'
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

function unauthorized() {
  return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
}

function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 })
}

function getExt(file: File): string {
  const byType: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  }
  return byType[file.type] || 'jpg'
}

function publicImagesDir(...segments: string[]) {
  return path.join(process.cwd(), 'public', 'images', ...segments)
}

async function uploadToSupabase(objectPath: string, file: File, variants: File[]) {
  const supabase = createSupabaseAdmin()
  const buffer = Buffer.from(await file.arrayBuffer())
  const { error } = await supabase.storage.from(PROPERTY_IMAGES_BUCKET).upload(objectPath, buffer, {
    contentType: file.type,
    cacheControl: CACHE_SECONDS,
    upsert: false,
  })
  if (error) throw error
  // Las copias pequenas no son imprescindibles: si fallan, la web usa la foto grande
  const paths = variantPaths(objectPath)
  for (let i = 0; i < variants.length; i++) {
    const { error: variantError } = await supabase.storage
      .from(PROPERTY_IMAGES_BUCKET)
      .upload(paths[i], Buffer.from(await variants[i].arrayBuffer()), { contentType: 'image/jpeg', cacheControl: CACHE_SECONDS, upsert: false })
    if (variantError) console.error('Error subiendo copia pequena:', variantError)
  }
  const { data } = supabase.storage.from(PROPERTY_IMAGES_BUCKET).getPublicUrl(objectPath)
  return data.publicUrl
}

export async function POST(request: NextRequest) {
  if (!verifyAdminSessionToken(getAdminTokenFromRequest(request))) {
    return unauthorized()
  }

  const propertyId = request.nextUrl.searchParams.get('propertyId')?.trim()
  if (!propertyId) return badRequest('Falta propertyId')

  const form = await request.formData()
  const file = form.get('file')
  if (!(file instanceof File)) return badRequest('Falta file')
  if (!ALLOWED_TYPES.has(file.type)) return badRequest('Tipo no permitido (jpg/png/webp)')
  if (file.size > MAX_BYTES) return badRequest('La imagen supera 5MB. Comprímela antes en tinypng.com')

  // Copias pequenas que genera el panel (tarjetas 800 px y miniaturas 200 px); solo si la foto es JPEG
  const variants: File[] = []
  for (const key of ['card', 'thumb']) {
    const variant = form.get(key)
    if (variant instanceof File && variant.type === 'image/jpeg' && variant.size <= MAX_VARIANT_BYTES) variants.push(variant)
  }

  const ext = getExt(file)
  const objectPath = `properties/${propertyId}/${crypto.randomUUID()}.${ext}`
  const withVariants = ext === 'jpg' && variants.length === 2 ? variants : []

  if (isSupabaseConfigured()) {
    try {
      const publicUrl = await uploadToSupabase(objectPath, file, withVariants)
      return NextResponse.json({ url: publicUrl, path: objectPath })
    } catch (error) {
      console.error('Error subiendo imagen a Supabase:', error)
      return NextResponse.json({ error: 'No se pudo guardar la imagen' }, { status: 500 })
    }
  }

  const diskPath = publicImagesDir(objectPath)
  try {
    await mkdir(path.dirname(diskPath), { recursive: true })
    await writeFile(diskPath, Buffer.from(await file.arrayBuffer()))
    const variantFiles = variantPaths(objectPath)
    for (let i = 0; i < withVariants.length; i++) {
      await writeFile(publicImagesDir(variantFiles[i]), Buffer.from(await withVariants[i].arrayBuffer()))
    }
  } catch {
    return NextResponse.json(
      { error: 'No se pudo guardar la imagen en el servidor. Añade las fotos en public/images/.' },
      { status: 500 }
    )
  }

  const publicUrl = `/images/${objectPath}`
  return NextResponse.json({ url: publicUrl, path: objectPath })
}

export async function DELETE(request: NextRequest) {
  if (!verifyAdminSessionToken(getAdminTokenFromRequest(request))) {
    return unauthorized()
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    body = null
  }

  const objectPath = (body as { path?: string } | null)?.path?.trim()
  if (!objectPath) return badRequest('Falta path')
  if (!objectPath.startsWith('properties/')) return badRequest('Ruta no valida')

  if (isSupabaseConfigured()) {
    try {
      const supabase = createSupabaseAdmin()
      const { error } = await supabase.storage.from(PROPERTY_IMAGES_BUCKET).remove([objectPath, ...variantPaths(objectPath)])
      if (error) throw error
      return NextResponse.json({ ok: true })
    } catch (error) {
      console.error('Error eliminando imagen de Supabase:', error)
      return NextResponse.json({ error: 'No se pudo eliminar la imagen' }, { status: 500 })
    }
  }

  try {
    await unlink(publicImagesDir(objectPath))
    await Promise.all(variantPaths(objectPath).map((p) => unlink(publicImagesDir(p)).catch(() => undefined)))
  } catch {
    return NextResponse.json({ error: 'No se pudo eliminar la imagen' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
