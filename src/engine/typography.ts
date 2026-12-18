import bidiFactory from 'bidi-js'
import type { Font } from 'opentype.js'
import {
  CUTOUT_USABLE_H_MM,
  CUTOUT_USABLE_W_MM,
  NESTING_ANGLES_DEG,
  type CutoutGlyphInput,
  type LayoutGlyph,
  type MaxSizeEstimate,
  type PathCommand,
  type TextLayoutResult,
} from '../types'
import { getFontRefHeightUnits } from './fonts'
import {
  getPathBounds,
  mirrorPathX,
  normalizeOpentypeCommands,
  rotatePath,
  translatePath,
} from './pathMath'

const bidi = bidiFactory()

export interface LayoutOptions {
  letterHeightMm: number
  letterSpacingMm: number
  lineHeight: number
}

/**
 * Determine base paragraph/line direction matching HTML dir="auto" (UAX #9 P2/P3):
 * first strong RTL/AL character -> 'rtl', first strong L character -> 'ltr'.
 */
export function detectLineDirection(line: string): 'ltr' | 'rtl' {
  for (let i = 0; i < line.length; i++) {
    const type = bidi.getBidiCharTypeName(line[i])
    if (type === 'R' || type === 'AL') return 'rtl'
    if (type === 'L') return 'ltr'
  }
  return 'ltr'
}

/**
 * Reorder a logical line into visual left-to-right characters with proper RTL/LTR
 * BiDi runs and mirrored brackets.
 */
export function toVisualLine(line: string): string {
  if (!line) return ''
  const dir = detectLineDirection(line)
  const embedding = bidi.getEmbeddingLevels(line, dir)
  const mirrored = bidi.getMirroredCharactersMap(line, embedding.levels)

  let preMirrored = line
  if (mirrored.size > 0) {
    const chars = line.split('')
    for (const [idx, replacement] of mirrored.entries()) {
      chars[idx] = replacement
    }
    preMirrored = chars.join('')
  }

  return bidi.getReorderedString(preMirrored, embedding)
}

interface RawPositionedGlyph {
  id: string
  char: string
  lineIndex: number
  commands: PathCommand[]
}

/**
 * Compute exact 1:1 physical millimeter vector geometry for upright wall preview,
 * horizontally mirrored alignment stencil, and locally normalized mirrored cutout
 * letters. Every output derives from the exact same opentype.js glyph outlines.
 */
export function layoutText(font: Font, rawText: string, options: LayoutOptions): TextLayoutResult {
  const { letterHeightMm, letterSpacingMm, lineHeight } = options
  const refUnits = getFontRefHeightUnits(font)
  const scale = letterHeightMm / refUnits
  const emSizeMm = scale * font.unitsPerEm

  const lines = rawText.replace(/\r\n/g, '\n').split('\n')
  const lineStepMm = letterHeightMm * lineHeight

  interface LineData {
    lineIndex: number
    baselineY: number
    items: RawPositionedGlyph[]
    lineWidth: number
  }

  const builtLines: LineData[] = []
  let maxLineWidth = 0
  let globalIdCounter = 0

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const visualLine = toVisualLine(lines[lineIdx])
    const baselineY = lineIdx * lineStepMm
    const items: RawPositionedGlyph[] = []

    const chars = Array.from(visualLine)
    let cursorX = 0
    let prevGlyphIndex: number | null = null

    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i]
      const glyphIndex = font.charToGlyphIndex(ch)
      const glyph = font.glyphs.get(glyphIndex)

      if (prevGlyphIndex !== null) {
        const kern = font.getKerningValue(font.glyphs.get(prevGlyphIndex), glyph)
        cursorX += kern * scale
      }

      const advanceMm = (glyph.advanceWidth ?? font.unitsPerEm * 0.5) * scale
      const isWhitespace = /^\s$/.test(ch)

      if (!isWhitespace) {
        const otPath = glyph.getPath(cursorX, baselineY, emSizeMm)
        const cmds = normalizeOpentypeCommands(otPath.commands)

        if (cmds.length > 0) {
          // Attach zero-width combining marks (e.g. Hebrew niqqud) to previous glyph
          if (advanceMm === 0 && items.length > 0) {
            items[items.length - 1].commands.push(...cmds)
            items[items.length - 1].char += ch
          } else {
            items.push({
              id: `g-${lineIdx}-${globalIdCounter++}`,
              char: ch,
              lineIndex: lineIdx,
              commands: cmds,
            })
          }
        }
      }

      cursorX += advanceMm
      if (i < chars.length - 1 && advanceMm > 0) {
        cursorX += letterSpacingMm
      }
      prevGlyphIndex = glyphIndex
    }

    const lineWidth = Math.max(0, cursorX)
    if (lineWidth > maxLineWidth) maxLineWidth = lineWidth
    builtLines.push({ lineIndex: lineIdx, baselineY, items, lineWidth })
  }

  // Center each line horizontally relative to maxLineWidth and compute tight ink bounds
  const centeredRaw: RawPositionedGlyph[] = []
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const line of builtLines) {
    const centerShiftX = (maxLineWidth - line.lineWidth) / 2
    for (const item of line.items) {
      const shifted = translatePath(item.commands, centerShiftX, 0)
      const bb = getPathBounds(shifted)
      if (bb.width > 0 || bb.height > 0) {
        if (bb.minX < minX) minX = bb.minX
        if (bb.minY < minY) minY = bb.minY
        if (bb.maxX > maxX) maxX = bb.maxX
        if (bb.maxY > maxY) maxY = bb.maxY
        centeredRaw.push({ ...item, commands: shifted })
      }
    }
  }

  if (centeredRaw.length === 0 || !Number.isFinite(minX)) {
    return {
      glyphs: [],
      blockWidthMm: 0,
      blockHeightMm: 0,
      lineBaselinesMm: [],
      tallestGlyphMm: 0,
      widestGlyphMm: 0,
      emSizeMm,
      letterHeightMm,
    }
  }

  const blockWidthMm = maxX - minX
  const blockHeightMm = maxY - minY
  const lineBaselinesMm = builtLines.map((l) => l.baselineY - minY)

  let tallestGlyphMm = 0
  let widestGlyphMm = 0

  const glyphs: LayoutGlyph[] = centeredRaw.map((item) => {
    const uprightCommands = translatePath(item.commands, -minX, -minY)
    const bbox = getPathBounds(uprightCommands)
    // Horizontally mirror entire text block around vertical center (x -> blockWidthMm - x)
    const mirroredCommands = mirrorPathX(uprightCommands, blockWidthMm / 2)
    const mirroredBBox = getPathBounds(mirroredCommands)
    // Local mirrored shape normalized to (0, 0) — 100% congruent to its stencil outline
    const localMirroredCommands = translatePath(
      mirroredCommands,
      -mirroredBBox.minX,
      -mirroredBBox.minY,
    )

    if (bbox.height > tallestGlyphMm) tallestGlyphMm = bbox.height
    if (bbox.width > widestGlyphMm) widestGlyphMm = bbox.width

    return {
      id: item.id,
      char: item.char,
      lineIndex: item.lineIndex,
      uprightCommands,
      mirroredCommands,
      localMirroredCommands,
      localWidthMm: mirroredBBox.width,
      localHeightMm: mirroredBBox.height,
      bbox,
    }
  })

  return {
    glyphs,
    blockWidthMm,
    blockHeightMm,
    lineBaselinesMm,
    tallestGlyphMm,
    widestGlyphMm,
    emSizeMm,
    letterHeightMm,
  }
}

/**
 * Dynamically compute the largest letterHeightMm at which EVERY character in `rawText`
 * still fits inside a single printable A4 page (accounting for printer margins and
 * the 5 mm cutting safety margin, allowing optimal rotation from NESTING_ANGLES_DEG).
 */
export function computeMaxTextSizeMm(font: Font, rawText: string): MaxSizeEstimate {
  const refUnits = getFontRefHeightUnits(font)
  const unitEmSize = font.unitsPerEm / refUnits // emSize when letterHeightMm = 1

  // Reserve a 1 mm discretization cushion so integer pixel rasterization always fits
  const safeW = CUTOUT_USABLE_W_MM - 1
  const safeH = CUTOUT_USABLE_H_MM - 1

  const seen = new Set<string>()
  let globalMax = 260 // practical cap when text is empty or tiny punctuation only
  let limitingChar: string | null = null

  for (const ch of Array.from(rawText)) {
    if (/^\s$/.test(ch) || seen.has(ch)) continue
    seen.add(ch)

    const idx = font.charToGlyphIndex(ch)
    const glyph = font.glyphs.get(idx)
    const otPath = glyph.getPath(0, 0, unitEmSize)
    const cmds = normalizeOpentypeCommands(otPath.commands)
    if (cmds.length === 0) continue

    let bestForChar = 0
    for (const angle of NESTING_ANGLES_DEG) {
      const rotated = rotatePath(cmds, angle)
      const bb = getPathBounds(rotated)
      if (bb.width <= 0 || bb.height <= 0) continue
      const fitScale = Math.min(safeW / bb.width, safeH / bb.height)
      if (fitScale > bestForChar) {
        bestForChar = fitScale
      }
    }

    if (bestForChar > 0 && bestForChar < globalMax) {
      globalMax = bestForChar
      limitingChar = ch
    }
  }

  return {
    maxLetterHeightMm: Math.max(20, Math.floor(globalMax)),
    limitingChar,
  }
}

/**
 * Convert laid-out glyphs into compact cutout nesting inputs.
 */
export function toCutoutInputs(layout: TextLayoutResult, fontId: string): CutoutGlyphInput[] {
  return layout.glyphs.map((g) => ({
    id: g.id,
    char: g.char,
    shapeKey: `${fontId}:${layout.letterHeightMm.toFixed(2)}:${g.char}`,
    commands: g.localMirroredCommands,
    widthMm: g.localWidthMm,
    heightMm: g.localHeightMm,
  }))
}
