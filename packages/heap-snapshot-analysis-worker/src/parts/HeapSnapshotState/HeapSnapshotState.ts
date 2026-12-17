import type { ParsedHeapSnapshotData } from '../AnalyzeHeapSnapshot/AnalyzeHeapSnapshot.ts'
import type { calculateRetainedSizes } from '../CalculateRetainedSizes/CalculateRetainedSizes.ts'
import type { parseHeapSnapshotInternal } from '../ParseHeapSnapshotInternal/ParseHeapSnapshotInternal.ts'

type ParsedGraph = ParsedHeapSnapshotData &
  ReturnType<typeof calculateRetainedSizes> &
  Pick<ReturnType<typeof parseHeapSnapshotInternal>, 'firstEdgeIndexes'>

export type HeapSnapshot = ParsedHeapSnapshotData | ParsedGraph

const heapSnapshots: Record<number, HeapSnapshot | undefined> = Object.create(null)

export const add = (id: number, state: HeapSnapshot) => {
  heapSnapshots[id] = state
}

export const get = (id: number): HeapSnapshot | undefined => {
  return heapSnapshots[id]
}

export const getOrThrow = (id: number): HeapSnapshot => {
  const snapshot = heapSnapshots[id]
  if (!snapshot) {
    throw new Error(`Heap snapshot ${id} not found`)
  }
  return snapshot
}

export const remove = (id: number) => {
  delete heapSnapshots[id]
}
