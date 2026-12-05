import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { decodeImage, imagePixels, registerFonts } from '../server/utils/raster'
import { detectPhotoRegion, scaleRect } from '../shared/detect'
import { estimateFocus } from '../shared/focus'
import type { PhotoState } from '../shared/types'

export const root = fileURLToPath(new URL('..', import.meta.url))
export const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))
// contoh-sumber-kucing.png (another page's post) stays on the studio laptop and is not in the repo
export const hasFixture = (name: string) => existsSync(fixture(name))

export function setupFonts() {
  registerFonts(fileURLToPath(new URL('../public/fonts', import.meta.url)))
}

/** Decode a fixture, find the photo and its focus, the way the import pipeline does. */
export async function analyse(name: string) {
  const img = await decodeImage(readFileSync(fixture(name)))
  const { px, scale } = imagePixels(img, 360)
  const det = detectPhotoRegion(px)
  const inv = 1 / scale
  const region = scaleRect(det.region, inv, img.width, img.height)
  const focus = estimateFocus(px, det.region)
  const photo: PhotoState = { mediaId: name, width: img.width, height: img.height, region, focus, zoom: 1 }
  return { img, px, det, region, focus, photo, panel: det.panel ? scaleRect(det.panel, inv, img.width, img.height) : null }
}
