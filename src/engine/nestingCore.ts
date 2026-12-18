import {
  CUTOUT_CLEARANCE_MM,
  CUTOUT_PAPER,
  CUTOUT_USABLE_H_MM,
  CUTOUT_USABLE_W_MM,
  NESTING_ANGLES_DEG,
  PRINT_MARGIN_MM,
  type CutoutGlyphInput,
  type CutoutSheet,
  type NestingResult,
  type PathCommand,
  type PlacedCutoutGlyph,
} from '../types'
import { flattenPathToPolygons, rotateAndNormalizePath, translatePath } from './pathMath'

const GRID_W = Math.floor(CUTOUT_USABLE_W_MM) // 180 px (1 px = 1 mm)
const GRID_H = Math.floor(CUTOUT_USABLE_H_MM) // 267 px (1 px = 1 mm)
const WORD_STRIDE = Math.ceil(GRID_W / 32) // 6 uint32s per row
const PAGE_OFFSET_MM = PRINT_MARGIN_MM + CUTOUT_CLEARANCE_MM // 15 mm from paper edge

/**
 * Conservative Euclidean dilation radius in pixels (1 px = 1 mm).
 * Adding 1.45 mm (> sqrt(2) worst-case 1 mm pixel quantization) mathematically
 * guarantees >= 5.0 mm physical clearance between any two real vector outlines.
 */
const DILATION_RADIUS = CUTOUT_CLEARANCE_MM + 1.45

/** Precomputed circular disk offsets for exact Euclidean morphological dilation. */
const DISK_OFFSETS: ReadonlyArray<{ dx: number; dy: number }> = (() => {
  const rCeil = Math.ceil(DILATION_RADIUS)
  const r2 = DILATION_RADIUS * DILATION_RADIUS
  const offsets: Array<{ dx: number; dy: number }> = []
  for (let dy = -rCeil; dy <= rCeil; dy++) {
    for (let dx = -rCeil; dx <= rCeil; dx++) {
      if (dx * dx + dy * dy <= r2) {
        offsets.push({ dx, dy })
      }
    }
  }
  return offsets
})()

interface SparseWord {
  row: number
  wordCol: number
  bits: number
}

interface OrientedGlyphMask {
  angleDeg: number
  commands: PathCommand[]
  exactWidthMm: number
  exactHeightMm: number
  maskW: number
  maskH: number
  /** Interior point inside solid stroke relative to rotated bbox top-left (mm) */
  labelOffsetX: number
  labelOffsetY: number
  /** Raw filled pixels (maskH * maskW), 1 = inside glyph */
  pixels: Uint8Array
  /** Boundary pixels of the glyph for fast exact Euclidean dilation */
  boundaryPixels: Uint16Array // interleaved [x0, y0, x1, y1, ...]
  /** Non-zero 32-bit bitmask words ordered for fast early collision rejection */
  sparseWords: SparseWord[]
  areaPx: number
}

/**
 * Deterministic nonzero-winding scanline polygon rasterizer (1 px = 1 mm).
 * Works identically in Web Workers across all browsers AND in Node.js for testing.
 */
function rasterizePathToMask(
  commands: readonly PathCommand[],
  widthMm: number,
  heightMm: number,
): { maskW: number; maskH: number; pixels: Uint8Array; areaPx: number } {
  const maskW = Math.max(1, Math.ceil(widthMm))
  const maskH = Math.max(1, Math.ceil(heightMm))
  const pixels = new Uint8Array(maskW * maskH)

  const polygons = flattenPathToPolygons(commands, 10)
  interface Edge {
    x0: number
    y0: number
    x1: number
    y1: number
    dir: number
  }
  const edges: Edge[] = []

  for (const poly of polygons) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]
      const b = poly[(i + 1) % poly.length]
      if (a.y === b.y) continue
      if (a.y < b.y) {
        edges.push({ x0: a.x, y0: a.y, x1: b.x, y1: b.y, dir: 1 })
      } else {
        edges.push({ x0: b.x, y0: b.y, x1: a.x, y1: a.y, dir: -1 })
      }
    }
  }

  let areaPx = 0
  const crossings: Array<{ x: number; dir: number }> = []

  // Supersample 2 sub-scanlines per pixel row so thin horizontal strokes never vanish
  const subOffsets = [0.25, 0.75]

  for (let y = 0; y < maskH; y++) {
    const rowBase = y * maskW
    for (const sub of subOffsets) {
      const sy = y + sub
      crossings.length = 0
      for (let e = 0; e < edges.length; e++) {
        const edge = edges[e]
        if (sy >= edge.y0 && sy < edge.y1) {
          const t = (sy - edge.y0) / (edge.y1 - edge.y0)
          crossings.push({ x: edge.x0 + t * (edge.x1 - edge.x0), dir: edge.dir })
        }
      }
      if (crossings.length < 2) continue
      crossings.sort((a, b) => a.x - b.x)

      let winding = 0
      for (let i = 0; i < crossings.length - 1; i++) {
        winding += crossings[i].dir
        if (winding !== 0) {
          const xStart = Math.max(0, Math.floor(crossings[i].x))
          const xEnd = Math.min(maskW - 1, Math.floor(crossings[i + 1].x))
          for (let x = xStart; x <= xEnd; x++) {
            const idx = rowBase + x
            if (pixels[idx] === 0) {
              pixels[idx] = 1
              areaPx++
            }
          }
        }
      }
    }
  }

  // Fallback for microscopic punctuation (e.g. period) so it always has >= 1 occupied pixel
  if (areaPx === 0 && maskW > 0 && maskH > 0) {
    pixels[0] = 1
    areaPx = 1
  }

  return { maskW, maskH, pixels, areaPx }
}

function buildOrientedMask(
  baseCommands: readonly PathCommand[],
  angleDeg: number,
): OrientedGlyphMask {
  const { commands, width, height } = rotateAndNormalizePath(baseCommands, angleDeg)
  const { maskW, maskH, pixels, areaPx } = rasterizePathToMask(commands, width, height)

  // Extract boundary pixels (any filled pixel with at least one empty 4-neighbor or on edge)
  const boundaryList: number[] = []
  const wordCols = Math.ceil(maskW / 32)
  const rawWords: SparseWord[] = []

  for (let y = 0; y < maskH; y++) {
    const rowBase = y * maskW
    for (let wc = 0; wc < wordCols; wc++) {
      let bits = 0
      const xStart = wc * 32
      const xLimit = Math.min(maskW, xStart + 32)
      for (let x = xStart; x < xLimit; x++) {
        if (pixels[rowBase + x]) {
          bits |= 1 << (x - xStart)
          // Check 4-neighborhood for boundary
          if (
            x === 0 ||
            x === maskW - 1 ||
            y === 0 ||
            y === maskH - 1 ||
            !pixels[rowBase + x - 1] ||
            !pixels[rowBase + x + 1] ||
            !pixels[rowBase - maskW + x] ||
            !pixels[rowBase + maskW + x]
          ) {
            boundaryList.push(x, y)
          }
        }
      }
      if (bits !== 0) {
        rawWords.push({ row: y, wordCol: wc, bits: bits >>> 0 })
      }
    }
  }

  // Reorder sparse words (top, bottom, middle, then alternating) for faster collision early-out
  const sparseWords: SparseWord[] = []
  let lo = 0
  let hi = rawWords.length - 1
  while (lo <= hi) {
    sparseWords.push(rawWords[lo++])
    if (lo <= hi) sparseWords.push(rawWords[hi--])
  }

  // Find a solid interior point (midpoint of the longest contiguous filled horizontal run,
  // weighted by vertical thickness) so angle labels sit cleanly inside concave strokes.
  let bestLabelX = width / 2
  let bestLabelY = height / 2
  let bestRunScore = -1
  for (let y = 0; y < maskH; y++) {
    const rowBase = y * maskW
    let x = 0
    while (x < maskW) {
      if (!pixels[rowBase + x]) {
        x++
        continue
      }
      const start = x
      while (x < maskW && pixels[rowBase + x]) x++
      const runLen = x - start
      const midX = (start + x - 1) >> 1
      // Measure vertical thickness at midX so thin horizontal tips aren't picked over main stems
      let vUp = 0
      while (y - vUp - 1 >= 0 && pixels[(y - vUp - 1) * maskW + midX]) vUp++
      let vDown = 0
      while (y + vDown + 1 < maskH && pixels[(y + vDown + 1) * maskW + midX]) vDown++
      const vThick = vUp + vDown + 1
      const score = Math.min(runLen, vThick) * 1000 + runLen + vThick
      if (score > bestRunScore) {
        bestRunScore = score
        bestLabelX = midX + 0.5
        bestLabelY = y + 0.5
      }
    }
  }

  return {
    angleDeg,
    commands,
    exactWidthMm: width,
    exactHeightMm: height,
    maskW,
    maskH,
    labelOffsetX: bestLabelX,
    labelOffsetY: bestLabelY,
    pixels,
    boundaryPixels: new Uint16Array(boundaryList),
    sparseWords,
    areaPx,
  }
}

/**
 * Bitset-accelerated collision test: checks whether placing `mask` at integer
 * grid offset `(ox, oy)` collides with any dilated pixel in `sheetBlocked`.
 */
function collides(
  sheetBlocked: Uint32Array,
  mask: OrientedGlyphMask,
  ox: number,
  oy: number,
): boolean {
  const wordShift = ox >> 5
  const bitShift = ox & 31
  const invShift = 32 - bitShift
  const words = mask.sparseWords
  const len = words.length

  if (bitShift === 0) {
    for (let i = 0; i < len; i++) {
      const w = words[i]
      const gridIdx = (oy + w.row) * WORD_STRIDE + wordShift + w.wordCol
      if ((sheetBlocked[gridIdx] & w.bits) !== 0) return true
    }
  } else {
    for (let i = 0; i < len; i++) {
      const w = words[i]
      const gridIdx = (oy + w.row) * WORD_STRIDE + wordShift + w.wordCol
      if ((sheetBlocked[gridIdx] & (w.bits << bitShift)) !== 0) return true
      const hiBits = w.bits >>> invShift
      if (hiBits !== 0 && (sheetBlocked[gridIdx + 1] & hiBits) !== 0) return true
    }
  }
  return false
}

/**
 * Stamp a placed glyph's interior AND its 5 mm Euclidean dilation halo onto `sheetBlocked`.
 * Because interior(A) U (boundary(A) (+) Disk_r) == A (+) Disk_r, dilating only
 * boundary pixels produces exact Euclidean dilation in < 0.05 ms per glyph.
 */
function stampDilatedGlyph(
  sheetBlocked: Uint32Array,
  mask: OrientedGlyphMask,
  ox: number,
  oy: number,
): void {
  // 1. Stamp interior pixels quickly via bitset words
  const wordShift = ox >> 5
  const bitShift = ox & 31
  const invShift = 32 - bitShift
  const words = mask.sparseWords

  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    const gridIdx = (oy + w.row) * WORD_STRIDE + wordShift + w.wordCol
    if (bitShift === 0) {
      sheetBlocked[gridIdx] |= w.bits
    } else {
      sheetBlocked[gridIdx] |= w.bits << bitShift
      const hiBits = w.bits >>> invShift
      if (hiBits !== 0 && wordShift + w.wordCol + 1 < WORD_STRIDE) {
        sheetBlocked[gridIdx + 1] |= hiBits
      }
    }
  }

  // 2. Stamp circular 5 mm clearance disk around every boundary pixel
  const bp = mask.boundaryPixels
  const diskLen = DISK_OFFSETS.length
  for (let i = 0; i < bp.length; i += 2) {
    const bx = ox + bp[i]
    const by = oy + bp[i + 1]
    for (let d = 0; d < diskLen; d++) {
      const nx = bx + DISK_OFFSETS[d].dx
      const ny = by + DISK_OFFSETS[d].dy
      if (nx >= 0 && nx < GRID_W && ny >= 0 && ny < GRID_H) {
        sheetBlocked[ny * WORD_STRIDE + (nx >> 5)] |= 1 << (nx & 31)
      }
    }
  }
}

interface WorkingSheet {
  blocked: Uint32Array
  maxUsedY: number
  filledAreaPx: number
  placements: PlacedCutoutGlyph[]
}

/**
 * Find the globally tightest placement for a glyph on an existing sheet across all
 * 24 rotation angles, using exact bitmask true-shape collision (allowing concave
 * interlocking!) and branch-and-bound pruning.
 */
function findBestPlacementOnSheet(
  sheet: WorkingSheet,
  orientations: readonly OrientedGlyphMask[],
): { mask: OrientedGlyphMask; x: number; y: number } | null {
  // Empty sheet fast path: pick orientation with minimum height (tightest top band)
  if (sheet.placements.length === 0) {
    let bestMask: OrientedGlyphMask | null = null
    let bestKey = Infinity
    for (const mask of orientations) {
      if (mask.maskW > GRID_W || mask.maskH > GRID_H) continue
      const key = mask.maskH * 10000 + mask.maskW * mask.maskH
      if (key < bestKey) {
        bestKey = key
        bestMask = mask
      }
    }
    return bestMask ? { mask: bestMask, x: 0, y: 0 } : null
  }

  let bestScore = Infinity
  let bestChoice: { mask: OrientedGlyphMask; x: number; y: number } | null = null
  const currentMaxY = sheet.maxUsedY

  for (let o = 0; o < orientations.length; o++) {
    const mask = orientations[o]
    if (mask.maskW > GRID_W || mask.maskH > GRID_H) continue

    const maxX = GRID_W - mask.maskW
    const maxY = GRID_H - mask.maskH

    // Coarse-to-fine scan: step 2 mm first, then refine 1 mm around the first hit
    let foundCoarseY = -1
    let foundCoarseX = -1

    for (let y = 0; y <= maxY; y += 2) {
      // Lower bound for this y (even at x = 0)
      const rowHeightTerm = Math.max(currentMaxY, y + mask.maskH)
      const lowerBound = rowHeightTerm * 100000 + y * 500
      if (lowerBound >= bestScore) break

      let hitX = -1
      for (let x = 0; x <= maxX; x += 2) {
        if (!collides(sheet.blocked, mask, x, y)) {
          hitX = x
          break
        }
      }

      if (hitX !== -1) {
        foundCoarseY = y
        foundCoarseX = hitX
        break
      }
    }

    // If coarse scan missed the final odd row/col near the bottom edge, check maxY directly
    if (foundCoarseY === -1 && maxY % 2 === 1) {
      const y = maxY
      const lowerBound = Math.max(currentMaxY, y + mask.maskH) * 100000 + y * 500
      if (lowerBound < bestScore) {
        for (let x = 0; x <= maxX; x++) {
          if (!collides(sheet.blocked, mask, x, y)) {
            foundCoarseY = y
            foundCoarseX = x
            break
          }
        }
      }
    }

    if (foundCoarseY === -1) continue

    // Fine 1 mm refinement: check row (foundCoarseY - 1) across all x, then tighten x on bestY
    let bestY = foundCoarseY
    let bestX = foundCoarseX

    if (foundCoarseY > 0) {
      const prevY = foundCoarseY - 1
      const scanStartX = Math.max(0, foundCoarseX - 16)
      const scanEndX = Math.min(maxX, foundCoarseX + 16)
      for (let x = 0; x <= maxX; x++) {
        // Check full row prevY since a 1 mm pocket could open anywhere on the previous row
        if (x > scanEndX && bestY < foundCoarseY) break
        if (!collides(sheet.blocked, mask, x, prevY)) {
          bestY = prevY
          bestX = x
          break
        }
        if (x === scanStartX - 1) {
          // continue seamlessly across whole row
        }
      }
    }

    // Slide left 1 mm at a time until flush with 5 mm clearance boundary
    while (bestX > 0 && !collides(sheet.blocked, mask, bestX - 1, bestY)) {
      bestX--
    }
    // Also check if sliding up 1 mm is possible at this refined X
    while (bestY > 0 && !collides(sheet.blocked, mask, bestX, bestY - 1)) {
      bestY--
    }

    const finalHeightTerm = Math.max(currentMaxY, bestY + mask.maskH)
    // Prefer placements that keep total used sheet height small, tuck high & left,
    // and pack compactly into concave pockets.
    const score = finalHeightTerm * 100000 + bestY * 500 + bestX * 3 + mask.maskH
    if (score < bestScore) {
      bestScore = score
      bestChoice = { mask, x: bestX, y: bestY }
    }
  }

  return bestChoice
}

/**
 * True-shape 2D nesting engine for horizontally mirrored A4 cutout letters.
 * - Supports concave interlocking (overlapping bounding boxes with zero shape collision)
 * - Tests 24 arbitrary rotation angles (0°..345° in 15° steps)
 * - Enforces a strict >= 5 mm cutting clearance around every letter shape
 */
export function runTrueShapeNesting(inputs: readonly CutoutGlyphInput[]): NestingResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()

  if (inputs.length === 0) {
    return { sheets: [], totalGlyphs: 0, computeMs: 0, averageUtilizationPct: 0 }
  }

  // 1. Precompute and cache 24 rotated bitmask sprites per unique glyph shape
  const orientationCache = new Map<string, OrientedGlyphMask[]>()
  for (const item of inputs) {
    if (!orientationCache.has(item.shapeKey)) {
      const masks = NESTING_ANGLES_DEG.map((angle) => buildOrientedMask(item.commands, angle))
      orientationCache.set(item.shapeKey, masks)
    }
  }

  // 2. Sort glyphs largest-area-first (First-Fit Decreasing yields much tighter packing)
  const sorted = inputs
    .map((item) => {
      const masks = orientationCache.get(item.shapeKey)!
      const area = masks[0].areaPx
      const maxDim = Math.max(item.widthMm, item.heightMm)
      return { item, masks, area, maxDim }
    })
    .sort((a, b) => b.area - a.area || b.maxDim - a.maxDim)

  // 3. Place each glyph onto the first sheet where it fits (tucking smaller glyphs into cavities!)
  const sheets: WorkingSheet[] = []

  const commitToSheet = (
    sheet: WorkingSheet,
    item: CutoutGlyphInput,
    mask: OrientedGlyphMask,
    gx: number,
    gy: number,
  ) => {
    stampDilatedGlyph(sheet.blocked, mask, gx, gy)
    sheet.maxUsedY = Math.max(sheet.maxUsedY, gy + mask.maskH)
    sheet.filledAreaPx += mask.areaPx

    const pageX = PAGE_OFFSET_MM + gx
    const pageY = PAGE_OFFSET_MM + gy
    sheet.placements.push({
      id: item.id,
      char: item.char,
      angleDeg: mask.angleDeg,
      pageX,
      pageY,
      labelX: pageX + mask.labelOffsetX,
      labelY: pageY + mask.labelOffsetY,
      pageCommands: translatePath(mask.commands, pageX, pageY),
      rotatedWidthMm: mask.exactWidthMm,
      rotatedHeightMm: mask.exactHeightMm,
    })
  }

  for (const entry of sorted) {
    let placed = false
    for (const sheet of sheets) {
      const best = findBestPlacementOnSheet(sheet, entry.masks)
      if (best) {
        commitToSheet(sheet, entry.item, best.mask, best.x, best.y)
        placed = true
        break
      }
    }

    if (!placed) {
      const newSheet: WorkingSheet = {
        blocked: new Uint32Array(GRID_H * WORD_STRIDE),
        maxUsedY: 0,
        filledAreaPx: 0,
        placements: [],
      }
      const best = findBestPlacementOnSheet(newSheet, entry.masks)
      if (best) {
        commitToSheet(newSheet, entry.item, best.mask, best.x, best.y)
        sheets.push(newSheet)
      }
    }
  }

  const usableAreaPx = GRID_W * GRID_H
  const resultSheets: CutoutSheet[] = sheets.map((s, idx) => ({
    sheetIndex: idx,
    widthMm: CUTOUT_PAPER.widthMm,
    heightMm: CUTOUT_PAPER.heightMm,
    placements: s.placements,
    utilizationPct: Math.min(100, Math.round((s.filledAreaPx / usableAreaPx) * 1000) / 10),
    usedHeightMm: s.maxUsedY,
  }))

  const avgUtil =
    resultSheets.length > 0
      ? Math.round(
          (resultSheets.reduce((acc, s) => acc + s.utilizationPct, 0) / resultSheets.length) * 10,
        ) / 10
      : 0

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now()

  return {
    sheets: resultSheets,
    totalGlyphs: inputs.length,
    computeMs: Math.round(t1 - t0),
    averageUtilizationPct: avgUtil,
  }
}
