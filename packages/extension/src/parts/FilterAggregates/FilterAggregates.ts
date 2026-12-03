import type { HeapSnapshotAggregate } from '../HeapSnapshot/HeapSnapshot.ts'

export const filterAggregates = (
  aggregates: readonly HeapSnapshotAggregate[],
  filterValue: string,
): readonly HeapSnapshotAggregate[] => {
  const filterValueLower = filterValue.toLowerCase()
  return aggregates.filter((item) => !filterValueLower || item.name.toLowerCase().includes(filterValueLower))
}
