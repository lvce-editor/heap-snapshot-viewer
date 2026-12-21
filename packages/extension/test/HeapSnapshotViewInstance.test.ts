import type { ViewContext } from '@lvce-editor/api'
import type { VirtualDomNode } from '@lvce-editor/virtual-dom-worker'
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'
import { HeapSnapshotValidationError } from '../src/parts/HeapSnapshotValidationError/HeapSnapshotValidationError.ts'
import { createInstanceWithDependencies } from '../src/parts/HeapSnapshotViewInstance/HeapSnapshotViewInstance.ts'
import * as ParsedHeapSnapshotCache from '../src/parts/ParsedHeapSnapshotCache/ParsedHeapSnapshotCache.ts'

const heapSnapshot = JSON.stringify({
  edges: [2, 3, 7, 2, 4, 14],
  nodes: [9, 0, 1, 0, 2, 0, 0, 3, 1, 2, 5, 0, 0, 0, 3, 2, 3, 3, 0, 0, 0],
  snapshot: {
    meta: {
      edge_fields: ['type', 'name_or_index', 'to_node'],
      edge_types: [['context', 'element', 'property', 'internal', 'hidden', 'shortcut', 'weak']],
      node_fields: ['type', 'name', 'id', 'self_size', 'edge_count', 'trace_node_id', 'detachedness'],
      node_types: [
        [
          'hidden',
          'array',
          'string',
          'object',
          'code',
          'closure',
          'regexp',
          'number',
          'native',
          'synthetic',
          'concatenated string',
          'sliced string',
          'symbol',
          'bigint',
          'object shape',
        ],
      ],
    },
  },
  strings: ['(GC roots)', 'Widget', 'Controller', 'widget', 'controller'],
})

const parsedHeapSnapshot = {
  aggregates: [
    {
      count: 1,
      name: 'Widget',
      retainedSize: 5,
      shallowSize: 5,
      type: 'object',
    },
    {
      count: 1,
      name: 'Controller',
      retainedSize: 3,
      shallowSize: 3,
      type: 'object',
    },
  ],
  memoryByType: [
    {
      name: 'Objects',
      size: 8,
    },
  ],
  summary: {
    edgeCount: 2,
    nodeCount: 3,
    snapshotSize: heapSnapshot.length,
    totalShallowSize: 8,
  },
  timings: [
    {
      name: 'parse',
      time: 1,
    },
  ],
}

const context = {
  state: {
    filterValue: '',
  },
  uid: 7,
  uri: '/workspace/test.heapsnapshot',
  viewId: 'builtin.heap-snapshot-viewer',
} as unknown as ViewContext

const createLoadedInstance = async (
  instanceContext: ViewContext | undefined,
  dependencies: Parameters<typeof createInstanceWithDependencies>[1],
) => {
  const instance = await createInstanceWithDependencies(instanceContext, dependencies)
  for (let attempt = 0; attempt < 100 && 'loading' in instance.getComponentState(); attempt++) {
    await jest.advanceTimersByTimeAsync(0)
  }
  return instance
}

const renderNodes = (instance: { readonly render: () => unknown }): readonly VirtualDomNode[] => {
  const result = instance.render()
  if (!Array.isArray(result)) {
    throw new TypeError('expected virtual dom')
  }
  return result
}

beforeEach(() => {
  jest.useFakeTimers()
  ParsedHeapSnapshotCache.clear()
})

afterEach(() => {
  jest.useRealTimers()
})

test('reads the heap snapshot and delegates parsing to the parser worker', async () => {
  const readFileAsBlob = jest.fn(async (_uri: string) => new Blob([heapSnapshot]))
  const parseHeapSnapshot = jest.fn(async (_blob: Blob, _signal?: AbortSignal) => parsedHeapSnapshot)
  let time = 0
  const instance = await createLoadedInstance(context, {
    getPreference: async () => false,
    now: () => time++,
    parseHeapSnapshot,
    readFileAsBlob,
  })

  expect(readFileAsBlob).toHaveBeenCalledWith('/workspace/test.heapsnapshot')
  expect(parseHeapSnapshot).toHaveBeenCalledWith(expect.any(Blob), expect.any(AbortSignal))
  const dom = renderNodes(instance)
  expect(dom.some((node) => node.text === 'Widget')).toBe(true)
  expect(dom.some((node) => node.text === 'Controller')).toBe(true)
  expect(dom.some((node) => node.text === 'Nodes')).toBe(true)
  expect(dom.some((node) => node.text === '3')).toBe(true)
  expect(dom.some((node) => node.text === 'Processing timings')).toBe(false)

  instance.dispose?.()
})

test('filters aggregates and saves lightweight view state', async () => {
  const instance = await createLoadedInstance(context, {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot: async () => parsedHeapSnapshot,
    readFileAsBlob: async () => new Blob([heapSnapshot]),
  })

  await instance.handleEvent?.({
    name: 'filter',
    type: 'input',
    value: 'widget',
  })

  const dom = renderNodes(instance)
  expect(dom.some((node) => node.text === 'Widget')).toBe(true)
  expect(dom.some((node) => node.text === 'Controller')).toBe(false)
  expect(instance.saveState()).toStrictEqual({
    filterValue: 'widget',
    uri: '/workspace/test.heapsnapshot',
    view: 'constructors',
  })

  instance.dispose?.()
})

test('switches to statistics and back without reparsing, and saves the selected view', async () => {
  const parseHeapSnapshot = jest.fn(async () => parsedHeapSnapshot)
  const instance = await createLoadedInstance(context, {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot,
    readFileAsBlob: async () => new Blob([heapSnapshot]),
  })

  await instance.handleEvent?.({ name: 'view:statistics', type: 'click' })
  expect(renderNodes(instance).some((node) => node.className === 'HeapSnapshotDonut')).toBe(true)
  expect(renderNodes(instance).some((node) => node.className === 'HeapSnapshotTable')).toBe(false)
  await instance.handleEvent?.({ name: 'view:constructors', type: 'click' })
  expect(renderNodes(instance).some((node) => node.className === 'HeapSnapshotTable')).toBe(true)
  expect(parseHeapSnapshot).toHaveBeenCalledTimes(1)
  expect(instance.saveState()).toMatchObject({ view: 'constructors' })
})

test('reuses a parsed snapshot across recreated views and invalidates changed contents', async () => {
  const parseHeapSnapshot = jest.fn(async () => parsedHeapSnapshot)
  const dependencies = {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot,
    readFileAsBlob: async () => new Blob([heapSnapshot]),
  }
  const first = await createLoadedInstance(context, dependencies)
  first.dispose?.()
  const second = await createLoadedInstance(context, dependencies)
  expect(parseHeapSnapshot).toHaveBeenCalledTimes(1)
  second.dispose?.()

  const changedContext = context
  const changed = await createLoadedInstance(changedContext, {
    ...dependencies,
    readFileAsBlob: async () => new Blob([`${heapSnapshot} `]),
  })
  expect(parseHeapSnapshot).toHaveBeenCalledTimes(2)
  changed.dispose?.()
})

test('reads the timing preference and expands aggregate details', async () => {
  const getPreference = jest.fn(async (_key: string) => true)
  const instance = await createLoadedInstance(context, {
    getPreference,
    now: () => 0,
    parseHeapSnapshot: async () => parsedHeapSnapshot,
    readFileAsBlob: async () => new Blob([heapSnapshot]),
  })

  expect(getPreference).toHaveBeenCalledWith('heapSnapshotViewer.showTimings')
  expect(renderNodes(instance).some((node) => node.text === 'Processing timings')).toBe(true)

  await instance.handleEvent?.({
    name: 'toggle-aggregate:Widget',
    type: 'click',
  })

  const dom = renderNodes(instance)
  expect(dom.some((node) => node.text === 'Average shallow')).toBe(true)
  instance.dispose?.()
})

test('renders validation errors returned by the parser worker', async () => {
  const instance = await createLoadedInstance(context, {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot: async () => {
      throw new HeapSnapshotValidationError('The file is not valid JSON.')
    },
    readFileAsBlob: async () => new Blob(['not json']),
  })

  expect(renderNodes(instance).some((node) => node.text === 'The file is not valid JSON.')).toBe(true)
})

test('renders file system errors without describing valid data as inconsistent', async () => {
  const instance = await createLoadedInstance(context, {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot: async () => parsedHeapSnapshot,
    readFileAsBlob: async () => {
      throw new Error('path must be a valid file uri')
    },
  })

  expect(renderNodes(instance).some((node) => node.text === 'path must be a valid file uri')).toBe(true)
})

test('moves between bounded aggregate pages and resets the page when filtering', async () => {
  const aggregates = Array.from({ length: 501 }, (_, index) => ({
    count: 1,
    name: `Class${index}`,
    retainedSize: 1,
    shallowSize: 1,
    type: 'object',
  }))
  const instance = await createLoadedInstance(context, {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot: async () => ({ ...parsedHeapSnapshot, aggregates }),
    readFileAsBlob: async () => new Blob([heapSnapshot]),
  })

  expect(renderNodes(instance).filter((node) => node.className === 'HeapSnapshotClassName')).toHaveLength(500)

  await instance.handleEvent?.({ name: 'next-page', type: 'click' })

  expect(renderNodes(instance).filter((node) => node.className === 'HeapSnapshotClassName')).toHaveLength(1)
  expect(renderNodes(instance).some((node) => node.text === 'Class500')).toBe(true)

  await instance.handleEvent?.({ name: 'filter', type: 'input', value: 'Class0' })

  expect(renderNodes(instance).some((node) => node.text === 'Class0')).toBe(true)
})

test('component state exposes parsed data and edits the live filter', async () => {
  const instance = await createLoadedInstance(context, {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot: async () => parsedHeapSnapshot,
    readFileAsBlob: async () => new Blob([heapSnapshot]),
  })
  expect(instance.getComponentState()).toMatchObject({ summary: parsedHeapSnapshot.summary })
  instance.setComponentState({ ...instance.getComponentState(), filterValue: 'Widget' })
  expect(JSON.stringify(renderNodes(instance))).toContain('Widget')
  expect(JSON.stringify(renderNodes(instance))).not.toContain('Controller')
  await instance.handleEvent?.({ name: 'filter', type: 'input', value: 'Controller' })
  expect(instance.getComponentState()).toMatchObject({ filterValue: 'Controller' })
})

test('returns the standard file not found error when the heap snapshot does not exist', async () => {
  const instance = await createLoadedInstance(context, {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot: async () => parsedHeapSnapshot,
    readFileAsBlob: async () => {
      throw Object.assign(new Error("File not found: '/workspace/test.heapsnapshot'"), { code: 'ENOENT' })
    },
  })

  expect(instance.getComponentState()).toStrictEqual({ fileNotFound: true })
  expect(instance.render()).toStrictEqual({
    subType: 'file-not-found',
    type: 'error',
    uri: '/workspace/test.heapsnapshot',
  })
})

test('detects file not found errors by message when the error code is not available', async () => {
  const instance = await createLoadedInstance(context, {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot: async () => parsedHeapSnapshot,
    readFileAsBlob: async () => {
      throw new Error("Failed to read file: File not found: '/workspace/test.heapsnapshot'")
    },
  })

  expect(instance.render()).toStrictEqual({
    subType: 'file-not-found',
    type: 'error',
    uri: '/workspace/test.heapsnapshot',
  })
})

test('component state is available for a heap snapshot error', async () => {
  const instance = await createLoadedInstance(context, {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot: async () => parsedHeapSnapshot,
    readFileAsBlob: async () => {
      throw new Error('Missing file')
    },
  })
  expect(instance.getComponentState()).toStrictEqual({ errorMessage: 'Missing file' })
  instance.setComponentState({ errorMessage: 'Inspector error' })
  expect(JSON.stringify(renderNodes(instance))).toContain('Inspector error')
})

test('renders parsing before a pending parse finishes and ignores completion after disposal', async () => {
  const { promise: parsePromise, resolve: resolveParsing } = Promise.withResolvers<typeof parsedHeapSnapshot>()
  const { promise: started, resolve: parsingStarted } = Promise.withResolvers<void>()
  const requestRerender = jest.fn(async () => {})
  const instance = await createInstanceWithDependencies(
    { ...context, requestRerender },
    {
      getPreference: async () => false,
      now: () => 0,
      parseHeapSnapshot: () => {
        parsingStarted()
        return parsePromise
      },
      readFileAsBlob: async () => new Blob([heapSnapshot]),
    },
  )

  await started
  const loadingDom = renderNodes(instance)
  expect(loadingDom.some((node) => node.text === 'Parsing Heapsnapshot…')).toBe(true)
  expect(loadingDom.some((node) => node.text === `File size: ${heapSnapshot.length} B`)).toBe(true)
  expect(loadingDom.some((node) => node.role === 'status')).toBe(true)
  instance.dispose?.()
  resolveParsing(parsedHeapSnapshot)
  await jest.advanceTimersByTimeAsync(0)

  expect(instance.getComponentState()).toStrictEqual({ fileSize: heapSnapshot.length, loading: true })
  expect(requestRerender).toHaveBeenCalledTimes(1)
})

test('aborts parsing and releases ownership when a loading view is closed', async () => {
  const { promise: parsePromise, resolve: resolveParsing } = Promise.withResolvers<typeof parsedHeapSnapshot>()
  const { promise: started, resolve: parsingStarted } = Promise.withResolvers<void>()
  let signal: AbortSignal | undefined
  const instance = await createInstanceWithDependencies(context, {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot: (_blob, parseSignal) => {
      signal = parseSignal
      parsingStarted()
      return parsePromise
    },
    readFileAsBlob: async () => new Blob([heapSnapshot]),
  })

  await started
  instance.dispose?.()
  instance.dispose?.()
  expect(signal?.aborted).toBe(true)
  resolveParsing(parsedHeapSnapshot)
  await jest.advanceTimersByTimeAsync(0)
  expect(instance.getComponentState()).toStrictEqual({ fileSize: heapSnapshot.length, loading: true })
})

test('shows a zero-byte file size while parsing is pending', async () => {
  const { promise: parsePromise, resolve: resolveParsing } = Promise.withResolvers<typeof parsedHeapSnapshot>()
  const { promise: started, resolve: parsingStarted } = Promise.withResolvers<void>()
  const instance = await createInstanceWithDependencies(context, {
    getPreference: async () => false,
    now: () => 0,
    parseHeapSnapshot: () => {
      parsingStarted()
      return parsePromise
    },
    readFileAsBlob: async () => new Blob(),
  })

  await started
  expect(instance.getComponentState()).toStrictEqual({ fileSize: 0, loading: true })
  expect(renderNodes(instance).some((node) => node.text === 'File size: 0 B')).toBe(true)
  resolveParsing(parsedHeapSnapshot)
  await jest.advanceTimersByTimeAsync(0)
})

test('replaces the parsing state with results and requests a rerender', async () => {
  const { promise: parsePromise, resolve: resolveParsing } = Promise.withResolvers<typeof parsedHeapSnapshot>()
  const { promise: started, resolve: parsingStarted } = Promise.withResolvers<void>()
  const requestRerender = jest.fn(async () => {})
  const instance = await createInstanceWithDependencies(
    { ...context, requestRerender },
    {
      getPreference: async () => false,
      now: () => 0,
      parseHeapSnapshot: () => {
        parsingStarted()
        return parsePromise
      },
      readFileAsBlob: async () => new Blob([heapSnapshot]),
    },
  )

  await started
  expect(renderNodes(instance).some((node) => node.text === `File size: ${heapSnapshot.length} B`)).toBe(true)
  resolveParsing(parsedHeapSnapshot)
  await jest.advanceTimersByTimeAsync(0)

  expect(instance.getComponentState()).toMatchObject({ summary: parsedHeapSnapshot.summary })
  expect(requestRerender).toHaveBeenCalledTimes(2)
})
