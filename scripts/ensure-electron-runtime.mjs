import { access, readFile, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const electronDirectory = path.join(process.cwd(), 'node_modules', 'electron')
const pathFile = path.join(electronDirectory, 'path.txt')
const executableRelativePath =
  process.platform === 'win32'
    ? 'electron.exe'
    : process.platform === 'darwin'
      ? path.join('Electron.app', 'Contents', 'MacOS', 'Electron')
      : 'electron'
const executablePath = path.join(electronDirectory, 'dist', executableRelativePath)

async function exists(filePath) {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

async function repairPathFile() {
  const currentValue = await readFile(pathFile, 'utf8').catch(() => '')
  if (currentValue !== executableRelativePath) {
    await writeFile(pathFile, executableRelativePath, 'utf8')
    console.log('Electron runtime registration repaired.')
  }
}

if (!(await exists(electronDirectory))) {
  throw new Error('Electron dependency is missing. Run `npm install` first.')
}

if (!(await exists(executablePath))) {
  const installerPath = path.join(electronDirectory, 'install.js')
  if (!(await exists(installerPath))) {
    throw new Error('Electron installer is missing. Run `npm install` first.')
  }

  console.log('Electron runtime is incomplete. Running the bundled installer...')
  const result = spawnSync(process.execPath, [installerPath], {
    cwd: electronDirectory,
    stdio: 'inherit'
  })

  if (result.status !== 0 || !(await exists(executablePath))) {
    throw new Error(
      'Electron runtime installation failed. Check the network or proxy, then run `npm run prepare:electron` again.'
    )
  }
}

await repairPathFile()
