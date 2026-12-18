import { useEffect, useMemo, useRef, useState } from 'react'
import type { CutoutGlyphInput, NestingResult } from '../types'
import { runTrueShapeNesting } from '../engine/nestingCore'
import type { NestingWorkerResponse } from '../engine/nestingWorker'

const EMPTY_RESULT: NestingResult = {
  sheets: [],
  totalGlyphs: 0,
  computeMs: 0,
  averageUtilizationPct: 0,
}

export function useNestingWorker(inputs: CutoutGlyphInput[]): {
  result: NestingResult
  isComputing: boolean
} {
  const [settled, setSettled] = useState<{ signature: string; result: NestingResult }>({
    signature: '',
    result: EMPTY_RESULT,
  })

  const workerRef = useRef<Worker | null>(null)
  const requestIdRef = useRef(0)
  const pendingSigMapRef = useRef(new Map<number, string>())

  const signature = useMemo(() => {
    if (inputs.length === 0) return ''
    return inputs.map((i) => `${i.id}:${i.shapeKey}`).join('|')
  }, [inputs])

  useEffect(() => {
    let worker: Worker | null = null
    try {
      worker = new Worker(new URL('../engine/nestingWorker.ts', import.meta.url), {
        type: 'module',
      })
      worker.onmessage = (event: MessageEvent<NestingWorkerResponse>) => {
        const { requestId, result: nextResult } = event.data
        const sig = pendingSigMapRef.current.get(requestId)
        pendingSigMapRef.current.delete(requestId)
        if (requestId === requestIdRef.current && sig !== undefined) {
          setSettled({ signature: sig, result: nextResult })
        }
      }
      worker.onerror = () => {
        workerRef.current = null
      }
      workerRef.current = worker
    } catch {
      workerRef.current = null
    }

    return () => {
      if (worker) worker.terminate()
      workerRef.current = null
    }
  }, [])

  useEffect(() => {
    const myId = ++requestIdRef.current
    if (!signature) return

    const timer = window.setTimeout(() => {
      if (myId !== requestIdRef.current) return

      const worker = workerRef.current
      if (worker) {
        pendingSigMapRef.current.set(myId, signature)
        worker.postMessage({ requestId: myId, inputs })
      } else {
        const syncRes = runTrueShapeNesting(inputs)
        if (myId === requestIdRef.current) {
          setSettled({ signature, result: syncRes })
        }
      }
    }, 80)

    return () => {
      window.clearTimeout(timer)
    }
  }, [inputs, signature])

  if (!signature) {
    return { result: EMPTY_RESULT, isComputing: false }
  }

  return {
    result: settled.result,
    isComputing: settled.signature !== signature,
  }
}
