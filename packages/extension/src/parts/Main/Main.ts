import { activate as activateExtensionApi, registerFileSystemProvider, registerView } from '@lvce-editor/api'
import { dispose as disposeHeapSnapshotParserWorker } from '../HeapSnapshotParserWorker/HeapSnapshotParserWorker.ts'
import { createHeapSnapshotStringsFileSystemProviders } from '../HeapSnapshotStrings/HeapSnapshotStrings.ts'
import { view } from '../HeapSnapshotView/HeapSnapshotView.ts'

const state = {
  isActivated: false,
}

export const activate = async (): Promise<void> => {
  if (state.isActivated) {
    return
  }
  state.isActivated = true
  await activateExtensionApi()
  for (const provider of createHeapSnapshotStringsFileSystemProviders()) {
    registerFileSystemProvider(provider)
  }
  registerView(view)
}

export const deactivate = async (): Promise<void> => {
  await disposeHeapSnapshotParserWorker()
}
