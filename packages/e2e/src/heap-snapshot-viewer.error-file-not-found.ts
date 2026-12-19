import type { Test } from '@lvce-editor/test-with-playwright'

export const name = 'heap-snapshot-viewer.error-file-not-found'

export const test: Test = async ({ Command, expect, FileSystem, Locator, Main }) => {
  const tmpDir = await FileSystem.getTmpDir()
  const uri = `${tmpDir}/missing.heapsnapshot`
  // eslint-disable-next-line e2e/prefer-typed-api -- pinned @lvce-editor/test-with-playwright does not type this fixture call
  await Command.execute('Workspace.setUri', tmpDir)
  await Main.openUri(uri)

  const error = Locator('.TextEditorError')
  const errorIcon = Locator('.TextEditorError .MaskIconError')
  const errorMessage = Locator('.TextEditorErrorMessage')
  const customErrorTitle = Locator('.HeapSnapshotErrorTitle')
  await expect(error).toBeVisible()
  await expect(errorIcon).toBeVisible()
  await expect(errorMessage).toHaveText(`File not found: '${uri}'`)
  await expect(customErrorTitle).toBeHidden()
}
