import React from 'react'
import {
  CUTOUT_CLEARANCE_MM,
  PRINT_MARGIN_MM,
  type CutoutSheet,
  type StencilGridLayout,
  type StencilTile,
  type TextLayoutResult,
} from '../types'
import { pathToSvgD } from '../engine/pathMath'

interface CrosshairProps {
  x: number
  y: number
  arm?: number
  r?: number
  stroke?: string
  strokeWidth?: number
}

const RegistrationCrosshair: React.FC<CrosshairProps> = ({
  x,
  y,
  arm = 3.8,
  r = 1.3,
  stroke = '#232a36',
  strokeWidth = 0.3,
}) => (
  <g stroke={stroke} strokeWidth={strokeWidth} fill="none">
    <line x1={x - arm} y1={y} x2={x + arm} y2={y} />
    <line x1={x} y1={y - arm} x2={x} y2={y + arm} />
    <circle cx={x} cy={y} r={r} />
  </g>
)

interface CalibrationBarProps {
  x: number
  y: number
}

const CalibrationBar: React.FC<CalibrationBarProps> = ({ x, y }) => (
  <g>
    <g stroke="#6e7480" strokeWidth={0.25}>
      <line x1={x} y1={y} x2={x + 50} y2={y} />
      <line x1={x} y1={y - 1.5} x2={x} y2={y + 1.5} />
      <line x1={x + 25} y1={y - 1} x2={x + 25} y2={y + 1} />
      <line x1={x + 50} y1={y - 1.5} x2={x + 50} y2={y + 1.5} />
    </g>
    <text x={x + 52} y={y + 0.9} fontSize={2.3} fill="#646a76" fontFamily="sans-serif">
      50 mm Scale Check (Print at 100%)
    </text>
  </g>
)

export interface CutoutSheetSvgProps {
  sheet: CutoutSheet
  totalSheets: number
  fontName: string
  /** True when rendering inside @media print for exact physical mm dimensions */
  forPrint?: boolean
  /** Optional screen-only visualization of the 5 mm cutting buffer & rotation tags */
  showCuttingGuides?: boolean
}

export const CutoutSheetSvg: React.FC<CutoutSheetSvgProps> = ({
  sheet,
  totalSheets,
  fontName,
  forPrint = false,
  showCuttingGuides = false,
}) => {
  const { widthMm, heightMm, sheetIndex, placements } = sheet

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${widthMm} ${heightMm}`}
      width={forPrint ? `${widthMm}mm` : undefined}
      height={forPrint ? `${heightMm}mm` : undefined}
    >
      <rect x={0} y={0} width={widthMm} height={heightMm} fill="#ffffff" />

      {/* Safe print margin boundary */}
      <rect
        x={PRINT_MARGIN_MM}
        y={PRINT_MARGIN_MM}
        width={widthMm - 2 * PRINT_MARGIN_MM}
        height={heightMm - 2 * PRINT_MARGIN_MM}
        fill="none"
        stroke="#d7dae0"
        strokeWidth={0.25}
        strokeDasharray="2 2"
      />

      {/* Screen-only usable cutting area border (10 mm margin + 5 mm cutting buffer) */}
      {!forPrint && showCuttingGuides && (
        <rect
          x={PRINT_MARGIN_MM + CUTOUT_CLEARANCE_MM}
          y={PRINT_MARGIN_MM + CUTOUT_CLEARANCE_MM}
          width={widthMm - 2 * (PRINT_MARGIN_MM + CUTOUT_CLEARANCE_MM)}
          height={heightMm - 2 * (PRINT_MARGIN_MM + CUTOUT_CLEARANCE_MM)}
          fill="none"
          stroke="#e7c7b9"
          strokeWidth={0.25}
          strokeDasharray="1.5 1.5"
        />
      )}

      {/* Header & calibration footer in outer print margin */}
      <text
        x={PRINT_MARGIN_MM}
        y={6.8}
        fontSize={2.6}
        fill="#6e7480"
        fontFamily="sans-serif"
      >
        {`MIRRORED CUTOUTS (PRINT ON BACK OF CARDSTOCK) · ${fontName} · Sheet ${sheetIndex + 1} of ${totalSheets}`}
      </text>

      {sheetIndex === 0 ? (
        <CalibrationBar x={PRINT_MARGIN_MM} y={heightMm - 5.2} />
      ) : (
        <text
          x={PRINT_MARGIN_MM}
          y={heightMm - 4.8}
          fontSize={2.3}
          fill="#6e7480"
          fontFamily="sans-serif"
        >
          Scale: 100% (1:1 mm) · 5 mm cutting buffer enforced
        </text>
      )}

      {/* Optional screen-only 5 mm cutting buffer halo */}
      {!forPrint && showCuttingGuides && (
        <g opacity={0.2}>
          {placements.map((p) => (
            <path
              key={`buf-${p.id}`}
              d={pathToSvgD(p.pageCommands)}
              fill="none"
              stroke="#c65830"
              strokeWidth={CUTOUT_CLEARANCE_MM}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
        </g>
      )}

      {/* Mirrored cutout letter outlines — outer-stroke white knockout eliminates
          internal overlapping contour seams in variable-derived fonts (e.g. Rubik)
          while keeping counters/holes open and preserving exact 1:1 perimeters */}
      <g
        fill="#ffffff"
        stroke="#000000"
        strokeWidth={forPrint ? 0.7 : 0.9}
        strokeLinejoin="round"
        style={{ paintOrder: 'stroke fill' }}
      >
        {placements.map((p) => (
          <path key={p.id} d={pathToSvgD(p.pageCommands)} />
        ))}
      </g>

      {/* Optional screen-only angle annotations anchored inside each glyph's solid stroke */}
      {!forPrint && showCuttingGuides && (
        <g>
          {placements.map((p) => (
            <text
              key={`lbl-${p.id}`}
              x={p.labelX}
              y={p.labelY}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={3.4}
              fill="#a84724"
              opacity={0.85}
              fontFamily="monospace"
            >
              {`${p.angleDeg}°`}
            </text>
          ))}
        </g>
      )}
    </svg>
  )
}

export interface StencilTileSvgProps {
  tile: StencilTile
  grid: StencilGridLayout
  layout: TextLayoutResult
  fontName: string
  forPrint?: boolean
  showOverlapTint?: boolean
}

export const StencilTileSvg: React.FC<StencilTileSvgProps> = ({
  tile,
  grid,
  layout,
  fontName,
  forPrint = false,
  showOverlapTint = true,
}) => {
  const margin = tile.printMarginMm
  const ov = tile.overlapMm
  const left = margin
  const top = margin
  const right = tile.pageWidthMm - margin
  const bottom = tile.pageHeightMm - margin
  const clipId = `stencil-clip-${forPrint ? 'p' : 's'}-${tile.pageIndex}`

  const localLevelY = top + (grid.levelLineY - tile.worldOriginY)
  const localCenterX = left + (grid.centerLineX - tile.worldOriginX)
  const tx = left + grid.textOffsetX - tile.worldOriginX
  const ty = top + grid.textOffsetY - tile.worldOriginY

  const dirs: string[] = []
  if (tile.hasLeft) dirs.push(`← C${tile.col}`)
  if (tile.hasRight) dirs.push(`C${tile.col + 2} →`)
  if (tile.hasTop) dirs.push(`↑ R${tile.row}`)
  if (tile.hasBottom) dirs.push(`↓ R${tile.row + 2}`)

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${tile.pageWidthMm} ${tile.pageHeightMm}`}
      width={forPrint ? `${tile.pageWidthMm}mm` : undefined}
      height={forPrint ? `${tile.pageHeightMm}mm` : undefined}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={left} y={top} width={tile.innerWidthMm} height={tile.innerHeightMm} />
        </clipPath>
      </defs>

      <rect x={0} y={0} width={tile.pageWidthMm} height={tile.pageHeightMm} fill="#ffffff" />

      {/* Screen-only translucent overlap strip shading */}
      {!forPrint && showOverlapTint && (
        <g fill="#1f4e99" opacity={0.055}>
          {tile.hasLeft && <rect x={left} y={top} width={ov} height={tile.innerHeightMm} />}
          {tile.hasRight && <rect x={right - ov} y={top} width={ov} height={tile.innerHeightMm} />}
          {tile.hasTop && <rect x={left} y={top} width={tile.innerWidthMm} height={ov} />}
          {tile.hasBottom && (
            <rect x={left} y={bottom - ov} width={tile.innerWidthMm} height={ov} />
          )}
        </g>
      )}

      {/* Clipped interior: wall-leveling line, center line, and mirrored letter outlines */}
      <g clipPath={`url(#${clipId})`}>
        {localLevelY >= top - 2 && localLevelY <= bottom + 2 && (
          <g>
            <line
              x1={left}
              y1={localLevelY}
              x2={right}
              y2={localLevelY}
              stroke="#96aac8"
              strokeWidth={0.25}
              strokeDasharray="4 3"
            />
            {!tile.hasLeft && (
              <text
                x={left + 3}
                y={localLevelY - 1.6}
                fontSize={2.3}
                fill="#788caf"
                fontFamily="sans-serif"
              >
                LEVEL LINE (HORIZONTAL BASELINE)
              </text>
            )}
          </g>
        )}

        {localCenterX >= left - 2 && localCenterX <= right + 2 && (
          <g>
            <line
              x1={localCenterX}
              y1={top}
              x2={localCenterX}
              y2={bottom}
              stroke="#a5b4cd"
              strokeWidth={0.2}
              strokeDasharray="2 4"
            />
            {!tile.hasTop && (
              <text
                x={localCenterX + 1.5}
                y={top + 5.5}
                fontSize={2.2}
                fill="#788caf"
                fontFamily="sans-serif"
              >
                CENTER
              </text>
            )}
          </g>
        )}

        <g
          transform={`translate(${tx.toFixed(3)}, ${ty.toFixed(3)})`}
          fill="#ffffff"
          stroke="#000000"
          strokeWidth={forPrint ? 0.7 : 0.95}
          strokeLinejoin="round"
          style={{ paintOrder: 'stroke fill' }}
        >
          {layout.glyphs.map((glyph) => (
            <path key={glyph.id} d={pathToSvgD(glyph.mirroredCommands)} />
          ))}
        </g>
      </g>

      {/* Dashed inner printable border */}
      <rect
        x={left}
        y={top}
        width={tile.innerWidthMm}
        height={tile.innerHeightMm}
        fill="none"
        stroke="#5f6978"
        strokeWidth={0.28}
        strokeDasharray="3 2"
      />

      {/* Interior overlap guide lines & matching registration crosshairs */}
      <g stroke="#7891b9" strokeWidth={0.22} strokeDasharray="1.5 2">
        {tile.hasLeft && <line x1={left + ov} y1={top} x2={left + ov} y2={bottom} />}
        {tile.hasRight && <line x1={right - ov} y1={top} x2={right - ov} y2={bottom} />}
        {tile.hasTop && <line x1={left} y1={top + ov} x2={right} y2={top + ov} />}
        {tile.hasBottom && <line x1={left} y1={bottom - ov} x2={right} y2={bottom - ov} />}
      </g>

      {tile.hasLeft && (
        <>
          <RegistrationCrosshair x={left + ov} y={top} arm={2.5} r={0.9} stroke="#7891b9" strokeWidth={0.22} />
          <RegistrationCrosshair x={left + ov} y={bottom} arm={2.5} r={0.9} stroke="#7891b9" strokeWidth={0.22} />
        </>
      )}
      {tile.hasRight && (
        <>
          <RegistrationCrosshair x={right - ov} y={top} arm={2.5} r={0.9} stroke="#7891b9" strokeWidth={0.22} />
          <RegistrationCrosshair x={right - ov} y={bottom} arm={2.5} r={0.9} stroke="#7891b9" strokeWidth={0.22} />
        </>
      )}
      {tile.hasTop && (
        <>
          <RegistrationCrosshair x={left} y={top + ov} arm={2.5} r={0.9} stroke="#7891b9" strokeWidth={0.22} />
          <RegistrationCrosshair x={right} y={top + ov} arm={2.5} r={0.9} stroke="#7891b9" strokeWidth={0.22} />
        </>
      )}
      {tile.hasBottom && (
        <>
          <RegistrationCrosshair x={left} y={bottom - ov} arm={2.5} r={0.9} stroke="#7891b9" strokeWidth={0.22} />
          <RegistrationCrosshair x={right} y={bottom - ov} arm={2.5} r={0.9} stroke="#7891b9" strokeWidth={0.22} />
        </>
      )}

      {/* Primary corner registration crosshairs (+) */}
      <RegistrationCrosshair x={left} y={top} />
      <RegistrationCrosshair x={right} y={top} />
      <RegistrationCrosshair x={left} y={bottom} />
      <RegistrationCrosshair x={right} y={bottom} />

      {/* Outer margin tile coordinates & neighbor indicators */}
      <text
        x={left + 6}
        y={6.8}
        fontSize={2.8}
        fontWeight={700}
        fill="#2d3442"
        fontFamily="sans-serif"
      >
        {`Row ${tile.row + 1}, Col ${tile.col + 1}  (Tile ${tile.pageIndex + 1}/${grid.totalSheets})`}
      </text>

      <text
        x={right - 6}
        y={6.8}
        textAnchor="end"
        fontSize={2.5}
        fill="#646e80"
        fontFamily="sans-serif"
      >
        {`MIRRORED STENCIL · ${grid.paperId} · ${fontName} · Overlap ${ov} mm`}
      </text>

      {dirs.length > 0 && (
        <text
          x={right - 6}
          y={tile.pageHeightMm - 4.6}
          textAnchor="end"
          fontSize={2.4}
          fill="#586375"
          fontFamily="sans-serif"
        >
          {`Neighbors: ${dirs.join('   ')}`}
        </text>
      )}

      {tile.pageIndex === 0 ? (
        <CalibrationBar x={left + 6} y={tile.pageHeightMm - 5.0} />
      ) : (
        <text
          x={left + 6}
          y={tile.pageHeightMm - 4.6}
          fontSize={2.3}
          fill="#646e80"
          fontFamily="sans-serif"
        >
          Align + marks on overlap strips · Print at 100% scale
        </text>
      )}
    </svg>
  )
}
