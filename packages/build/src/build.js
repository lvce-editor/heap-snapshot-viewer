import { bundleJs, packageExtension } from '@lvce-editor/package-extension'
import fs, { readFileSync } from 'node:fs'
import path, { join } from 'node:path'
import { root } from './root.js'

const extension = path.join(root, 'packages', 'extension')

fs.rmSync(join(root, 'dist'), { recursive: true, force: true })

fs.mkdirSync(path.join(root, 'dist'))

const packageJson = JSON.parse(readFileSync(join(extension, 'package.json')).toString())
delete packageJson.xo
delete packageJson.jest
delete packageJson.prettier
delete packageJson.devDependencies

fs.writeFileSync(join(root, 'dist', 'package.json'), JSON.stringify(packageJson, null, 2) + '\n')
fs.copyFileSync(join(root, 'README.md'), join(root, 'dist', 'README.md'))
fs.copyFileSync(join(root, 'LICENSE'), join(root, 'dist', 'LICENSE'))
fs.copyFileSync(join(root, 'ThirdPartyNotices.txt'), join(root, 'dist', 'ThirdPartyNotices.txt'))
fs.copyFileSync(join(extension, 'extension.json'), join(root, 'dist', 'extension.json'))
fs.cpSync(join(extension, 'src'), join(root, 'dist', 'src'), {
  recursive: true,
})
fs.cpSync(join(extension, 'media'), join(root, 'dist', 'media'), {
  recursive: true,
})

const sourceMap = false

await Promise.all([
  bundleJs(
    join(root, 'packages', 'heap-snapshot-parser-worker', 'src', 'heapSnapshotParserWorkerMain.ts'),
    join(root, 'dist', 'dist', 'heapSnapshotParserWorkerMain.js'),
    sourceMap,
  ),
  bundleJs(
    join(root, 'packages', 'heap-snapshot-analysis-worker', 'src', 'heapSnapshotAnalysisWorkerMain.ts'),
    join(root, 'dist', 'dist', 'heapSnapshotAnalysisWorkerMain.js'),
    sourceMap,
  ),
  bundleJs(
    join(extension, 'src', 'heapSnapshotViewerMain.ts'),
    join(root, 'dist', 'dist', 'heapSnapshotViewerMain.js'),
    sourceMap,
  ),
])

await packageExtension({
  highestCompression: true,
  inDir: join(root, 'dist'),
  outFile: join(root, 'extension.tar.br'),
})
