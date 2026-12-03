import { getHeapSnapshotStrings } from '../HeapSnapshotParserWorker/HeapSnapshotParserWorker.ts'
import { readHeapSnapshotBlob } from '../ReadHeapSnapshotBlob/ReadHeapSnapshotBlob.ts'

const scheme = 'heapnapshot-strings'
const prefix = `${scheme}:///`
const documentExtension = '.json'
const localFileUriPrefix = 'file:///'
const localFilePathPrefix = 'file/'
const otherSourcePathPrefix = 'uri/'

export const createHeapSnapshotStringsUri = (sourceUri: string): string => {
  const sourcePath = sourceUri.startsWith(localFileUriPrefix)
    ? `${localFilePathPrefix}${sourceUri.slice(localFileUriPrefix.length)}`
    : `${otherSourcePathPrefix}${sourceUri}`
  return `${prefix}${sourcePath}${documentExtension}`
}

export const getHeapSnapshotSourceUri = (uri: string): string => {
  if (!uri.startsWith(prefix) || !uri.endsWith(documentExtension)) {
    throw new Error('Invalid heap snapshot strings URI')
  }
  const sourcePath = uri.slice(prefix.length, -documentExtension.length)
  if (sourcePath.startsWith(localFilePathPrefix)) {
    return `${localFileUriPrefix}${sourcePath.slice(localFilePathPrefix.length)}`
  }
  try {
    // Older saved tabs encoded the entire source URI into one path segment.
    const sourceUri = sourcePath.startsWith(otherSourcePathPrefix)
      ? sourcePath.slice(otherSourcePathPrefix.length)
      : decodeURIComponent(sourcePath)
    if (sourceUri) {
      return sourceUri
    }
  } catch {
    throw new Error('Invalid heap snapshot strings URI')
  }
  throw new Error('Invalid heap snapshot strings URI')
}

interface SizedString {
  readonly length: number
  readonly value: string
}

const compareStrings = (a: SizedString, b: SizedString): number => {
  const lengthDifference = a.length - b.length
  if (lengthDifference !== 0) {
    return lengthDifference
  }
  if (a.value < b.value) {
    return -1
  }
  if (a.value > b.value) {
    return 1
  }
  return 0
}

export const formatHeapSnapshotStrings = (strings: readonly string[]): string =>
  JSON.stringify(
    strings
      .map((value) => ({ length: [...value].length, value }))
      .sort(compareStrings)
      .map(({ value }) => value),
    null,
    2,
  )

export const createHeapSnapshotStringsFileSystemProvider = () => ({
  id: scheme,
  isReadonly: () => true,
  readFile: async (uri: string): Promise<string> => {
    const sourceUri = getHeapSnapshotSourceUri(uri)
    const blob = await readHeapSnapshotBlob(sourceUri)
    const strings = await getHeapSnapshotStrings(blob)
    return formatHeapSnapshotStrings(strings)
  },
})
