import { images } from '../images'

export function assets(path: string) {
  const direct = images[path.replace(/\.[^/.]+$/, '')]
  if (direct) return direct

  const baseName = path.split('/').pop()?.replace(/\.[^/.]+$/, '') ?? ''
  return images[baseName] ?? undefined
}