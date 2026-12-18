import type { CutoutGlyphInput, NestingResult } from '../types'
import { runTrueShapeNesting } from './nestingCore'

export interface NestingWorkerRequest {
  requestId: number
  inputs: CutoutGlyphInput[]
}

export interface NestingWorkerResponse {
  requestId: number
  result: NestingResult
}

self.onmessage = (event: MessageEvent<NestingWorkerRequest>) => {
  const { requestId, inputs } = event.data
  const result = runTrueShapeNesting(inputs)
  const response: NestingWorkerResponse = { requestId, result }
  self.postMessage(response)
}
