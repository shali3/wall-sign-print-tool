import React, { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import {
  CARDSTOCK_SWATCHES,
  type CardstockSwatch,
  type TextLayoutResult,
} from '../types'
import { pathToSvgD } from '../engine/pathMath'

export interface WallPreviewProps {
  layout: TextLayoutResult
  wallWidthM: number
  wallHeightM: number
  swatch: CardstockSwatch
  onSwatchChange: (swatch: CardstockSwatch) => void
}

export const WallPreview: React.FC<WallPreviewProps> = ({
  layout,
  wallWidthM,
  wallHeightM,
  swatch,
  onSwatchChange,
}) => {
  const [showDimensions, setShowDimensions] = useState(true)

  const safeWallW = Math.max(0.5, wallWidthM)
  const safeWallH = Math.max(0.5, wallHeightM)
  const wallWMm = safeWallW * 1000
  const wallHMm = safeWallH * 1000

  // Architectural callout frame around wall in mm-proportional SVG units
  const padLeft = wallWMm * 0.085
  const padRight = wallWMm * 0.045
  const padTop = wallHMm * 0.1
  const padBottom = wallHMm * 0.075

  const vbW = wallWMm + padLeft + padRight
  const vbH = wallHMm + padTop + padBottom
  const wallX = padLeft
  const wallY = padTop

  const signW = layout.blockWidthMm
  const signH = layout.blockHeightMm
  const signX = wallX + (wallWMm - signW) / 2
  const signY = wallY + (wallHMm - signH) / 2

  const exceedsWidth = signW > wallWMm
  const exceedsHeight = signH > wallHMm

  // Scale architectural UI annotations smoothly relative to wall size
  const refUnit = Math.max(wallWMm, wallHMm)
  const fontSizeDim = Math.max(38, refUnit * 0.025)
  const strokeHair = Math.max(2.5, refUnit * 0.0018)
  const baseboardH = Math.min(wallHMm * 0.045, 110)

  const signCoverageW = wallWMm > 0 ? Math.round((signW / wallWMm) * 100) : 0
  const signCoverageH = wallHMm > 0 ? Math.round((signH / wallHMm) * 100) : 0

  return (
    <div className="wall-stage-card">
      <div className="stage-header-row">
        <div className="stage-title-group">
          <h2>Interactive Wall Preview (Upright, To Scale)</h2>
          <p>
            Centered horizontally &amp; vertically on your {safeWallW.toFixed(2)} m &times;{' '}
            {safeWallH.toFixed(2)} m wall
          </p>
        </div>

        <div className="metrics-inline">
          <span>
            Sign:{' '}
            <strong>
              {(signW / 10).toFixed(1)} &times; {(signH / 10).toFixed(1)} cm
            </strong>
          </span>
          <span>
            Wall Fill:{' '}
            <strong>
              {signCoverageW}% W &middot; {signCoverageH}% H
            </strong>
          </span>
          <span>
            Letters: <strong>{layout.glyphs.length}</strong>
          </span>
        </div>
      </div>

      {(exceedsWidth || exceedsHeight) && (
        <div className="warning-banner" role="status">
          <AlertTriangle size={15} />
          <span>
            Your text ({(signW / 10).toFixed(0)} &times; {(signH / 10).toFixed(0)} cm) exceeds the{' '}
            {exceedsWidth && exceedsHeight
              ? 'wall width and height'
              : exceedsWidth
                ? 'wall width'
                : 'wall height'}
            . Reduce text size, split onto multiple lines, or widen the wall.
          </span>
        </div>
      )}

      <div className="wall-viewport">
        <svg
          className="wall-svg"
          viewBox={`0 0 ${vbW.toFixed(1)} ${vbH.toFixed(1)}`}
          role="img"
          aria-label={`Proportional preview of a ${safeWallW} by ${safeWallH} meter wall`}
        >
          <defs>
            {/* Warm subtle architectural plaster lighting gradient */}
            <linearGradient id="wall-plaster" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f3f0ea" />
              <stop offset="55%" stopColor="#eae5dc" />
              <stop offset="100%" stopColor="#e1dbd0" />
            </linearGradient>

            {/* Realistic subtle cut-cardstock shadow on wall */}
            <filter id="cardstock-shadow" x="-8%" y="-8%" width="118%" height="120%">
              <feDropShadow
                dx={refUnit * 0.0022}
                dy={refUnit * 0.0036}
                stdDeviation={refUnit * 0.0028}
                floodColor="#1a1c20"
                floodOpacity="0.22"
              />
            </filter>

            <clipPath id="wall-bounds-clip">
              <rect x={wallX} y={wallY} width={wallWMm} height={wallHMm} />
            </clipPath>
          </defs>

          {/* Wall outer framing shadow */}
          <rect
            x={wallX}
            y={wallY}
            width={wallWMm}
            height={wallHMm}
            fill="url(#wall-plaster)"
            stroke="#c9c2b5"
            strokeWidth={strokeHair * 1.4}
          />

          {/* Subtle ceiling crown shadow */}
          <rect
            x={wallX}
            y={wallY}
            width={wallWMm}
            height={wallHMm * 0.025}
            fill="#1a1c20"
            opacity={0.035}
          />

          {/* Architectural skirting / baseboard at bottom of wall */}
          <rect
            x={wallX}
            y={wallY + wallHMm - baseboardH}
            width={wallWMm}
            height={baseboardH}
            fill="#ded8cd"
            stroke="#cbc4b7"
            strokeWidth={strokeHair}
          />
          {/* Floor line */}
          <line
            x1={wallX - wallWMm * 0.02}
            y1={wallY + wallHMm}
            x2={wallX + wallWMm * 1.02}
            y2={wallY + wallHMm}
            stroke="#a8a092"
            strokeWidth={strokeHair * 1.8}
          />

          {/* Subtle wall center crosshairs (when dimensions enabled) */}
          {showDimensions && (
            <g stroke="#b8b0a1" strokeWidth={strokeHair * 0.85} strokeDasharray={`${refUnit * 0.01} ${refUnit * 0.01}`} opacity={0.65}>
              <line
                x1={wallX + wallWMm / 2}
                y1={wallY}
                x2={wallX + wallWMm / 2}
                y2={wallY + wallHMm - baseboardH}
              />
              <line
                x1={wallX}
                y1={wallY + wallHMm / 2}
                x2={wallX + wallWMm}
                y2={wallY + wallHMm / 2}
              />
            </g>
          )}

          {/* Upright Sign Letters */}
          {layout.glyphs.length > 0 && (
            <g clipPath="url(#wall-bounds-clip)">
              {/* Sign bounding callout box */}
              {showDimensions && (
                <g>
                  <rect
                    x={signX}
                    y={signY}
                    width={signW}
                    height={signH}
                    fill="none"
                    stroke="#1f4e99"
                    strokeWidth={strokeHair * 0.9}
                    strokeDasharray={`${refUnit * 0.008} ${refUnit * 0.006}`}
                    opacity={0.55}
                  />
                  {/* Sign width label beneath bounding box */}
                  <text
                    x={signX + signW / 2}
                    y={signY + signH + fontSizeDim * 1.25}
                    textAnchor="middle"
                    fontSize={fontSizeDim * 0.88}
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight={600}
                    fill="#1f4e99"
                  >
                    {`${(signW / 10).toFixed(1)} cm × ${(signH / 10).toFixed(1)} cm`}
                  </text>
                </g>
              )}

              <g
                transform={`translate(${signX.toFixed(2)}, ${signY.toFixed(2)})`}
                filter="url(#cardstock-shadow)"
              >
                {layout.glyphs.map((glyph) => (
                  <path
                    key={glyph.id}
                    d={pathToSvgD(glyph.uprightCommands)}
                    fill={swatch.hex}
                    stroke={swatch.edgeHex}
                    strokeWidth={strokeHair * 0.45}
                  />
                ))}
              </g>
            </g>
          )}

          {/* Top Dimension Line: Wall Width */}
          <g stroke="#6c727e" strokeWidth={strokeHair} fill="#585d68">
            <line x1={wallX} y1={wallY - padTop * 0.42} x2={wallX + wallWMm} y2={wallY - padTop * 0.42} />
            <line x1={wallX} y1={wallY - padTop * 0.62} x2={wallX} y2={wallY - padTop * 0.22} />
            <line
              x1={wallX + wallWMm}
              y1={wallY - padTop * 0.62}
              x2={wallX + wallWMm}
              y2={wallY - padTop * 0.22}
            />
            <rect
              x={wallX + wallWMm / 2 - fontSizeDim * 2.5}
              y={wallY - padTop * 0.42 - fontSizeDim * 0.65}
              width={fontSizeDim * 5}
              height={fontSizeDim * 1.3}
              fill="#fcfbf8"
              stroke="none"
            />
            <text
              x={wallX + wallWMm / 2}
              y={wallY - padTop * 0.42 + fontSizeDim * 0.32}
              textAnchor="middle"
              fontSize={fontSizeDim}
              fontFamily="JetBrains Mono, monospace"
              fontWeight={600}
              stroke="none"
              fill="#1a1c20"
            >
              {`${safeWallW.toFixed(2)} m`}
            </text>
          </g>

          {/* Left Dimension Line: Wall Height */}
          <g stroke="#6c727e" strokeWidth={strokeHair} fill="#585d68">
            <line x1={wallX - padLeft * 0.42} y1={wallY} x2={wallX - padLeft * 0.42} y2={wallY + wallHMm} />
            <line x1={wallX - padLeft * 0.62} y1={wallY} x2={wallX - padLeft * 0.22} y2={wallY} />
            <line
              x1={wallX - padLeft * 0.62}
              y1={wallY + wallHMm}
              x2={wallX - padLeft * 0.22}
              y2={wallY + wallHMm}
            />
            <g
              transform={`translate(${wallX - padLeft * 0.42}, ${wallY + wallHMm / 2}) rotate(-90)`}
            >
              <rect
                x={-fontSizeDim * 2.5}
                y={-fontSizeDim * 0.65}
                width={fontSizeDim * 5}
                height={fontSizeDim * 1.3}
                fill="#fcfbf8"
                stroke="none"
              />
              <text
                x={0}
                y={fontSizeDim * 0.32}
                textAnchor="middle"
                fontSize={fontSizeDim}
                fontFamily="JetBrains Mono, monospace"
                fontWeight={600}
                stroke="none"
                fill="#1a1c20"
              >
                {`${safeWallH.toFixed(2)} m`}
              </text>
            </g>
          </g>
        </svg>
      </div>

      <div className="wall-footer-bar">
        <div className="swatch-row">
          <span className="swatch-label">Preview Cardstock:</span>
          {CARDSTOCK_SWATCHES.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`swatch-dot ${swatch.id === s.id ? 'active' : ''}`}
              style={{ backgroundColor: s.hex }}
              title={`${s.name} (wall preview only — exports remain outline-only)`}
              aria-label={`Preview ${s.name} cardstock`}
              onClick={() => onSwatchChange(s)}
            />
          ))}
        </div>

        <label className="toggle-check">
          <input
            type="checkbox"
            checked={showDimensions}
            onChange={(e) => setShowDimensions(e.target.checked)}
          />
          Show scale &amp; center guides
        </label>
      </div>
    </div>
  )
}
