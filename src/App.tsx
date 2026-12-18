import { useEffect, useMemo, useRef, useState } from 'react'
import type { Font } from 'opentype.js'
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  Frame,
  Grid2x2,
  Loader2,
  Printer,
  Scissors,
} from 'lucide-react'
import {
  CARDSTOCK_SWATCHES,
  CURATED_FONTS,
  CUTOUT_PAPER,
  type CardstockSwatch,
  type PaperId,
  type PreviewTab,
  type StencilOrientation,
  type TextLayoutResult,
} from './types'
import { getCuratedFont, loadCuratedFont } from './engine/fonts'
import { computeMaxTextSizeMm, layoutText, toCutoutInputs } from './engine/typography'
import { computeStencilBoth } from './engine/stencil'
import { exportCutoutPdf, exportStencilPdf } from './engine/pdfExport'
import { useNestingWorker } from './hooks/useNestingWorker'
import { WallPreview } from './components/WallPreview'
import { CutoutPreview } from './components/CutoutPreview'
import { StencilPreview } from './components/StencilPreview'
import { PrintLayer, type PrintTarget } from './components/PrintLayer'
import { applyDynamicPrintPageSize } from './engine/printUtils'

const DEFAULT_TEXT = 'יום הולדת שמח'

const EMPTY_LAYOUT: TextLayoutResult = {
  glyphs: [],
  blockWidthMm: 0,
  blockHeightMm: 0,
  lineBaselinesMm: [],
  tallestGlyphMm: 0,
  widestGlyphMm: 0,
  emSizeMm: 0,
  letterHeightMm: 140,
}

const TEXT_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: 'יום הולדת שמח', value: 'יום הולדת שמח' },
  { label: 'Happy Birthday', value: 'HAPPY\nBIRTHDAY' },
  { label: 'מזל טוב', value: 'מזל טוב!' },
  { label: 'Bilingual', value: 'ברוכים הבאים\nWELCOME' },
]

export function App() {
  // Core user state
  const [text, setText] = useState(DEFAULT_TEXT)
  const [fontId, setFontId] = useState(CURATED_FONTS[0].id)
  const [textSizeMm, setTextSizeMm] = useState(140)
  const [letterSpacingMm, setLetterSpacingMm] = useState(10)
  const [lineHeight, setLineHeight] = useState(1.35)

  // Wall dimensions (meters)
  const [wallWidthM, setWallWidthM] = useState(4.0)
  const [wallHeightM, setWallHeightM] = useState(2.7)
  const [swatch, setSwatch] = useState<CardstockSwatch>(CARDSTOCK_SWATCHES[0])

  // Stencil configuration
  const [stencilPaper, setStencilPaper] = useState<PaperId>('A3')
  const [stencilOrientation, setStencilOrientation] = useState<StencilOrientation>('auto')
  const [stencilOverlapMm, setStencilOverlapMm] = useState(12)

  // Workspace view & guide UI state
  const [activeTab, setActiveTab] = useState<PreviewTab>('wall')
  const [guideOpen, setGuideOpen] = useState(false)

  // Loaded opentype.js font state
  const [fontState, setFontState] = useState<{
    loadedId: string | null
    font: Font | null
    error: string | null
  }>({ loadedId: null, font: null, error: null })

  // Print state
  const [printTarget, setPrintTarget] = useState<PrintTarget>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)

  const handleTabChange = (tab: PreviewTab) => {
    setActiveTab(tab)
    stageRef.current?.scrollTo({ top: 0 })
  }

  const currentFontMeta = useMemo(() => getCuratedFont(fontId), [fontId])
  const loadedFont = fontState.font
  const fontLoading = fontState.loadedId !== fontId && !fontState.error
  const fontError = fontState.loadedId === fontId ? fontState.error : null

  useEffect(() => {
    let cancelled = false
    loadCuratedFont(fontId)
      .then((f) => {
        if (!cancelled) {
          setFontState({ loadedId: fontId, font: f, error: null })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFontState((prev) => ({
            loadedId: fontId,
            font: prev.font,
            error: err instanceof Error ? err.message : 'Unable to load font',
          }))
        }
      })
    return () => {
      cancelled = true
    }
  }, [fontId])

  // Dynamically cap maximum text size so the widest/tallest character fits on A4
  const maxSizeEstimate = useMemo(() => {
    if (!loadedFont) return { maxLetterHeightMm: 200, limitingChar: null }
    return computeMaxTextSizeMm(loadedFont, text)
  }, [loadedFont, text])

  const effectiveSizeMm = Math.min(textSizeMm, maxSizeEstimate.maxLetterHeightMm)

  // Exact 1:1 physical millimeter text layout shared by Wall, Cutouts, and Stencil
  const layout = useMemo<TextLayoutResult>(() => {
    if (!loadedFont || !text.trim()) return EMPTY_LAYOUT
    return layoutText(loadedFont, text, {
      letterHeightMm: effectiveSizeMm,
      letterSpacingMm,
      lineHeight,
    })
  }, [loadedFont, text, effectiveSizeMm, letterSpacingMm, lineHeight])

  // Prepare cutout inputs and run asynchronous true-shape 2D nesting in Web Worker
  const cutoutInputs = useMemo(
    () => toCutoutInputs(layout, fontId),
    [layout, fontId],
  )
  const { result: nesting, isComputing: isNesting } = useNestingWorker(cutoutInputs)

  // Compute BOTH A3 and A4 stencil grids in real time for live sheet counters
  const stencilBoth = useMemo(
    () => computeStencilBoth(layout, stencilOrientation, stencilOverlapMm),
    [layout, stencilOrientation, stencilOverlapMm],
  )

  const activeStencilGrid = stencilPaper === 'A3' ? stencilBoth.a3 : stencilBoth.a4

  // Clean up print target after browser print dialog closes
  useEffect(() => {
    const handleAfterPrint = () => setPrintTarget(null)
    window.addEventListener('afterprint', handleAfterPrint)
    return () => window.removeEventListener('afterprint', handleAfterPrint)
  }, [])

  const triggerDirectPrint = (target: 'cutout' | 'stencil') => {
    if (target === 'cutout') {
      if (nesting.sheets.length === 0) return
      applyDynamicPrintPageSize(CUTOUT_PAPER.widthMm, CUTOUT_PAPER.heightMm)
    } else {
      if (activeStencilGrid.tiles.length === 0) return
      applyDynamicPrintPageSize(activeStencilGrid.pageWidthMm, activeStencilGrid.pageHeightMm)
    }
    setPrintTarget(target)
    // Wait two frames so React flushes the exact mm SVG pages into #print-root before print
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print()
      })
    })
  }

  const hasContent = layout.glyphs.length > 0

  return (
    <>
      <div className="app-shell">
        {/* ==================== SIDEBAR CONTROLS ==================== */}
        <aside className="sidebar" aria-label="Sign design controls">
          <header className="sidebar-header">
            <div className="brand-row">
              <div className="brand-mark" aria-hidden="true">
                <Scissors size={18} />
              </div>
              <div>
                <h1 className="brand-title">Wall Letter Stencil &amp; Cutout</h1>
                <p className="brand-subtitle">1:1 Physical Millimeter Print Studio</p>
              </div>
            </div>
          </header>

          <div className="sidebar-scroll">
            {/* 1. Sign Text */}
            <section className="control-section" aria-labelledby="sec-text">
              <div className="section-heading">
                <label id="sec-text" htmlFor="sign-text-input" className="section-label">
                  Sign Text (RTL &amp; LTR)
                </label>
                <span className="section-meta">{layout.glyphs.length} chars</span>
              </div>

              <textarea
                id="sign-text-input"
                className="sign-textarea"
                dir="auto"
                rows={2}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Type Hebrew or English text (multi-line supported)..."
                style={{
                  fontFamily: `'${currentFontMeta.cssFamily}', var(--font-ui)`,
                  fontWeight: currentFontMeta.cssWeight,
                }}
              />

              <div className="quick-presets" aria-label="Example sign phrases">
                {TEXT_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="preset-chip"
                    onClick={() => setText(preset.value)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </section>

            {/* 2. Typography & Scale */}
            <section className="control-section" aria-labelledby="sec-typo">
              <div className="section-heading">
                <span id="sec-typo" className="section-label">
                  Typography &amp; Scale
                </span>
                {fontLoading && <span className="section-meta">Loading font...</span>}
              </div>

              {fontError && (
                <div className="warning-banner" role="alert">
                  {fontError}
                </div>
              )}

              <div className="font-grid" role="radiogroup" aria-label="Font family">
                {CURATED_FONTS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="radio"
                    aria-checked={fontId === f.id}
                    className={`font-option ${fontId === f.id ? 'active' : ''}`}
                    onClick={() => setFontId(f.id)}
                  >
                    <span className="font-option-name">{f.name}</span>
                    <span className="font-option-meta">{f.weightLabel}</span>
                  </button>
                ))}
              </div>

              {/* Text Size Slider (dynamically capped to A4 max) */}
              <div className="slider-field">
                <div className="slider-header">
                  <label htmlFor="size-slider" className="field-label">
                    Letter Size
                  </label>
                  <span className="value-readout">
                    {(effectiveSizeMm / 10).toFixed(1)} cm ({effectiveSizeMm} mm)
                  </span>
                </div>
                <input
                  id="size-slider"
                  type="range"
                  className="range-input"
                  min={30}
                  max={maxSizeEstimate.maxLetterHeightMm}
                  step={1}
                  value={effectiveSizeMm}
                  onChange={(e) => setTextSizeMm(Number(e.target.value))}
                />
                <div className="slider-hint">
                  <span>3.0 cm</span>
                  <span
                    className="cap-badge"
                    title="Largest size where every character fits inside a single A4 page with 10 mm printer margins and 5 mm cutting buffer"
                  >
                    A4 Max: {(maxSizeEstimate.maxLetterHeightMm / 10).toFixed(1)} cm
                    {maxSizeEstimate.limitingChar ? ` (${maxSizeEstimate.limitingChar})` : ''}
                  </span>
                </div>
              </div>

              {/* Letter Spacing Slider */}
              <div className="slider-field">
                <div className="slider-header">
                  <label htmlFor="spacing-slider" className="field-label">
                    Letter Spacing
                  </label>
                  <span className="value-readout">
                    {letterSpacingMm > 0 ? `+${letterSpacingMm}` : letterSpacingMm} mm
                  </span>
                </div>
                <input
                  id="spacing-slider"
                  type="range"
                  className="range-input"
                  min={-15}
                  max={80}
                  step={1}
                  value={letterSpacingMm}
                  onChange={(e) => setLetterSpacingMm(Number(e.target.value))}
                />
              </div>

              {/* Line Height Slider */}
              <div className="slider-field">
                <div className="slider-header">
                  <label htmlFor="lineheight-slider" className="field-label">
                    Line Height
                  </label>
                  <span className="value-readout">{lineHeight.toFixed(2)}&times;</span>
                </div>
                <input
                  id="lineheight-slider"
                  type="range"
                  className="range-input"
                  min={0.95}
                  max={2.2}
                  step={0.05}
                  value={lineHeight}
                  onChange={(e) => setLineHeight(Number(e.target.value))}
                />
              </div>
            </section>

            {/* 3. Wall Dimensions */}
            <section className="control-section" aria-labelledby="sec-wall">
              <div className="section-heading">
                <span id="sec-wall" className="section-label">
                  Wall Dimensions
                </span>
                <span className="section-meta">meters</span>
              </div>

              <div className="dim-grid">
                <div className="num-field">
                  <label htmlFor="wall-width-input" className="field-label">
                    Wall Width
                  </label>
                  <div className="num-input-wrap">
                    <input
                      id="wall-width-input"
                      type="number"
                      className="num-input"
                      min={0.5}
                      max={15}
                      step={0.1}
                      value={wallWidthM}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value)
                        if (Number.isFinite(val)) setWallWidthM(Math.max(0.5, Math.min(15, val)))
                      }}
                    />
                    <span className="num-unit">m</span>
                  </div>
                </div>

                <div className="num-field">
                  <label htmlFor="wall-height-input" className="field-label">
                    Wall Height
                  </label>
                  <div className="num-input-wrap">
                    <input
                      id="wall-height-input"
                      type="number"
                      className="num-input"
                      min={0.5}
                      max={8}
                      step={0.1}
                      value={wallHeightM}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value)
                        if (Number.isFinite(val)) setWallHeightM(Math.max(0.5, Math.min(8, val)))
                      }}
                    />
                    <span className="num-unit">m</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 4. Alignment Stencil Tiling Settings */}
            <section className="control-section" aria-labelledby="sec-stencil">
              <div className="section-heading">
                <span id="sec-stencil" className="section-label">
                  Alignment Stencil Grid
                </span>
                <span className="section-meta">
                  {activeStencilGrid.rows}&times;{activeStencilGrid.cols} {stencilPaper}
                </span>
              </div>

              <div className="segmented" role="group" aria-label="Stencil paper format">
                <button
                  id="stencil-paper-a3"
                  type="button"
                  className={`seg-btn ${stencilPaper === 'A3' ? 'active' : ''}`}
                  onClick={() => setStencilPaper('A3')}
                >
                  A3 ({stencilBoth.a3.totalSheets}{' '}
                  {stencilBoth.a3.totalSheets === 1 ? 'sheet' : 'sheets'})
                </button>
                <button
                  id="stencil-paper-a4"
                  type="button"
                  className={`seg-btn ${stencilPaper === 'A4' ? 'active' : ''}`}
                  onClick={() => setStencilPaper('A4')}
                >
                  A4 ({stencilBoth.a4.totalSheets}{' '}
                  {stencilBoth.a4.totalSheets === 1 ? 'sheet' : 'sheets'})
                </button>
              </div>

              <div className="segmented" role="group" aria-label="Stencil sheet orientation">
                {(['auto', 'portrait', 'landscape'] as const).map((ori) => (
                  <button
                    key={ori}
                    type="button"
                    className={`seg-btn ${stencilOrientation === ori ? 'active' : ''}`}
                    onClick={() => setStencilOrientation(ori)}
                  >
                    {ori === 'auto' ? 'Auto Fit' : ori === 'portrait' ? 'Portrait' : 'Landscape'}
                  </button>
                ))}
              </div>

              <div className="slider-field">
                <div className="slider-header">
                  <label htmlFor="overlap-slider" className="field-label">
                    Tile Overlap Margin
                  </label>
                  <span className="value-readout">{stencilOverlapMm} mm</span>
                </div>
                <input
                  id="overlap-slider"
                  type="range"
                  className="range-input"
                  min={10}
                  max={15}
                  step={1}
                  value={stencilOverlapMm}
                  onChange={(e) => setStencilOverlapMm(Number(e.target.value))}
                />
              </div>
            </section>

            {/* 5. Collapsible "How It Works" 4-Step Guide */}
            <section className="control-section" aria-label="How It Works guide">
              <div className="guide-card">
                <button
                  id="how-it-works-toggle"
                  type="button"
                  className="guide-toggle"
                  aria-expanded={guideOpen}
                  onClick={() => setGuideOpen((v) => !v)}
                >
                  <span className="guide-toggle-left">
                    <BookOpen size={15} />
                    How It Works (4-Step Mounting Guide)
                  </span>
                  {guideOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>

                {guideOpen && (
                  <div className="guide-body">
                    <ol className="guide-steps">
                      <li className="guide-step">
                        <span className="guide-num">1</span>
                        <span>
                          <strong>Assemble the Stencil:</strong> Print the mirrored stencil grid at
                          100% scale and tape the sheets together by matching the corner{' '}
                          <strong>+</strong> registration marks along the overlap strips.
                        </span>
                      </li>
                      <li className="guide-step">
                        <span className="guide-num">2</span>
                        <span>
                          <strong>Cut &amp; Tack Face-Down:</strong> Print the mirrored A4 cutout
                          sheets on the <em>back</em> of colored cardstock, cut cleanly, and lightly
                          tack each letter <strong>face-down</strong> onto its matching mirrored
                          outline on the stencil using a small piece of low-tack double-sided tape.
                        </span>
                      </li>
                      <li className="guide-step">
                        <span className="guide-num">3</span>
                        <span>
                          <strong>Apply Wall Adhesive:</strong> Apply wall-safe adhesive (e.g.
                          removable mounting putty or tape) to the exposed backs of all letters.
                        </span>
                      </li>
                      <li className="guide-step">
                        <span className="guide-num">4</span>
                        <span>
                          <strong>Mount &amp; Peel:</strong> Use the printed horizontal{' '}
                          <em>Level Line</em> to align the entire stencil against the wall, press
                          every letter firmly onto the wall, and gently peel the stencil paper away.
                        </span>
                      </li>
                    </ol>
                  </div>
                )}
              </div>
            </section>
          </div>
        </aside>

        {/* ==================== MAIN WORKSPACE ==================== */}
        <main className="workspace">
          {/* Top Navigation Bar + Live Sheet Counters */}
          <div className="topbar">
            <div className="view-tabs" role="tablist" aria-label="Preview mode">
              <button
                id="tab-wall"
                type="button"
                role="tab"
                aria-selected={activeTab === 'wall'}
                className={`view-tab ${activeTab === 'wall' ? 'active' : ''}`}
                onClick={() => handleTabChange('wall')}
              >
                <Frame size={15} />
                Wall Preview
              </button>

              <button
                id="tab-cutout"
                type="button"
                role="tab"
                aria-selected={activeTab === 'cutout'}
                className={`view-tab ${activeTab === 'cutout' ? 'active' : ''}`}
                onClick={() => handleTabChange('cutout')}
              >
                <Scissors size={15} />
                A4 Cutout Layout
                <span className="tab-count">{nesting.sheets.length}</span>
              </button>

              <button
                id="tab-stencil"
                type="button"
                role="tab"
                aria-selected={activeTab === 'stencil'}
                className={`view-tab ${activeTab === 'stencil' ? 'active' : ''}`}
                onClick={() => handleTabChange('stencil')}
              >
                <Grid2x2 size={15} />
                Stencil Grid
                <span className="tab-count">{activeStencilGrid.totalSheets}</span>
              </button>
            </div>

            {/* Always-Visible Live Sheet Counters */}
            <div className="counters-strip" aria-live="polite">
              <div className="counter-pill" title="A4 sheets needed for true-shape nested mirrored cutout letters">
                <span className="counter-dot cutout" />
                <span>A4 Cutouts:</span>
                {isNesting ? (
                  <Loader2 size={13} className="spin" />
                ) : (
                  <strong>
                    {nesting.sheets.length} {nesting.sheets.length === 1 ? 'sheet' : 'sheets'}
                  </strong>
                )}
              </div>

              <div className="counter-pill" title="Full-grid alignment stencil sheets required for A3 vs A4">
                <span className="counter-dot stencil" />
                <span>Stencil:</span>
                <strong>{stencilBoth.a3.totalSheets} &times; A3</strong>
                <span className="counter-sep">/</span>
                <strong>{stencilBoth.a4.totalSheets} &times; A4</strong>
              </div>
            </div>
          </div>

          {/* Dual Export Action Bar */}
          <div className="export-bar" aria-label="1:1 Export and Print actions">
            {/* Output 1: Mirrored Cutout Letters (A4) */}
            <div className="export-group">
              <span className="export-group-label">
                <Scissors size={13} />
                Cutout Letters (A4)
              </span>
              <button
                id="btn-download-cutout-pdf"
                type="button"
                className="btn btn-cutout"
                disabled={!hasContent || isNesting || nesting.sheets.length === 0}
                onClick={() => exportCutoutPdf(nesting, currentFontMeta.name)}
              >
                <Download size={14} />
                Download PDF (1:1)
              </button>
              <span className="tooltip-wrap">
                <button
                  id="btn-print-cutout"
                  type="button"
                  className="btn btn-outline"
                  disabled={!hasContent || isNesting || nesting.sheets.length === 0}
                  onClick={() => triggerDirectPrint('cutout')}
                >
                  <Printer size={14} />
                  Print A4
                </button>
                <span className="tooltip-bubble" role="tooltip">
                  <strong>1:1 Print Tip:</strong> In your print dialog, set Paper to{' '}
                  <strong>A4</strong>, Scale to <strong>100% (Actual Size)</strong>, and Margins to{' '}
                  <strong>None</strong>.
                </span>
              </span>
            </div>

            <div className="export-divider" aria-hidden="true" />

            {/* Output 2: Mirrored Alignment Stencil (A3 / A4) */}
            <div className="export-group">
              <span className="export-group-label">
                <Grid2x2 size={13} />
                Alignment Stencil ({stencilPaper})
              </span>
              <button
                id="btn-download-stencil-pdf"
                type="button"
                className="btn btn-stencil"
                disabled={!hasContent || activeStencilGrid.tiles.length === 0}
                onClick={() => exportStencilPdf(layout, activeStencilGrid, currentFontMeta.name)}
              >
                <Download size={14} />
                Download {stencilPaper} PDF (1:1)
              </button>
              <span className="tooltip-wrap">
                <button
                  id="btn-print-stencil"
                  type="button"
                  className="btn btn-outline"
                  disabled={!hasContent || activeStencilGrid.tiles.length === 0}
                  onClick={() => triggerDirectPrint('stencil')}
                >
                  <Printer size={14} />
                  Print {stencilPaper}
                </button>
                <span className="tooltip-bubble" role="tooltip">
                  <strong>1:1 Print Tip:</strong> Set Paper to <strong>{stencilPaper}</strong> (
                  {activeStencilGrid.orientation}), Scale to <strong>100% (Actual Size)</strong>, and
                  Margins to <strong>None</strong> so tiles match cutouts 1:1.
                </span>
              </span>
            </div>
          </div>

          {/* Main Interactive Preview Stage */}
          <div ref={stageRef} className="stage">
            <div className="stage-inner">
              {activeTab === 'wall' && (
                <WallPreview
                  layout={layout}
                  wallWidthM={wallWidthM}
                  wallHeightM={wallHeightM}
                  swatch={swatch}
                  onSwatchChange={setSwatch}
                />
              )}

              {activeTab === 'cutout' && (
                <CutoutPreview
                  nesting={nesting}
                  isComputing={isNesting}
                  fontName={currentFontMeta.name}
                />
              )}

              {activeTab === 'stencil' && (
                <StencilPreview
                  layout={layout}
                  grid={activeStencilGrid}
                  paperId={stencilPaper}
                  onPaperChange={setStencilPaper}
                  fontName={currentFontMeta.name}
                />
              )}
            </div>
          </div>
        </main>
      </div>

      {/* Dedicated 1:1 Millimeter Direct Print Layer */}
      <PrintLayer
        target={printTarget}
        nesting={nesting}
        layout={layout}
        stencilGrid={activeStencilGrid}
        fontName={currentFontMeta.name}
      />
    </>
  )
}

export default App
