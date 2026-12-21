import { expect, test } from '@jest/globals'
import {
  createHeapSnapshotStringsFileSystemProviders,
  createHeapSnapshotStringsUri,
  formatHeapSnapshotStrings,
  getHeapSnapshotSourceUri,
} from '../src/parts/HeapSnapshotStrings/HeapSnapshotStrings.ts'

test('uses the original filename and path for local file URIs', () => {
  const sourceUri = 'file:///workspace/a path/heap%20snapshot?#1.heapsnapshot'
  const uri = createHeapSnapshotStringsUri(sourceUri)
  expect(uri).toBe('heapsnapshot-strings:///file/workspace/a path/heap%20snapshot?#1.heapsnapshot.json')
  expect(getHeapSnapshotSourceUri(uri)).toBe(sourceUri)
})

test.each([
  'file:///C:/Users/User/snapshot.heapsnapshot',
  'file://server/share/snapshot.heapsnapshot',
  'remote://host/workspace/snapshot.heapsnapshot',
  '/tmp/a path/snapshot.heapsnapshot',
])('round trips the source %s', (sourceUri) => {
  expect(getHeapSnapshotSourceUri(createHeapSnapshotStringsUri(sourceUri))).toBe(sourceUri)
})

test('decodes an older saved strings URI', () => {
  expect(getHeapSnapshotSourceUri('heapnapshot-strings:///file%3A%2F%2F%2Fworkspace%2Fheap%2520snapshot.heapsnapshot.json')).toBe(
    'file:///workspace/heap%20snapshot.heapsnapshot',
  )
})

test('decodes a saved readable strings URI with the legacy scheme', () => {
  expect(getHeapSnapshotSourceUri('heapnapshot-strings:///file/workspace/a.heapsnapshot.json')).toBe(
    'file:///workspace/a.heapsnapshot',
  )
})

test('uses the readable path for file URIs without an encoded source URI', () => {
  expect(createHeapSnapshotStringsUri('file:///home/simon/Downloads/X.heapsnapshot')).toBe(
    'heapsnapshot-strings:///file/home/simon/Downloads/X.heapsnapshot.json',
  )
})

test('formats strings as an indented JSON array sorted by Unicode character length', () => {
  const strings = ['longer', '😀', '', 'é', 'a\nb', 'a', 'a']
  const formatted = formatHeapSnapshotStrings(strings)
  expect(formatted).toBe('[\n  "",\n  "a",\n  "a",\n  "é",\n  "😀",\n  "a\\nb",\n  "longer"\n]')
  expect(JSON.parse(formatted)).toStrictEqual(['', 'a', 'a', 'é', '😀', 'a\nb', 'longer'])
})

test('formats empty and single-item string arrays as valid JSON', () => {
  expect(formatHeapSnapshotStrings([])).toBe('[]')
  expect(JSON.parse(formatHeapSnapshotStrings([]))).toStrictEqual([])

  const formatted = formatHeapSnapshotStrings(['single'])
  expect(formatted).toBe('[\n  "single"\n]')
  expect(JSON.parse(formatted)).toStrictEqual(['single'])
})

test('preserves quotes, backslashes, Unicode and control characters in JSON strings', () => {
  const controlCharacters = JSON.parse('"\\b\\t\\n\\f\\r\\u0000\\u001f"') as string
  const strings = ['quote " and slash \\', controlCharacters, 'é', '😀']
  const formatted = formatHeapSnapshotStrings(strings)
  expect(JSON.parse(formatted)).toStrictEqual(['é', '😀', controlCharacters, 'quote " and slash \\'])
  expect(formatted).toContain('\\b\\t\\n\\f\\r\\u0000\\u001f')
  expect(formatted).toContain('quote \\" and slash \\\\')
})

test('rejects malformed strings URIs', () => {
  expect(() => getHeapSnapshotSourceUri('heapsnapshot-strings:///bad%ZZ.json')).toThrow('Invalid heap snapshot strings URI')
  expect(() => getHeapSnapshotSourceUri('heapsnapshot-strings:///')).toThrow('Invalid heap snapshot strings URI')
  expect(() => getHeapSnapshotSourceUri('heapsnapshot-strings:///file/workspace/a.heapsnapshot')).toThrow(
    'Invalid heap snapshot strings URI',
  )
  expect(() => getHeapSnapshotSourceUri('heapnapshot-strings:///bad%ZZ.json')).toThrow('Invalid heap snapshot strings URI')
})

test('does not mutate the source string table', () => {
  const strings = Object.freeze(['longer', '', 'a'])
  expect(formatHeapSnapshotStrings(strings)).toBe('[\n  "",\n  "a",\n  "longer"\n]')
  expect(strings).toStrictEqual(['longer', '', 'a'])
})

test('providers are read-only and expose no file or directory mutation methods', () => {
  const providers = createHeapSnapshotStringsFileSystemProviders()
  expect(providers.map((provider) => provider.id)).toStrictEqual(['heapsnapshot-strings', 'heapnapshot-strings'])
  for (const provider of providers) {
    expect(provider.isReadonly()).toBe(true)
    for (const method of ['writeFile', 'mkdir', 'remove', 'rename']) {
      expect(provider).not.toHaveProperty(method)
    }
  }
})
