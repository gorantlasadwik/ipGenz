// Estimate symmetric letterbox and pillarbox margins on a low-resolution
// snapshot. Ignore black transitions and reject one-sided dark scenery.
export function frameBounds(data: Uint8ClampedArray, width: number, height: number) {
  const lit = (x: number, y: number) => {
    const i = (y * width + x) * 4
    return Math.max(data[i], data[i + 1], data[i + 2]) > 30
  }
  let light = 0
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if (lit(x, y)) light++
  if (light < width * height * 0.15) return
  function bars(rows: boolean) {
    const across = rows ? width : height
    const depth = rows ? height : width
    function edge(reverse: boolean) {
      for (let n = 0; n < depth * 0.32; n++) {
        const p = reverse ? depth - 1 - n : n
        let bright = 0
        for (let a = 0; a < across; a++) if (rows ? lit(a, p) : lit(p, a)) bright++
        if (bright > across * 0.045) return n
      }
      return 0
    }
    const start = edge(false)
    const end = edge(true)
    return Math.abs(start - end) <= 2 ? Math.min(start, end) / depth : 0
  }
  return { x: bars(false), y: bars(true) }
}

export function frameScale(mode: string, media: number, screen: number, x: number, y: number) {
  const width = Math.min(media / screen, 1)
  const height = Math.min(screen / media, 1)
  if (mode.includes(':')) {
    const [a, b] = mode.split(':').map(Number)
    return [Math.min(a / b / screen, 1) / width, Math.min(screen * b / a, 1) / height]
  }
  if (mode === 'Stretch') return [1 / width, 1 / height]
  if (mode === 'Fill' || mode === 'Auto crop') {
    const fill = Math.max(1 / (width * (1 - 2 * x)), 1 / (height * (1 - 2 * y)))
    return [fill, fill]
  }
  return [1, 1]
}
