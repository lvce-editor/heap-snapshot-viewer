import type { HeapSnapshot } from '../HeapSnapshotState/HeapSnapshotState.ts'
import * as HeapSnapshotState from '../HeapSnapshotState/HeapSnapshotState.ts'

export const getHeapSnapshot = (id: number): HeapSnapshot | undefined => {
  return HeapSnapshotState.get(id)
}
