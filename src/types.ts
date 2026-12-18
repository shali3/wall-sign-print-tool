export type PathCommand =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'Q'; x1: number; y1: number; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: 'Z' }

export interface BBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
}

export type PaperId = 'A4' | 'A3'
export type StencilOrientation = 'auto' | 'portrait' | 'landscape'
export type PreviewTab = 'wall' | 'cutout' | 'stencil'

export interface PaperFormat {
  id: PaperId
  label: string
  widthMm: number
  heightMm: number
}

export const PAPER_FORMATS: Record<PaperId, PaperFormat> = {
  A4: { id: 'A4', label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 },
  A3: { id: 'A3', label: 'A3 (297 × 420 mm)', widthMm: 297, heightMm: 420 },
}

export const CUTOUT_PAPER = PAPER_FORMATS.A4
export const PRINT_MARGIN_MM = 10
export const CUTOUT_CLEARANCE_MM = 5
export const CUTOUT_USABLE_W_MM = CUTOUT_PAPER.widthMm - 2 * (PRINT_MARGIN_MM + CUTOUT_CLEARANCE_MM) // 180 mm
export const CUTOUT_USABLE_H_MM = CUTOUT_PAPER.heightMm - 2 * (PRINT_MARGIN_MM + CUTOUT_CLEARANCE_MM) // 267 mm

export const NESTING_ANGLES_DEG: readonly number[] = Array.from(
  { length: 24 },
  (_, i) => i * 15,
)

export interface CuratedFont {
  id: string
  name: string
  weightLabel: string
  styleNote: string
  file: string
  cssFamily: string
  cssWeight: number
}

export const CURATED_FONTS: readonly CuratedFont[] = [
  {
    id: 'rubik-bold',
    name: 'Rubik',
    weightLabel: 'Bold 700',
    styleNote: 'Rounded corners · Classic bold',
    file: 'Rubik-Bold.ttf',
    cssFamily: 'SignRubik',
    cssWeight: 700,
  },
  {
    id: 'heebo-extrabold',
    name: 'Heebo',
    weightLabel: 'ExtraBold 800',
    styleNote: 'Clean geometric · High contrast',
    file: 'Heebo-ExtraBold.ttf',
    cssFamily: 'SignHeebo',
    cssWeight: 800,
  },
  {
    id: 'assistant-extrabold',
    name: 'Assistant',
    weightLabel: 'ExtraBold 800',
    styleNote: 'Modern humanist · Crisp edges',
    file: 'Assistant-ExtraBold.ttf',
    cssFamily: 'SignAssistant',
    cssWeight: 800,
  },
  {
    id: 'secular-one',
    name: 'Secular One',
    weightLabel: 'Display 400',
    styleNote: 'Strong block display · Easy cuts',
    file: 'SecularOne-Regular.ttf',
    cssFamily: 'SignSecularOne',
    cssWeight: 400,
  },
  {
    id: 'suez-one',
    name: 'Suez One',
    weightLabel: 'Serif 400',
    styleNote: 'Bold editorial serif · Festive',
    file: 'SuezOne-Regular.ttf',
    cssFamily: 'SignSuezOne',
    cssWeight: 400,
  },
  {
    id: 'varela-round',
    name: 'Varela Round',
    weightLabel: 'Round 400',
    styleNote: 'Soft rounded terminals · Friendly',
    file: 'VarelaRound-Regular.ttf',
    cssFamily: 'SignVarelaRound',
    cssWeight: 400,
  },
  {
    id: 'fredoka-bold',
    name: 'Fredoka',
    weightLabel: 'Bold 700',
    styleNote: 'Playful chunky · Party banners',
    file: 'Fredoka-Bold.ttf',
    cssFamily: 'SignFredoka',
    cssWeight: 700,
  },
]

export interface CardstockSwatch {
  id: string
  name: string
  hex: string
  edgeHex: string
}

export const CARDSTOCK_SWATCHES: readonly CardstockSwatch[] = [
  { id: 'charcoal', name: 'Matte Black', hex: '#23262B', edgeHex: '#121417' },
  { id: 'terracotta', name: 'Terracotta', hex: '#C85A32', edgeHex: '#9A3F1F' },
  { id: 'cobalt', name: 'Royal Navy', hex: '#1E4A8A', edgeHex: '#13315E' },
  { id: 'forest', name: 'Pine Green', hex: '#245944', edgeHex: '#173C2D' },
  { id: 'gold', name: 'Warm Ochre', hex: '#C9932B', edgeHex: '#996D1B' },
  { id: 'plum', name: 'Burgundy', hex: '#7D2940', edgeHex: '#571A2B' },
  { id: 'white', name: 'Crisp White', hex: '#F9F8F5', edgeHex: '#D8D4CC' },
]

export interface LayoutGlyph {
  id: string
  char: string
  lineIndex: number
  /** Upright commands in block coordinates [0..blockWidthMm] x [0..blockHeightMm] */
  uprightCommands: PathCommand[]
  /** Horizontally mirrored commands in block coordinates for the alignment stencil */
  mirroredCommands: PathCommand[]
  /** Locally normalized horizontally mirrored commands starting at (0, 0) for A4 cutout nesting */
  localMirroredCommands: PathCommand[]
  localWidthMm: number
  localHeightMm: number
  bbox: BBox
}

export interface TextLayoutResult {
  glyphs: LayoutGlyph[]
  blockWidthMm: number
  blockHeightMm: number
  lineBaselinesMm: number[]
  tallestGlyphMm: number
  widestGlyphMm: number
  emSizeMm: number
  letterHeightMm: number
}

export interface MaxSizeEstimate {
  maxLetterHeightMm: number
  limitingChar: string | null
}

export interface CutoutGlyphInput {
  id: string
  char: string
  /** Cache key for identical shapes (e.g. char + fontSize) */
  shapeKey: string
  commands: PathCommand[]
  widthMm: number
  heightMm: number
}

export interface PlacedCutoutGlyph {
  id: string
  char: string
  angleDeg: number
  /** Top-left offset of the rotated bounding box in page coordinates (mm) */
  pageX: number
  pageY: number
  /** Guaranteed interior point inside the glyph body in page coordinates (mm) */
  labelX: number
  labelY: number
  /** Final commands directly in A4 page coordinates [0..210] x [0..297] (mm) */
  pageCommands: PathCommand[]
  rotatedWidthMm: number
  rotatedHeightMm: number
}

export interface CutoutSheet {
  sheetIndex: number
  widthMm: number
  heightMm: number
  placements: PlacedCutoutGlyph[]
  utilizationPct: number
  usedHeightMm: number
}

export interface NestingResult {
  sheets: CutoutSheet[]
  totalGlyphs: number
  computeMs: number
  averageUtilizationPct: number
}

export interface StencilTile {
  row: number
  col: number
  totalRows: number
  totalCols: number
  pageIndex: number
  pageWidthMm: number
  pageHeightMm: number
  printMarginMm: number
  overlapMm: number
  /** World coordinate (mm) corresponding to the tile's inner printable top-left corner */
  worldOriginX: number
  worldOriginY: number
  innerWidthMm: number
  innerHeightMm: number
  hasLeft: boolean
  hasRight: boolean
  hasTop: boolean
  hasBottom: boolean
}

export interface StencilGridLayout {
  paperId: PaperId
  orientation: 'portrait' | 'landscape'
  pageWidthMm: number
  pageHeightMm: number
  printMarginMm: number
  overlapMm: number
  rows: number
  cols: number
  totalSheets: number
  /** Total assembled grid inner area (mm) */
  assembledWidthMm: number
  assembledHeightMm: number
  /** Offset of the mirrored text block inside the assembled grid (mm) */
  textOffsetX: number
  textOffsetY: number
  /** Continuous horizontal wall-leveling reference line Y in assembled world coords (mm) */
  levelLineY: number
  /** Vertical centerline X in assembled world coords (mm) */
  centerLineX: number
  tiles: StencilTile[]
}
