import { jsPDF } from 'jspdf'
import {
  PRINT_MARGIN_MM,
  type NestingResult,
  type PathCommand,
  type StencilGridLayout,
  type TextLayoutResult,
} from '../types'

function traceVectorPath(
  doc: jsPDF,
  commands: readonly PathCommand[],
  offsetX = 0,
  offsetY = 0,
): boolean {
  if (commands.length === 0) return false

  let cx = 0
  let cy = 0
  let hasSubpath = false

  for (const cmd of commands) {
    switch (cmd.type) {
      case 'M': {
        cx = cmd.x + offsetX
        cy = cmd.y + offsetY
        doc.moveTo(cx, cy)
        hasSubpath = true
        break
      }
      case 'L': {
        cx = cmd.x + offsetX
        cy = cmd.y + offsetY
        doc.lineTo(cx, cy)
        break
      }
      case 'Q': {
        const qx1 = cmd.x1 + offsetX
        const qy1 = cmd.y1 + offsetY
        const qx = cmd.x + offsetX
        const qy = cmd.y + offsetY
        // Exact quadratic-to-cubic degree elevation
        const cp1x = cx + (2 / 3) * (qx1 - cx)
        const cp1y = cy + (2 / 3) * (qy1 - cy)
        const cp2x = qx + (2 / 3) * (qx1 - qx)
        const cp2y = qy + (2 / 3) * (qy1 - qy)
        doc.curveTo(cp1x, cp1y, cp2x, cp2y, qx, qy)
        cx = qx
        cy = qy
        break
      }
      case 'C': {
        const x1 = cmd.x1 + offsetX
        const y1 = cmd.y1 + offsetY
        const x2 = cmd.x2 + offsetX
        const y2 = cmd.y2 + offsetY
        const x = cmd.x + offsetX
        const y = cmd.y + offsetY
        doc.curveTo(x1, y1, x2, y2, x, y)
        cx = x
        cy = y
        break
      }
      case 'Z': {
        doc.close()
        break
      }
    }
  }

  return hasSubpath
}

/**
 * Draw an exact 1:1 vector glyph outline onto a jsPDF document.
 * Stroking at 0.70 mm black then filling white (zero ink on paper) leaves a crisp
 * 0.35 mm perimeter outline while completely knocking out internal overlapping seams
 * present in variable-derived TrueType fonts (e.g. Rubik), keeping holes open.
 */
function strokeVectorPath(
  doc: jsPDF,
  commands: readonly PathCommand[],
  offsetX = 0,
  offsetY = 0,
): void {
  if (commands.length === 0) return
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.7)
  doc.setLineJoin('round')
  doc.setLineDashPattern([], 0)
  if (traceVectorPath(doc, commands, offsetX, offsetY)) {
    doc.stroke()
  }
  doc.setFillColor(255, 255, 255)
  if (traceVectorPath(doc, commands, offsetX, offsetY)) {
    doc.fill()
  }
}

function drawCrosshair(doc: jsPDF, x: number, y: number, arm = 3.5, radius = 1.2): void {
  doc.setLineDashPattern([], 0)
  doc.line(x - arm, y, x + arm, y)
  doc.line(x, y - arm, x, y + arm)
  doc.circle(x, y, radius, 'S')
}

function drawCalibrationBar(doc: jsPDF, x: number, y: number): void {
  doc.setDrawColor(110, 116, 128)
  doc.setLineWidth(0.25)
  doc.setLineDashPattern([], 0)
  doc.line(x, y, x + 50, y)
  doc.line(x, y - 1.5, x, y + 1.5)
  doc.line(x + 25, y - 1.0, x + 25, y + 1.0)
  doc.line(x + 50, y - 1.5, x + 50, y + 1.5)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6.5)
  doc.setTextColor(100, 106, 118)
  doc.text('50 mm Scale Check (Print at 100%)', x + 52, y + 0.8)
}

/**
 * Generate and download a 1:1 true-scale vector PDF for Output 1:
 * Horizontally mirrored, outline-only cutout letters packed onto A4 sheets.
 */
export function exportCutoutPdf(nesting: NestingResult, fontName: string): void {
  if (nesting.sheets.length === 0) return

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [210, 297],
    compress: true,
  })

  nesting.sheets.forEach((sheet, idx) => {
    if (idx > 0) {
      doc.addPage([210, 297], 'portrait')
    }

    // Subtle safe-print margin frame
    doc.setDrawColor(215, 218, 224)
    doc.setLineWidth(0.2)
    doc.setLineDashPattern([2, 2], 0)
    doc.rect(
      PRINT_MARGIN_MM,
      PRINT_MARGIN_MM,
      sheet.widthMm - 2 * PRINT_MARGIN_MM,
      sheet.heightMm - 2 * PRINT_MARGIN_MM,
      'S',
    )

    // Unobtrusive top & bottom sheet metadata inside the outer margin
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(110, 116, 128)
    doc.text(
      `MIRRORED CUTOUTS (PRINT ON BACK OF CARDSTOCK) · ${fontName} · Sheet ${idx + 1} of ${nesting.sheets.length}`,
      PRINT_MARGIN_MM,
      6.8,
    )

    if (idx === 0) {
      drawCalibrationBar(doc, PRINT_MARGIN_MM, sheet.heightMm - 5.2)
    } else {
      doc.setFontSize(6.5)
      doc.text('Scale: 100% (1:1 mm) · 5 mm cutting buffer enforced', PRINT_MARGIN_MM, sheet.heightMm - 4.8)
    }

    // Crisp black outline-only mirrored letter paths at exact 1:1 mm scale
    doc.setDrawColor(0, 0, 0)
    doc.setLineWidth(0.35)
    doc.setLineDashPattern([], 0)

    for (const placed of sheet.placements) {
      strokeVectorPath(doc, placed.pageCommands, 0, 0)
    }
  })

  doc.save('wall-letters-cutouts-A4-1to1.pdf')
}

/**
 * Generate and download a 1:1 true-scale vector PDF for Output 2:
 * Contiguous multi-page horizontally mirrored alignment stencil (A3 or A4)
 * with corner registration crosshairs, overlap guides, coordinates, and wall level line.
 */
export function exportStencilPdf(
  layout: TextLayoutResult,
  grid: StencilGridLayout,
  fontName: string,
): void {
  if (grid.tiles.length === 0 || layout.glyphs.length === 0) return

  const doc = new jsPDF({
    orientation: grid.orientation,
    unit: 'mm',
    format: [grid.pageWidthMm, grid.pageHeightMm],
    compress: true,
  })

  const margin = grid.printMarginMm
  const ov = grid.overlapMm

  grid.tiles.forEach((tile, idx) => {
    if (idx > 0) {
      doc.addPage([tile.pageWidthMm, tile.pageHeightMm], grid.orientation)
    }

    const left = margin
    const top = margin
    const right = tile.pageWidthMm - margin
    const bottom = tile.pageHeightMm - margin

    // 1. Clipped interior region: mirrored outlines + wall leveling line + centerline
    doc.saveGraphicsState()
    doc.rect(left, top, tile.innerWidthMm, tile.innerHeightMm, null)
    doc.clip()
    doc.discardPath()

    // Continuous horizontal wall-leveling baseline guide
    const localLevelY = top + (grid.levelLineY - tile.worldOriginY)
    if (localLevelY >= top - 2 && localLevelY <= bottom + 2) {
      doc.setDrawColor(150, 170, 200)
      doc.setLineWidth(0.22)
      doc.setLineDashPattern([4, 3], 0)
      doc.line(left, localLevelY, right, localLevelY)
      if (!tile.hasLeft) {
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(6)
        doc.setTextColor(120, 140, 175)
        doc.text('LEVEL LINE (HORIZONTAL BASELINE)', left + 3, localLevelY - 1.5)
      }
    }

    // Subtle vertical centerline guide for centering on the wall
    const localCenterX = left + (grid.centerLineX - tile.worldOriginX)
    if (localCenterX >= left - 2 && localCenterX <= right + 2) {
      doc.setDrawColor(165, 180, 205)
      doc.setLineWidth(0.18)
      doc.setLineDashPattern([2, 4], 0)
      doc.line(localCenterX, top, localCenterX, bottom)
      if (!tile.hasTop) {
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(6)
        doc.setTextColor(120, 140, 175)
        doc.text('CENTER', localCenterX + 1.5, top + 5.5)
      }
    }

    // Mirrored letter outlines — exact 1:1 mm scale matching cutout letters
    const tx = left + grid.textOffsetX - tile.worldOriginX
    const ty = top + grid.textOffsetY - tile.worldOriginY

    doc.setDrawColor(0, 0, 0)
    doc.setLineWidth(0.35)
    doc.setLineDashPattern([], 0)

    for (const glyph of layout.glyphs) {
      strokeVectorPath(doc, glyph.mirroredCommands, tx, ty)
    }

    doc.restoreGraphicsState()

    // 2. Dashed outer inner-bounds frame
    doc.setDrawColor(95, 105, 120)
    doc.setLineWidth(0.25)
    doc.setLineDashPattern([3, 2], 0)
    doc.rect(left, top, tile.innerWidthMm, tile.innerHeightMm, 'S')

    // 3. Overlap alignment guides & interior overlap crosshairs
    doc.setDrawColor(120, 145, 185)
    doc.setLineWidth(0.2)
    doc.setLineDashPattern([1.5, 2], 0)

    if (tile.hasLeft) {
      const lx = left + ov
      doc.line(lx, top, lx, bottom)
      drawCrosshair(doc, lx, top, 2.5, 0.9)
      drawCrosshair(doc, lx, bottom, 2.5, 0.9)
    }
    if (tile.hasRight) {
      const rx = right - ov
      doc.line(rx, top, rx, bottom)
      drawCrosshair(doc, rx, top, 2.5, 0.9)
      drawCrosshair(doc, rx, bottom, 2.5, 0.9)
    }
    if (tile.hasTop) {
      const tyLine = top + ov
      doc.line(left, tyLine, right, tyLine)
      drawCrosshair(doc, left, tyLine, 2.5, 0.9)
      drawCrosshair(doc, right, tyLine, 2.5, 0.9)
    }
    if (tile.hasBottom) {
      const byLine = bottom - ov
      doc.line(left, byLine, right, byLine)
      drawCrosshair(doc, left, byLine, 2.5, 0.9)
      drawCrosshair(doc, right, byLine, 2.5, 0.9)
    }

    // 4. Primary corner registration crosshairs (+) at exact inner printable bounds
    doc.setDrawColor(35, 42, 54)
    doc.setLineWidth(0.3)
    drawCrosshair(doc, left, top, 3.8, 1.3)
    drawCrosshair(doc, right, top, 3.8, 1.3)
    drawCrosshair(doc, left, bottom, 3.8, 1.3)
    drawCrosshair(doc, right, bottom, 3.8, 1.3)

    // 5. Unobtrusive tile coordinate label + directional neighbor indicators in outer margin
    const dirs: string[] = []
    if (tile.hasLeft) dirs.push(`<- C${tile.col}`)
    if (tile.hasRight) dirs.push(`C${tile.col + 2} ->`)
    if (tile.hasTop) dirs.push(`^ R${tile.row}`)
    if (tile.hasBottom) dirs.push(`v R${tile.row + 2}`)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    doc.setTextColor(45, 52, 66)
    doc.text(
      `Row ${tile.row + 1}, Col ${tile.col + 1}  (Tile ${idx + 1}/${grid.totalSheets})`,
      left + 6,
      6.6,
    )

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(100, 110, 128)
    const rightHeader = `MIRRORED STENCIL · ${grid.paperId} · ${fontName} · Overlap ${ov} mm`
    doc.text(rightHeader, right - 6, 6.6, { align: 'right' })

    if (dirs.length > 0) {
      doc.setFontSize(6.5)
      doc.text(`Neighbors: ${dirs.join('   ')}`, right - 6, tile.pageHeightMm - 4.6, {
        align: 'right',
      })
    }

    if (idx === 0) {
      drawCalibrationBar(doc, left + 6, tile.pageHeightMm - 5.0)
    } else {
      doc.setFontSize(6.5)
      doc.text('Align + marks on overlap strips · Print at 100% scale', left + 6, tile.pageHeightMm - 4.6)
    }
  })

  doc.save(`wall-letters-stencil-${grid.paperId}-1to1.pdf`)
}
