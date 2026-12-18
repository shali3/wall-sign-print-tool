import type { BBox, PathCommand } from '../types'

/**
 * Convert opentype.js Path commands into plain serializable PathCommand objects.
 */
export function normalizeOpentypeCommands(
  commands: ReadonlyArray<{
    type: string
    x?: number
    y?: number
    x1?: number
    y1?: number
    x2?: number
    y2?: number
  }>,
): PathCommand[] {
  const out: PathCommand[] = []
  for (const cmd of commands) {
    switch (cmd.type) {
      case 'M':
        out.push({ type: 'M', x: cmd.x ?? 0, y: cmd.y ?? 0 })
        break
      case 'L':
        out.push({ type: 'L', x: cmd.x ?? 0, y: cmd.y ?? 0 })
        break
      case 'Q':
        out.push({
          type: 'Q',
          x1: cmd.x1 ?? 0,
          y1: cmd.y1 ?? 0,
          x: cmd.x ?? 0,
          y: cmd.y ?? 0,
        })
        break
      case 'C':
        out.push({
          type: 'C',
          x1: cmd.x1 ?? 0,
          y1: cmd.y1 ?? 0,
          x2: cmd.x2 ?? 0,
          y2: cmd.y2 ?? 0,
          x: cmd.x ?? 0,
          y: cmd.y ?? 0,
        })
        break
      case 'Z':
        out.push({ type: 'Z' })
        break
    }
  }
  return out
}

export function translatePath(commands: readonly PathCommand[], dx: number, dy: number): PathCommand[] {
  return commands.map((cmd) => {
    switch (cmd.type) {
      case 'M':
        return { type: 'M', x: cmd.x + dx, y: cmd.y + dy }
      case 'L':
        return { type: 'L', x: cmd.x + dx, y: cmd.y + dy }
      case 'Q':
        return { type: 'Q', x1: cmd.x1 + dx, y1: cmd.y1 + dy, x: cmd.x + dx, y: cmd.y + dy }
      case 'C':
        return {
          type: 'C',
          x1: cmd.x1 + dx,
          y1: cmd.y1 + dy,
          x2: cmd.x2 + dx,
          y2: cmd.y2 + dy,
          x: cmd.x + dx,
          y: cmd.y + dy,
        }
      case 'Z':
        return { type: 'Z' }
    }
  })
}

/**
 * Mirror path horizontally around line x = axisX (maps x -> 2*axisX - x).
 */
export function mirrorPathX(commands: readonly PathCommand[], axisX: number): PathCommand[] {
  const twoAxis = 2 * axisX
  return commands.map((cmd) => {
    switch (cmd.type) {
      case 'M':
        return { type: 'M', x: twoAxis - cmd.x, y: cmd.y }
      case 'L':
        return { type: 'L', x: twoAxis - cmd.x, y: cmd.y }
      case 'Q':
        return { type: 'Q', x1: twoAxis - cmd.x1, y1: cmd.y1, x: twoAxis - cmd.x, y: cmd.y }
      case 'C':
        return {
          type: 'C',
          x1: twoAxis - cmd.x1,
          y1: cmd.y1,
          x2: twoAxis - cmd.x2,
          y2: cmd.y2,
          x: twoAxis - cmd.x,
          y: cmd.y,
        }
      case 'Z':
        return { type: 'Z' }
    }
  })
}

/**
 * Rotate path clockwise by angleDeg around the origin (0, 0).
 */
export function rotatePath(commands: readonly PathCommand[], angleDeg: number): PathCommand[] {
  if (angleDeg === 0) return commands.slice()
  const rad = (angleDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const rx = (x: number, y: number) => x * cos - y * sin
  const ry = (x: number, y: number) => x * sin + y * cos

  return commands.map((cmd) => {
    switch (cmd.type) {
      case 'M':
        return { type: 'M', x: rx(cmd.x, cmd.y), y: ry(cmd.x, cmd.y) }
      case 'L':
        return { type: 'L', x: rx(cmd.x, cmd.y), y: ry(cmd.x, cmd.y) }
      case 'Q':
        return {
          type: 'Q',
          x1: rx(cmd.x1, cmd.y1),
          y1: ry(cmd.x1, cmd.y1),
          x: rx(cmd.x, cmd.y),
          y: ry(cmd.x, cmd.y),
        }
      case 'C':
        return {
          type: 'C',
          x1: rx(cmd.x1, cmd.y1),
          y1: ry(cmd.x1, cmd.y1),
          x2: rx(cmd.x2, cmd.y2),
          y2: ry(cmd.x2, cmd.y2),
          x: rx(cmd.x, cmd.y),
          y: ry(cmd.x, cmd.y),
        }
      case 'Z':
        return { type: 'Z' }
    }
  })
}

/**
 * Flatten a PathCommand list into closed sub-polygons for exact geometric bounding
 * boxes and deterministic scanline rasterization.
 */
export function flattenPathToPolygons(
  commands: readonly PathCommand[],
  stepsPerCurve = 10,
): Array<Array<{ x: number; y: number }>> {
  const polygons: Array<Array<{ x: number; y: number }>> = []
  let current: Array<{ x: number; y: number }> = []
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0

  for (const cmd of commands) {
    if (cmd.type === 'M') {
      if (current.length > 2) polygons.push(current)
      current = [{ x: cmd.x, y: cmd.y }]
      cx = cmd.x
      cy = cmd.y
      sx = cmd.x
      sy = cmd.y
    } else if (cmd.type === 'L') {
      current.push({ x: cmd.x, y: cmd.y })
      cx = cmd.x
      cy = cmd.y
    } else if (cmd.type === 'Q') {
      const p0x = cx
      const p0y = cy
      for (let i = 1; i <= stepsPerCurve; i++) {
        const t = i / stepsPerCurve
        const mt = 1 - t
        const x = mt * mt * p0x + 2 * mt * t * cmd.x1 + t * t * cmd.x
        const y = mt * mt * p0y + 2 * mt * t * cmd.y1 + t * t * cmd.y
        current.push({ x, y })
      }
      cx = cmd.x
      cy = cmd.y
    } else if (cmd.type === 'C') {
      const p0x = cx
      const p0y = cy
      for (let i = 1; i <= stepsPerCurve; i++) {
        const t = i / stepsPerCurve
        const mt = 1 - t
        const x =
          mt * mt * mt * p0x +
          3 * mt * mt * t * cmd.x1 +
          3 * mt * t * t * cmd.x2 +
          t * t * t * cmd.x
        const y =
          mt * mt * mt * p0y +
          3 * mt * mt * t * cmd.y1 +
          3 * mt * t * t * cmd.y2 +
          t * t * t * cmd.y
        current.push({ x, y })
      }
      cx = cmd.x
      cy = cmd.y
    } else if (cmd.type === 'Z') {
      if (current.length > 0 && (cx !== sx || cy !== sy)) {
        current.push({ x: sx, y: sy })
      }
      if (current.length > 2) polygons.push(current)
      current = []
      cx = sx
      cy = sy
    }
  }
  if (current.length > 2) polygons.push(current)
  return polygons
}

/**
 * Compute tight visual bounding box of a path (evaluating curves accurately).
 */
export function getPathBounds(commands: readonly PathCommand[]): BBox {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  const polys = flattenPathToPolygons(commands, 12)
  for (const poly of polys) {
    for (const pt of poly) {
      if (pt.x < minX) minX = pt.x
      if (pt.y < minY) minY = pt.y
      if (pt.x > maxX) maxX = pt.x
      if (pt.y > maxY) maxY = pt.y
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 }
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  }
}

/**
 * Rotate path by angleDeg and shift so its tight bounding box starts at (0, 0).
 */
export function rotateAndNormalizePath(
  commands: readonly PathCommand[],
  angleDeg: number,
): { commands: PathCommand[]; width: number; height: number } {
  const rotated = rotatePath(commands, angleDeg)
  const bounds = getPathBounds(rotated)
  return {
    commands: translatePath(rotated, -bounds.minX, -bounds.minY),
    width: bounds.width,
    height: bounds.height,
  }
}

const fmt = (n: number) => Number(n.toFixed(3)).toString()

/**
 * Serialize PathCommand[] to an SVG path `d` string.
 */
export function pathToSvgD(commands: readonly PathCommand[]): string {
  const parts: string[] = []
  for (const cmd of commands) {
    switch (cmd.type) {
      case 'M':
        parts.push(`M${fmt(cmd.x)} ${fmt(cmd.y)}`)
        break
      case 'L':
        parts.push(`L${fmt(cmd.x)} ${fmt(cmd.y)}`)
        break
      case 'Q':
        parts.push(`Q${fmt(cmd.x1)} ${fmt(cmd.y1)} ${fmt(cmd.x)} ${fmt(cmd.y)}`)
        break
      case 'C':
        parts.push(
          `C${fmt(cmd.x1)} ${fmt(cmd.y1)} ${fmt(cmd.x2)} ${fmt(cmd.y2)} ${fmt(cmd.x)} ${fmt(cmd.y)}`,
        )
        break
      case 'Z':
        parts.push('Z')
        break
    }
  }
  return parts.join('')
}
