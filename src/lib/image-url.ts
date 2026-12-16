export type ImageSize = 'card' | 'thumb'

const SUFFIX: Record<ImageSize, string> = { card: '-800', thumb: '-200' }

/** Las fotos de propiedades se guardan junto a dos copias pequenas: foto.jpg, foto-800.jpg (tarjetas) y
 * foto-200.jpg (miniaturas). Asi el listado no descarga la foto entera de cada propiedad. */
export function sizedImageUrl(url: string, size: ImageSize): string {
  if (!/\/properties\/[^/]+\/[^/]+\.jpg$/i.test(url)) return url
  return url.replace(/\.jpg$/i, `${SUFFIX[size]}.jpg`)
}

/** Rutas de las copias pequenas de una foto, para borrarlas junto a ella. */
export function variantPaths(objectPath: string): string[] {
  if (!/\.jpg$/i.test(objectPath)) return []
  return (Object.keys(SUFFIX) as ImageSize[]).map((size) => objectPath.replace(/\.jpg$/i, `${SUFFIX[size]}.jpg`))
}
