/** Marca de agua de las fotos de propiedades. Se aplica en el navegador antes de subir: el servidor no
 * procesa imagenes. Posicion, tamano y angulo cambian en cada foto para que no haya una plantilla comun. */

const LOGO_URL = '/images/marca-agua.png' // logo en blanco sobre transparente
const MAX_SIDE = 1600
const QUALITY = 0.85

const between = (min: number, max: number) => min + Math.random() * (max - min)

let logoPromise: Promise<HTMLImageElement> | null = null

function loadLogo(): Promise<HTMLImageElement> {
  logoPromise ??= new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => {
      logoPromise = null
      reject(new Error('No se pudo cargar el logo de la marca de agua'))
    }
    img.src = LOGO_URL
  })
  return logoPromise
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('El navegador no permite procesar la imagen')
  return { canvas, ctx }
}

/** Logo con sombra fina, para que se lea tanto en paredes claras como oscuras. */
function stamp(logo: HTMLImageElement, width: number): HTMLCanvasElement {
  const height = Math.round((logo.height * width) / logo.width)
  const margin = Math.max(4, Math.round(width / 60))
  const { canvas, ctx } = createCanvas(width + margin * 2, height + margin * 2)
  ctx.shadowColor = 'rgba(0,0,0,0.55)'
  ctx.shadowBlur = margin
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(logo, margin, margin, width, height)
  return canvas
}

export interface WatermarkedPhoto {
  full: File // 1600 px, ficha y ampliada
  card: File // 800 px, tarjetas del listado
  thumb: File // 200 px, tira de miniaturas
}

function toJpeg(canvas: HTMLCanvasElement, quality: number, name: string): Promise<File> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(new File([blob], name, { type: 'image/jpeg' })) : reject(new Error('No se pudo generar la imagen'))),
      'image/jpeg',
      quality
    )
  )
}

function shrink(source: HTMLCanvasElement, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height))
  const { canvas, ctx } = createCanvas(Math.round(source.width * scale), Math.round(source.height * scale))
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

export async function applyWatermark(file: Blob, name = 'foto.jpg'): Promise<WatermarkedPhoto> {
  const [logo, photo] = await Promise.all([loadLogo(), createImageBitmap(file, { imageOrientation: 'from-image' })])
  const scale = Math.min(1, MAX_SIDE / Math.max(photo.width, photo.height))
  const W = Math.round(photo.width * scale)
  const H = Math.round(photo.height * scale)
  const { canvas, ctx } = createCanvas(W, H)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, W, H)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(photo, 0, 0, W, H)
  photo.close()

  const angle = (((Math.random() < 0.5 ? -1 : 1) * between(18, 34)) * Math.PI) / 180

  // Patron denso repetido por toda la foto
  const tile = stamp(logo, Math.round(Math.max(W, H) * 0.19 * between(0.88, 1.12)))
  const stepX = tile.width * 1.18
  const stepY = tile.height * 1.9
  const diagonal = Math.hypot(W, H) + tile.width * 2
  const offsetX = between(0, stepX)
  const offsetY = between(0, stepY)
  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.rotate(angle)
  ctx.globalAlpha = 0.24
  for (let row = 0, y = -diagonal / 2 - offsetY; y < diagonal / 2; row++, y += stepY) {
    for (let x = -diagonal / 2 - offsetX - (row % 2 ? stepX / 2 : 0); x < diagonal / 2; x += stepX) {
      ctx.drawImage(tile, x, y)
    }
  }
  ctx.restore()

  // Logo grande, descentrado al azar
  const main = stamp(logo, Math.round(W * between(0.46, 0.6)))
  const cx = W / 2 + W * between(-0.1, 0.1)
  const cy = H / 2 + H * between(-0.12, 0.16)
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(angle * 0.35)
  ctx.globalAlpha = 0.3
  ctx.drawImage(main, -main.width / 2, -main.height / 2)
  ctx.restore()

  const base = name.replace(/\.[^.]+$/, '')
  const [full, card, thumb] = await Promise.all([
    toJpeg(canvas, QUALITY, base + '.jpg'),
    toJpeg(shrink(canvas, 800), 0.75, base + '-800.jpg'),
    toJpeg(shrink(canvas, 200), 0.75, base + '-200.jpg'),
  ])
  return { full, card, thumb }
}
