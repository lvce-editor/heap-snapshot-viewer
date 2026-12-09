import { getHeapSnapshotStrings } from '../HeapSnapshotParserWorker/HeapSnapshotParserWorker.ts'
import { readHeapSnapshotBlob } from '../ReadHeapSnapshotBlob/ReadHeapSnapshotBlob.ts'

const scheme = 'heapsnapshot-strings'
// Strings tabs saved before the scheme was spelled correctly still use this scheme.
const legacyScheme = 'heapnapshot-strings'
const acceptedSchemes = [scheme, legacyScheme]
const documentExtension = '.json'
const localFileUriPrefix = 'file:///'
const localFilePathPrefix = 'file/'
const otherSourcePathPrefix = 'uri/'

export const createHeapSnapshotStringsUri = (sourceUri: string): string => {
  const sourcePath = sourceUri.startsWith(localFileUriPrefix)
    ? `${localFilePathPrefix}${sourceUri.slice(localFileUriPrefix.length)}`
    : `${otherSourcePathPrefix}${sourceUri}`
  return `${scheme}:///${sourcePath}${documentExtension}`
}

const getAcceptedPrefix = (uri: string): string | undefined => {
  for (const acceptedScheme of acceptedSchemes) {
    const prefix = `${acceptedScheme}:///`
    if (uri.startsWith(prefix)) {
      return prefix
    }
  }
  return undefined
}

export const getHeapSnapshotSourceUri = (uri: string): string => {
  const prefix = getAcceptedPrefix(uri)
  if (prefix === undefined || !uri.endsWith(documentExtension)) {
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

const createFileSystemProvider = (id: string) => ({
  id,
  isReadonly: () => true,
  readFile: async (uri: string): Promise<string> => {
    const sourceUri = getHeapSnapshotSourceUri(uri)
    const blob = await readHeapSnapshotBlob(sourceUri)
    const strings = await getHeapSnapshotStrings(blob)
    return formatHeapSnapshotStrings(strings)
  },
})

export const createHeapSnapshotStringsFileSystemProviders = () => acceptedSchemes.map(createFileSystemProvider)
