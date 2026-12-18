import {
  PAPER_FORMATS,
  PRINT_MARGIN_MM,
  type PaperId,
  type StencilGridLayout,
  type StencilOrientation,
  type StencilTile,
  type TextLayoutResult,
} from '../types'

const OUTER_TEXT_PAD_MM = 12

function buildGridForFixedOrientation(
  layout: TextLayoutResult,
  paperId: PaperId,
  orientation: 'portrait' | 'landscape',
  overlapMm: number,
  printMarginMm = PRINT_MARGIN_MM,
): StencilGridLayout {
  const base = PAPER_FORMATS[paperId]
  const pageWidthMm = orientation === 'portrait' ? base.widthMm : base.heightMm
  const pageHeightMm = orientation === 'portrait' ? base.heightMm : base.widthMm

  const innerWidthMm = pageWidthMm - 2 * printMarginMm
  const innerHeightMm = pageHeightMm - 2 * printMarginMm
  const safeOverlap = Math.max(5, Math.min(30, overlapMm))
  const stepX = innerWidthMm - safeOverlap
  const stepY = innerHeightMm - safeOverlap

  if (layout.glyphs.length === 0 || layout.blockWidthMm <= 0 || layout.blockHeightMm <= 0) {
    return {
      paperId,
      orientation,
      pageWidthMm,
      pageHeightMm,
      printMarginMm,
      overlapMm: safeOverlap,
      rows: 0,
      cols: 0,
      totalSheets: 0,
      assembledWidthMm: 0,
      assembledHeightMm: 0,
      textOffsetX: 0,
      textOffsetY: 0,
      levelLineY: 0,
      centerLineX: 0,
      tiles: [],
    }
  }

  const reqW = layout.blockWidthMm + 2 * OUTER_TEXT_PAD_MM
  const reqH = layout.blockHeightMm + 2 * OUTER_TEXT_PAD_MM

  const cols = reqW <= innerWidthMm ? 1 : 1 + Math.ceil((reqW - innerWidthMm) / stepX)
  const rows = reqH <= innerHeightMm ? 1 : 1 + Math.ceil((reqH - innerHeightMm) / stepY)

  const assembledWidthMm = innerWidthMm + (cols - 1) * stepX
  const assembledHeightMm = innerHeightMm + (rows - 1) * stepY

  const textOffsetX = (assembledWidthMm - layout.blockWidthMm) / 2
  const textOffsetY = (assembledHeightMm - layout.blockHeightMm) / 2

  // Align horizontal wall-leveling guide with the first line's exact typographic baseline
  const levelLineY =
    layout.lineBaselinesMm.length > 0
      ? textOffsetY + layout.lineBaselinesMm[0]
      : assembledHeightMm / 2
  const centerLineX = assembledWidthMm / 2

  const tiles: StencilTile[] = []
  let pageIndex = 0
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      tiles.push({
        row,
        col,
        totalRows: rows,
        totalCols: cols,
        pageIndex: pageIndex++,
        pageWidthMm,
        pageHeightMm,
        printMarginMm,
        overlapMm: safeOverlap,
        worldOriginX: col * stepX,
        worldOriginY: row * stepY,
        innerWidthMm,
        innerHeightMm,
        hasLeft: col > 0,
        hasRight: col < cols - 1,
        hasTop: row > 0,
        hasBottom: row < rows - 1,
      })
    }
  }

  return {
    paperId,
    orientation,
    pageWidthMm,
    pageHeightMm,
    printMarginMm,
    overlapMm: safeOverlap,
    rows,
    cols,
    totalSheets: rows * cols,
    assembledWidthMm,
    assembledHeightMm,
    textOffsetX,
    textOffsetY,
    levelLineY,
    centerLineX,
    tiles,
  }
}

/**
 * Compute a contiguous multi-page alignment stencil grid with overlap strips,
 * registration crosshairs, and wall-leveling baseline coordinates.
 */
export function computeStencilGrid(
  layout: TextLayoutResult,
  paperId: PaperId,
  orientation: StencilOrientation,
  overlapMm: number,
): StencilGridLayout {
  if (orientation !== 'auto') {
    return buildGridForFixedOrientation(layout, paperId, orientation, overlapMm)
  }

  const portrait = buildGridForFixedOrientation(layout, paperId, 'portrait', overlapMm)
  const landscape = buildGridForFixedOrientation(layout, paperId, 'landscape', overlapMm)

  if (landscape.totalSheets < portrait.totalSheets) return landscape
  if (portrait.totalSheets < landscape.totalSheets) return portrait

  // Tie-breaker: prefer fewer tape seams (rows + cols), then less wasted grid area
  const pSeams = portrait.rows + portrait.cols
  const lSeams = landscape.rows + landscape.cols
  if (lSeams < pSeams) return landscape
  if (pSeams < lSeams) return portrait

  const pArea = portrait.assembledWidthMm * portrait.assembledHeightMm
  const lArea = landscape.assembledWidthMm * landscape.assembledHeightMm
  return lArea < pArea ? landscape : portrait
}

export interface StencilSummaryBoth {
  a3: StencilGridLayout
  a4: StencilGridLayout
}

export function computeStencilBoth(
  layout: TextLayoutResult,
  orientation: StencilOrientation,
  overlapMm: number,
): StencilSummaryBoth {
  return {
    a3: computeStencilGrid(layout, 'A3', orientation, overlapMm),
    a4: computeStencilGrid(layout, 'A4', orientation, overlapMm),
  }
}
