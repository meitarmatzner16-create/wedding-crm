// Downscales images in the browser before they are sent or stored.

/** JPEG data URL, at most `max` px on the long side. */
export async function thumbnail(blob: Blob, max = 700, q = 0.55): Promise<string> {
  const bmp = await createImageBitmap(blob)
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const cv = document.createElement('canvas')
  cv.width = Math.round(bmp.width * s)
  cv.height = Math.round(bmp.height * s)
  cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height)
  return cv.toDataURL('image/jpeg', q)
}
