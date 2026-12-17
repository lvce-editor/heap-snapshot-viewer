import type { Test } from '@lvce-editor/test-with-playwright'

export const name = 'heap-snapshot-viewer.zz-average-shallow'

export const test: Test = async ({ Command, expect, FileSystem, Locator, Main }) => {
  const fixtureDir = await FileSystem.loadFixture(import.meta.resolve('../fixtures'))
  const heapSnapshot = await FileSystem.readFile(`${fixtureDir}/syntax.heapsnapshot`)
  const tmpDir = await FileSystem.getTmpDir()
  const uri = `${tmpDir}/syntax.heapsnapshot`
  await FileSystem.writeFile(uri, heapSnapshot)
  // eslint-disable-next-line e2e/prefer-typed-api -- pinned @lvce-editor/test-with-playwright does not type this fixture call
  await Command.execute('Workspace.setUri', tmpDir)
  await Main.openUri(uri)

  const filterInput = Locator('.HeapSnapshotFilterInput')
  await expect(filterInput).toBeVisible()
  await filterInput.type('Function')
  const disclosure = Locator('.HeapSnapshotDisclosure[name="toggle-aggregate:Function"]')
  // eslint-disable-next-line e2e/no-direct-click -- This extension-local disclosure does not have a shared page object.
  await disclosure.click()
  const averageShallow = Locator('.HeapSnapshotAggregateDetailValue').nth(2)
  await expect(averageShallow).toHaveText('30.61 B')
}
