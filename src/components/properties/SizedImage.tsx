'use client'

import Image, { type ImageProps } from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { sizedImageUrl, type ImageSize } from '@/lib/image-url'

/** Muestra la copia pequena de la foto; si no existe (fotos antiguas), usa la original. */
export function SizedImage({ src, size, ...props }: Omit<ImageProps, 'src'> & { src: string; size: ImageSize }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const ref = useRef<HTMLImageElement>(null)
  const url = failedSrc === src ? src : sizedImageUrl(src, size)

  // Si el error ocurre antes de que React se active, onError no llega: se revisa al montar.
  useEffect(() => {
    const img = ref.current
    if (img && img.complete && img.naturalWidth === 0 && url !== src) setFailedSrc(src)
  }, [url, src])

  return <Image {...props} ref={ref} src={url} unoptimized onError={() => url !== src && setFailedSrc(src)} />
}
