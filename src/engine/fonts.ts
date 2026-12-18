import opentype, { type Font } from 'opentype.js'
import { CURATED_FONTS, type CuratedFont } from '../types'

const fontCache = new Map<string, Font>()
const fontPromises = new Map<string, Promise<Font>>()
const refHeightCache = new WeakMap<Font, number>()

export function getCuratedFont(fontId: string): CuratedFont {
  return CURATED_FONTS.find((f) => f.id === fontId) ?? CURATED_FONTS[0]
}

/**
 * Load a curated bundled TTF font using a relative path so GitHub Pages subpath
 * hosting works without hardcoded root URLs.
 */
export async function loadCuratedFont(fontId: string): Promise<Font> {
  const meta = getCuratedFont(fontId)
  const cached = fontCache.get(meta.id)
  if (cached) return cached

  const inflight = fontPromises.get(meta.id)
  if (inflight) return inflight

  const url = `./fonts/${meta.file}`
  const promise = fetch(url)
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`Failed to load font ${meta.name} (${res.status})`)
      }
      const buffer = await res.arrayBuffer()
      const parsed = opentype.parse(buffer)
      fontCache.set(meta.id, parsed)

      // Also register as a browser FontFace so the textarea can optionally preview it
      if (typeof FontFace !== 'undefined' && typeof document !== 'undefined') {
        try {
          const face = new FontFace(meta.cssFamily, buffer, { weight: String(meta.cssWeight) })
          await face.load()
          document.fonts.add(face)
        } catch {
          // Non-fatal: SVG/PDF outputs use opentype.js vector paths directly
        }
      }
      return parsed
    })
    .catch((err) => {
      fontPromises.delete(meta.id)
      throw err
    })

  fontPromises.set(meta.id, promise)
  return promise
}

/**
 * Returns the physical reference letter height (in font units) representing a standard
 * capital / Hebrew block letter so that setting "Text Size = 150 mm" produces letters
 * that are genuinely ~150 mm tall on paper.
 */
export function getFontRefHeightUnits(font: Font): number {
  const cached = refHeightCache.get(font)
  if (cached !== undefined) return cached

  // Measure actual visual height of reference block characters ('H' and 'מ')
  const sampleChars = ['H', 'מ', 'ש', 'A']
  const heights: number[] = []
  for (const ch of sampleChars) {
    const idx = font.charToGlyphIndex(ch)
    if (idx > 0) {
      const glyph = font.glyphs.get(idx)
      const path = glyph.getPath(0, 0, font.unitsPerEm)
      const bb = path.getBoundingBox()
      const h = bb.y2 - bb.y1
      if (h > 0) heights.push(h)
    }
  }

  let refHeight = font.unitsPerEm * 0.72
  if (heights.length > 0) {
    // Use the average of measured Latin cap and Hebrew block height
    refHeight = heights.reduce((a, b) => a + b, 0) / heights.length
  }

  refHeightCache.set(font, refHeight)
  return refHeight
}
