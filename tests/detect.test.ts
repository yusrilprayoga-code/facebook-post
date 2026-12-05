import { describe, expect, it } from 'vitest'
import { analyse, hasFixture } from './helpers'

describe('photo region detection', () => {
  it.skipIf(!hasFixture('contoh-sumber-kucing.png'))('cuts the dark caption panel off the source post (cat)', async () => {
    const { img, region, panel, det } = await analyse('contoh-sumber-kucing.png')
    console.log('kucing', { size: [img.width, img.height], region, panel, color: det.panelColor, side: det.panelSide })
    expect(det.panelSide).toBe('bottom')
    // the photo ends where the dark panel starts (~378 of 595)
    expect(region.y + region.h).toBeGreaterThan(355)
    expect(region.y + region.h).toBeLessThan(395)
    expect(region.y).toBeLessThan(10)
  })

  it('finds the white panel of a neotivee post (with the photo strip under it)', async () => {
    const { img, region, panel, det } = await analyse('contoh-neotivee.png')
    console.log('neotivee', { size: [img.width, img.height], region, panel, color: det.panelColor, side: det.panelSide })
    expect(det.panelSide).toBe('bottom')
    // the white panel starts at ~580 of 897
    expect(region.y + region.h).toBeGreaterThan(560)
    expect(region.y + region.h).toBeLessThan(600)
  })
})
