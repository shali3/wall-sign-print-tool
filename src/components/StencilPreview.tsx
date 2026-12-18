import React, { useState } from 'react'
import type { PaperId, StencilGridLayout, TextLayoutResult } from '../types'
import { pathToSvgD } from '../engine/pathMath'
import { StencilTileSvg } from './SheetSvgs'

export interface StencilPreviewProps {
  layout: TextLayoutResult
  grid: StencilGridLayout
  paperId: PaperId
  onPaperChange: (paper: PaperId) => void
  fontName: string
}

export const StencilPreview: React.FC<StencilPreviewProps> = ({
  layout,
  grid,
  paperId,
  onPaperChange,
  fontName,
}) => {
  const [showIndividualTiles, setShowIndividualTiles] = useState(true)

  if (grid.tiles.length === 0 || layout.glyphs.length === 0) {
    return (
      <div className="empty-state">
        <h3>No stencil grid generated</h3>
        <p>Enter text in the sidebar to preview your mirrored A3/A4 alignment stencil.</p>
      </div>
    )
  }

  const pad = Math.max(24, Math.max(grid.assembledWidthMm, grid.assembledHeightMm) * 0.03)
  const vbW = grid.assembledWidthMm + 2 * pad
  const vbH = grid.assembledHeightMm + 2 * pad

  return (
    <>
      <div className="toolbar-strip">
        <div className="toolbar-stats">
          <span>
            Grid:{' '}
            <strong>
              {grid.rows} &times; {grid.cols} ({grid.totalSheets}{' '}
              {grid.totalSheets === 1 ? 'sheet' : 'sheets'})
            </strong>
          </span>
          <span>
            Paper:{' '}
            <strong>
              {grid.paperId} {grid.orientation}
            </strong>
          </span>
          <span>
            Overlap: <strong>{grid.overlapMm} mm</strong>
          </span>
          <span>
            Assembled:{' '}
            <strong>
              {(grid.assembledWidthMm / 10).toFixed(1)} &times;{' '}
              {(grid.assembledHeightMm / 10).toFixed(1)} cm
            </strong>
          </span>
        </div>

        <div className="toolbar-controls">
          <div className="segmented" role="group" aria-label="Stencil paper size">
            <button
              type="button"
              className={`seg-btn ${paperId === 'A3' ? 'active' : ''}`}
              onClick={() => onPaperChange('A3')}
            >
              A3 Primary
            </button>
            <button
              type="button"
              className={`seg-btn ${paperId === 'A4' ? 'active' : ''}`}
              onClick={() => onPaperChange('A4')}
            >
              A4
            </button>
          </div>
          <label className="toggle-check">
            <input
              type="checkbox"
              checked={showIndividualTiles}
              onChange={(e) => setShowIndividualTiles(e.target.checked)}
            />
            Show individual tiles
          </label>
        </div>
      </div>

      {/* Assembled Contiguous Stencil Map */}
      <section className="stencil-overview-card">
        <div className="stage-header-row">
          <div className="stage-title-group">
            <h2>Assembled Mirrored Stencil Map</h2>
            <p>
              Horizontally mirrored 1:1 outlines across {grid.rows} row
              {grid.rows === 1 ? '' : 's'} &times; {grid.cols} column
              {grid.cols === 1 ? '' : 's'} (blue bands show {grid.overlapMm} mm overlap tape strips)
            </p>
          </div>
        </div>

        <div className="stencil-overview-canvas">
          <svg
            viewBox={`${-pad} ${-pad} ${vbW} ${vbH}`}
            role="img"
            aria-label={`Mirrored alignment stencil tiled across ${grid.rows} rows by ${grid.cols} columns of ${grid.paperId}`}
          >
            {/* Assembled outer sheet backdrop */}
            <rect
              x={0}
              y={0}
              width={grid.assembledWidthMm}
              height={grid.assembledHeightMm}
              fill="#fcfbf8"
              stroke="#c9c4b9"
              strokeWidth={1.2}
            />

            {/* Tile rectangles & overlap bands */}
            {grid.tiles.map((tile) => {
              const x = tile.worldOriginX
              const y = tile.worldOriginY
              const w = tile.innerWidthMm
              const h = tile.innerHeightMm
              const labelSize = Math.max(12, Math.min(26, Math.min(w, h) * 0.075))
              return (
                <g key={tile.pageIndex}>
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill="#1f4e99"
                    fillOpacity={0.04}
                    stroke="#1f4e99"
                    strokeWidth={1.4}
                    strokeDasharray="6 4"
                    strokeOpacity={0.65}
                  />
                  <text
                    x={x + 8}
                    y={y + labelSize + 4}
                    fontSize={labelSize}
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight={700}
                    fill="#1f4e99"
                    opacity={0.75}
                  >
                    {`R${tile.row + 1}·C${tile.col + 1}`}
                  </text>
                </g>
              )
            })}

            {/* Continuous wall-leveling horizontal baseline */}
            <line
              x1={0}
              y1={grid.levelLineY}
              x2={grid.assembledWidthMm}
              y2={grid.levelLineY}
              stroke="#c65830"
              strokeWidth={1.3}
              strokeDasharray="8 5"
              opacity={0.75}
            />

            {/* Vertical center line */}
            <line
              x1={grid.centerLineX}
              y1={0}
              x2={grid.centerLineX}
              y2={grid.assembledHeightMm}
              stroke="#7891b9"
              strokeWidth={1}
              strokeDasharray="4 6"
              opacity={0.75}
            />

            {/* Exact 1:1 Mirrored Letter Outlines */}
            <g
              transform={`translate(${grid.textOffsetX.toFixed(2)}, ${grid.textOffsetY.toFixed(2)})`}
              fill="#fcfbf8"
              stroke="#111317"
              strokeWidth={Math.max(2.4, grid.assembledWidthMm * 0.0026)}
              strokeLinejoin="round"
              style={{ paintOrder: 'stroke fill' }}
            >
              {layout.glyphs.map((glyph) => (
                <path key={glyph.id} d={pathToSvgD(glyph.mirroredCommands)} />
              ))}
            </g>
          </svg>
        </div>
      </section>

      {/* Individual Printable Tiles with Registration Marks */}
      {showIndividualTiles && (
        <div className="sheets-grid">
          {grid.tiles.map((tile) => (
            <article key={tile.pageIndex} className="sheet-card">
              <div className="sheet-card-header">
                <span className="sheet-card-title">
                  Row {tile.row + 1}, Col {tile.col + 1}
                </span>
                <span className="sheet-card-meta">
                  Tile {tile.pageIndex + 1}/{grid.totalSheets} &middot; {grid.paperId}
                </span>
              </div>
              <div className="paper-frame">
                <StencilTileSvg
                  tile={tile}
                  grid={grid}
                  layout={layout}
                  fontName={fontName}
                  showOverlapTint={true}
                />
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  )
}
