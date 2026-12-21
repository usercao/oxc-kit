import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import type { OxcTool } from '../src/types.ts'
import { startLspSession } from '../test/lsp-session.ts'
import { runProcess, type ProcessResult } from '../test/process.ts'

type PackageBin = 'oxc' | OxcTool

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const yarnCommand = process.platform === 'win32' ? 'yarn.cmd' : 'yarn'

async function runCommand(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ProcessResult> {
  const result = await runProcess(command, args, { cwd, env })
  if (result.exitCode !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} exited with code ${result.exitCode}\n${result.stdout}${result.stderr}`,
    )
  }
  return result
}

function packageEnvironment(projectDirectory: string): NodeJS.ProcessEnv {
  const binDirectory = path.join(projectDirectory, 'node_modules', '.bin')
  return {
    ...process.env,
    PATH: `${binDirectory}${path.delimiter}${process.env.PATH ?? ''}`,
  }
}

function packageBinPath(name: PackageBin, projectDirectory: string): string {
  return path.join(
    projectDirectory,
    'node_modules',
    'oxc-kit',
    name === 'oxc' ? 'dist/cli.js' : `bin/${name}.js`,
  )
}

function runPackageBin(
  name: PackageBin,
  args: string[],
  projectDirectory: string,
): Promise<ProcessResult> {
  return runCommand(
    process.execPath,
    [packageBinPath(name, projectDirectory), ...args],
    projectDirectory,
    packageEnvironment(projectDirectory),
  )
}

async function initializeLanguageServer(tool: OxcTool, projectDirectory: string): Promise<void> {
  const session = startLspSession(packageBinPath(tool, projectDirectory), {
    cwd: projectDirectory,
    env: packageEnvironment(projectDirectory),
    name: `installed ${tool}`,
    timeoutMs: 15_000,
  })
  const rootUri = pathToFileURL(projectDirectory).href
  const options =
    tool === 'oxfmt'
      ? { 'fmt.configPath': 'oxc.config.mjs', 'fmt.disableNestedConfig': true }
      : { configPath: 'oxc.config.mjs', disableNestedConfig: true }

  try {
    await session.request('initialize', {
      capabilities: {},
      initializationOptions: [{ options, workspaceUri: rootUri }],
      processId: process.pid,
      rootUri,
      workspaceFolders: [{ name: 'package-smoke', uri: rootUri }],
    })
  } finally {
    await session.close()
  }
}

const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'oxc-kit-package-'))
const tarballPath = path.join(temporaryDirectory, 'oxc-kit.tgz')
const projectDirectory = path.join(temporaryDirectory, 'consumer')

try {
  await runCommand(yarnCommand, ['pack', '--out', tarballPath], repositoryRoot)
  await mkdir(projectDirectory)
  await writeFile(
    path.join(projectDirectory, 'package.json'),
    JSON.stringify({ name: 'package-smoke', private: true, type: 'module' }),
  )
  await runCommand(
    npmCommand,
    ['install', '--no-audit', '--no-fund', tarballPath],
    projectDirectory,
  )
  await writeFile(
    path.join(projectDirectory, 'oxc.config.mjs'),
    `export default {
  fmt: { semi: false, singleQuote: true },
  lint: { rules: { 'no-debugger': 'deny' } },
}
`,
  )
  await writeFile(path.join(projectDirectory, 'source.ts'), "const message = 'hello'\n")

  await runCommand(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      "import { defineConfig } from 'oxc-kit'; if (typeof defineConfig !== 'function') process.exit(1)",
    ],
    projectDirectory,
  )

  const help = await runPackageBin('oxc', ['--help'], projectDirectory)
  if (!help.stdout.includes('Usage: oxc')) {
    throw new Error(`Installed oxc returned unexpected help output:\n${help.stdout}${help.stderr}`)
  }
  await runPackageBin('oxc', ['fmt', '--check', 'source.ts'], projectDirectory)
  await runPackageBin('oxc', ['lint', 'source.ts'], projectDirectory)
  await initializeLanguageServer('oxfmt', projectDirectory)
  await initializeLanguageServer('oxlint', projectDirectory)
} finally {
  await rm(temporaryDirectory, { force: true, recursive: true })
}
