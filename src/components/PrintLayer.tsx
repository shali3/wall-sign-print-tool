import React from 'react'
import type { NestingResult, StencilGridLayout, TextLayoutResult } from '../types'
import { CutoutSheetSvg, StencilTileSvg } from './SheetSvgs'

export type PrintTarget = 'cutout' | 'stencil' | null

export interface PrintLayerProps {
  target: PrintTarget
  nesting: NestingResult
  layout: TextLayoutResult
  stencilGrid: StencilGridLayout
  fontName: string
}

export const PrintLayer: React.FC<PrintLayerProps> = ({
  target,
  nesting,
  layout,
  stencilGrid,
  fontName,
}) => {
  if (!target) return <div id="print-root" aria-hidden="true" />

  return (
    <div id="print-root" aria-hidden="true">
      {target === 'cutout' &&
        nesting.sheets.map((sheet) => (
          <div
            key={`print-cut-${sheet.sheetIndex}`}
            className="print-page"
            style={{ width: `${sheet.widthMm}mm`, height: `${sheet.heightMm}mm` }}
          >
            <CutoutSheetSvg
              sheet={sheet}
              totalSheets={nesting.sheets.length}
              fontName={fontName}
              forPrint={true}
            />
          </div>
        ))}

      {target === 'stencil' &&
        stencilGrid.tiles.map((tile) => (
          <div
            key={`print-sten-${tile.pageIndex}`}
            className="print-page"
            style={{ width: `${tile.pageWidthMm}mm`, height: `${tile.pageHeightMm}mm` }}
          >
            <StencilTileSvg
              tile={tile}
              grid={stencilGrid}
              layout={layout}
              fontName={fontName}
              forPrint={true}
              showOverlapTint={false}
            />
          </div>
        ))}
    </div>
  )
}
