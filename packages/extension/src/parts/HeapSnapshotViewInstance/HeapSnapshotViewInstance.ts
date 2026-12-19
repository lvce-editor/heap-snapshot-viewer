import {
  executeCommand,
  getPreference,
  showNotification,
  type ViewContext,
  type ViewEvent,
  type ViewRenderOutput,
  type VirtualDomViewInstance,
} from '@lvce-editor/api'
import type {
  HeapSnapshotAggregate,
  HeapSnapshotMemoryType,
  HeapSnapshotSummary,
  HeapSnapshotTiming,
  ParsedHeapSnapshot,
} from '../HeapSnapshot/HeapSnapshot.ts'
import * as FilterAggregates from '../FilterAggregates/FilterAggregates.ts'
import { acquire as acquireHeapSnapshotWorkers, parseHeapSnapshot } from '../HeapSnapshotParserWorker/HeapSnapshotParserWorker.ts'
import { createHeapSnapshotStringsUri } from '../HeapSnapshotStrings/HeapSnapshotStrings.ts'
import { isFileNotFoundError } from '../IsFileNotFoundError/IsFileNotFoundError.ts'
import * as ParsedHeapSnapshotCache from '../ParsedHeapSnapshotCache/ParsedHeapSnapshotCache.ts'
import { readHeapSnapshotBlob } from '../ReadHeapSnapshotBlob/ReadHeapSnapshotBlob.ts'
import { render, renderError, renderLoading } from '../RenderHeapSnapshot/RenderHeapSnapshot.ts'

export interface HeapSnapshotViewState {
  readonly aggregatePage: number
  readonly aggregates: readonly HeapSnapshotAggregate[]
  readonly expandedNames: readonly string[]
  readonly filterValue: string
  readonly memoryByType: readonly HeapSnapshotMemoryType[]
  readonly showTimings: boolean
  readonly summary: HeapSnapshotSummary
  readonly timings: readonly HeapSnapshotTiming[]
  readonly view: 'constructors' | 'statistics'
}

export type HeapSnapshotComponentState =
  | HeapSnapshotViewState
  | { readonly errorMessage: string }
  | { readonly fileNotFound: true }
  | { readonly fileSize?: number; readonly loading: true }

// requestRerender can be missing at runtime (e.g. contexts created without a renderer), so keep it optional.
interface HeapSnapshotViewContext extends Omit<ViewContext, 'requestRerender'> {
  readonly requestRerender?: ViewContext['requestRerender']
  readonly uri?: string
}

interface HeapSnapshotSavedState {
  readonly filterValue?: unknown
  readonly uri?: unknown
  readonly view?: unknown
}

export interface HeapSnapshotViewInstance extends VirtualDomViewInstance {
  readonly getComponentState: () => HeapSnapshotComponentState
  readonly render: () => ViewRenderOutput
  readonly saveState: () => HeapSnapshotSavedState
  readonly setComponentState: (state: HeapSnapshotComponentState) => void
}

export interface HeapSnapshotViewDependencies {
  readonly getPreference: (key: string) => Promise<unknown>
  readonly now: () => number
  readonly parseHeapSnapshot: (blob: Blob, signal?: AbortSignal) => Promise<ParsedHeapSnapshot>
  readonly readFileAsBlob: (uri: string) => Promise<Blob>
}

const defaultDependencies: HeapSnapshotViewDependencies = {
  getPreference,
  now: (): number => performance.now(),
  parseHeapSnapshot,
  readFileAsBlob: readHeapSnapshotBlob,
}

const ShowTimingsSetting = 'heapSnapshotViewer.showTimings'
const ToggleAggregatePrefix = 'toggle-aggregate:'

const getFingerprint = async (blob: Blob): Promise<string | undefined> => {
  try {
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  } catch {
    // Cache failures must not prevent opening a heap snapshot.
    return undefined
  }
}

const getSavedState = (context: HeapSnapshotViewContext | undefined): HeapSnapshotSavedState => {
  if (!context?.state || typeof context.state !== 'object') {
    return {}
  }
  return context.state
}

const getUri = (context: HeapSnapshotViewContext | undefined, savedState: HeapSnapshotSavedState): string => {
  if (typeof context?.uri === 'string') {
    return context.uri
  }
  return typeof savedState.uri === 'string' ? savedState.uri : ''
}

const getFilterValue = (savedState: HeapSnapshotSavedState): string => {
  return typeof savedState.filterValue === 'string' ? savedState.filterValue : ''
}

const getView = (savedState: HeapSnapshotSavedState): HeapSnapshotViewState['view'] => {
  return savedState.view === 'statistics' ? 'statistics' : 'constructors'
}

const measure = async <T>(
  name: string,
  operation: () => T | Promise<T>,
  now: () => number,
  timings: HeapSnapshotTiming[],
): Promise<T> => {
  const start = now()
  const result = await operation()
  timings.push({
    name,
    time: now() - start,
  })
  return result
}

export const createInstanceWithDependencies = async (
  context: HeapSnapshotViewContext | undefined,
  dependencies: HeapSnapshotViewDependencies,
): Promise<HeapSnapshotViewInstance> => {
  const savedState = getSavedState(context)
  const uri = getUri(context, savedState)
  let state: HeapSnapshotComponentState = { loading: true }
  let disposed = false
  const abortController = new AbortController()
  const releaseHeapSnapshotWorkers = acquireHeapSnapshotWorkers()
  const instance: HeapSnapshotViewInstance = {
    dispose(): void {
      if (disposed) {
        return
      }
      disposed = true
      abortController.abort()
      releaseHeapSnapshotWorkers()
    },
    getComponentState(): HeapSnapshotComponentState {
      return state
    },
    render(): ViewRenderOutput {
      if ('loading' in state) {
        return renderLoading(state.fileSize)
      }
      if ('fileNotFound' in state) {
        // Use the editor's standard file not found ui instead of a custom one.
        return {
          subType: 'file-not-found',
          type: 'error',
          uri,
        }
      }
      if ('errorMessage' in state) {
        return renderError(state.errorMessage)
      }
      return render({
        ...state,
        aggregates: FilterAggregates.filterAggregates(state.aggregates, state.filterValue),
      })
    },
    saveState(): HeapSnapshotSavedState {
      return {
        filterValue: 'filterValue' in state ? state.filterValue : getFilterValue(savedState),
        uri,
        view: 'view' in state ? state.view : getView(savedState),
      }
    },
    setComponentState(newState: HeapSnapshotComponentState): void {
      if ('loading' in newState) {
        throw new Error('Expected heap snapshot state')
      }
      state = newState
    },
  }

  const load = async (): Promise<void> => {
    const timings: HeapSnapshotTiming[] = []
    try {
      const preferencePromise = dependencies.getPreference(ShowTimingsSetting)
      const blobPromise = measure('read-file', () => dependencies.readFileAsBlob(uri), dependencies.now, timings)
      const [preference, blob] = await Promise.all([preferencePromise, blobPromise])
      if (disposed) {
        return
      }
      state = { fileSize: blob.size, loading: true }
      try {
        await context?.requestRerender?.()
      } catch {
        // The view may have been closed while processing was in progress.
      }
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- dispose() can set disposed while requestRerender is pending; TS does not track that
      if (disposed) {
        return
      }
      const showTimings = preference === true
      const fingerprint = await getFingerprint(blob)
      const cached = fingerprint ? ParsedHeapSnapshotCache.get(uri, fingerprint) : undefined
      const parsed = cached ?? (await dependencies.parseHeapSnapshot(blob, abortController.signal))
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- dispose() can set disposed while parseHeapSnapshot is pending; TS does not track that
      if (disposed) {
        return
      }
      if (fingerprint && !cached) {
        ParsedHeapSnapshotCache.set(uri, fingerprint, parsed)
      }
      state = {
        aggregatePage: 0,
        aggregates: parsed.aggregates,
        expandedNames: [],
        filterValue: getFilterValue(savedState),
        memoryByType: parsed.memoryByType,
        showTimings,
        summary: parsed.summary,
        timings: [...timings, ...parsed.timings],
        view: getView(savedState),
      }
    } catch (error) {
      if (!disposed && isFileNotFoundError(error)) {
        state = { fileNotFound: true }
      } else if (!disposed) {
        state = {
          errorMessage:
            error instanceof Error ? error.message : 'The heap snapshot could not be processed because its data is inconsistent.',
        }
      }
    }
    if (!disposed) {
      try {
        await context?.requestRerender?.()
      } catch {
        // The view may have been closed while processing was in progress.
      }
    }
  }

  void load()

  return {
    ...instance,
    handleEvent(event: Readonly<ViewEvent>): void {
      if (!('aggregatePage' in state)) {
        return
      }
      if (event.type === 'click' && (event.name === 'view:constructors' || event.name === 'view:statistics')) {
        state = {
          ...state,
          view: event.name === 'view:statistics' ? 'statistics' : 'constructors',
        }
        return
      }
      if (event.type === 'click' && event.name === 'view:strings') {
        void executeCommand('Main.openUri', createHeapSnapshotStringsUri(uri)).catch(async (error) => {
          await showNotification('error', error instanceof Error ? error.message : String(error))
        })
        return
      }
      if (event.type === 'click' && event.name === 'previous-page') {
        state = {
          ...state,
          aggregatePage: Math.max(0, state.aggregatePage - 1),
        }
        return
      }
      if (event.type === 'click' && event.name === 'next-page') {
        state = {
          ...state,
          aggregatePage: state.aggregatePage + 1,
        }
        return
      }
      if (event.type === 'click' && event.name?.startsWith(ToggleAggregatePrefix)) {
        const aggregateName = event.name.slice(ToggleAggregatePrefix.length)
        const expandedNames = state.expandedNames.includes(aggregateName)
          ? state.expandedNames.filter((name) => name !== aggregateName)
          : [...state.expandedNames, aggregateName]
        state = {
          ...state,
          expandedNames,
        }
        return
      }
      if (event.type !== 'input' || event.name !== 'filter') {
        return
      }
      const filterValue = typeof event.value === 'string' ? event.value : ''
      state = {
        ...state,
        aggregatePage: 0,
        filterValue,
      }
    },
  }
}

export const createInstance = (context?: ViewContext): Promise<HeapSnapshotViewInstance> => {
  return createInstanceWithDependencies(context, defaultDependencies)
}
