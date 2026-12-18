import React, { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { CUTOUT_CLEARANCE_MM, type NestingResult } from '../types'
import { CutoutSheetSvg } from './SheetSvgs'

export interface CutoutPreviewProps {
  nesting: NestingResult
  isComputing: boolean
  fontName: string
}

export const CutoutPreview: React.FC<CutoutPreviewProps> = ({
  nesting,
  isComputing,
  fontName,
}) => {
  const [showCuttingGuides, setShowCuttingGuides] = useState(true)

  if (!isComputing && nesting.sheets.length === 0) {
    return (
      <div className="empty-state">
        <h3>No letters to nest</h3>
        <p>Type text in the sidebar to pack mirrored A4 cutout sheets automatically.</p>
      </div>
    )
  }

  return (
    <>
      <div className="toolbar-strip">
        <div className="toolbar-stats">
          <span>
            A4 Sheets: <strong>{nesting.sheets.length}</strong>
          </span>
          <span>
            Mirrored Letters: <strong>{nesting.totalGlyphs}</strong>
          </span>
          <span>
            Avg. Ink Fill: <strong>{nesting.averageUtilizationPct}%</strong>
          </span>
          <span>
            Cutting Clearance: <strong>{CUTOUT_CLEARANCE_MM} mm</strong> (true-shape concave nesting)
          </span>
        </div>

        <div className="toolbar-controls">
          {isComputing && (
            <span className="computing-badge" role="status">
              <Loader2 size={13} className="spin" />
              Optimizing 24-angle packing...
            </span>
          )}
          <label className="toggle-check">
            <input
              type="checkbox"
              checked={showCuttingGuides}
              onChange={(e) => setShowCuttingGuides(e.target.checked)}
            />
            Show 5 mm buffer &amp; angles
          </label>
        </div>
      </div>

      <div className="sheets-grid">
        {nesting.sheets.map((sheet) => (
          <article key={sheet.sheetIndex} className="sheet-card">
            <div className="sheet-card-header">
              <span className="sheet-card-title">
                A4 Sheet {sheet.sheetIndex + 1} of {nesting.sheets.length}
              </span>
              <span className="sheet-card-meta">
                {sheet.placements.length} {sheet.placements.length === 1 ? 'letter' : 'letters'}{' '}
                &middot; {sheet.utilizationPct}% fill
              </span>
            </div>
            <div className="paper-frame">
              <CutoutSheetSvg
                sheet={sheet}
                totalSheets={nesting.sheets.length}
                fontName={fontName}
                showCuttingGuides={showCuttingGuides}
              />
            </div>
          </article>
        ))}
      </div>
    </>
  )
}
