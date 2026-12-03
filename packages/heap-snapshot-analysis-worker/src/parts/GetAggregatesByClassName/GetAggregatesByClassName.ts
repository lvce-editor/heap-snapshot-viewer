import type { Aggregate } from '../GetAggregatesByClassNameInternal/GetAggregatesByClassNameInternal.ts'
import * as GetAggregatesByClassNameInternal from '../GetAggregatesByClassNameInternal/GetAggregatesByClassNameInternal.ts'
import * as HeapSnapshotState from '../HeapSnapshotState/HeapSnapshotState.ts'

export const getAggregratesByClassName = (id: number): readonly Aggregate[] => {
  const snapshot = HeapSnapshotState.get(id)
  if (!snapshot || !('dominatorsTree' in snapshot)) {
    throw new Error(`Heap snapshot ${id} has not been analyzed`)
  }
  const { dominatorsTree, nodeFields, nodes, nodeTypes, retainedSizes, strings } = snapshot
  return GetAggregatesByClassNameInternal.getAggregratesByClassNameInternal(
    nodes,
    nodeFields,
    nodeTypes,
    strings,
    retainedSizes,
    dominatorsTree,
  )
}
