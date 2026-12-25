#!/usr/bin/env node

import { getVersions, runTool, TOOL_USAGE } from './tool.ts'
import type { OxcTool } from './types.ts'
import { initializeVsCodeSettings, type VsCodeSettingsInitialization } from './vscode-settings.ts'

const INIT_VERBS: Record<VsCodeSettingsInitialization, string> = {
  created: 'Created',
  unchanged: 'Already configured',
  updated: 'Updated',
}

const HELP = `Usage: oxc <command> [options] [tool arguments]

Commands:
  init       Create or update VS Code settings for oxc.config.*
  lint       Run Oxlint with the lint section from oxc.config.*
  fmt        Run Oxfmt with the fmt section from oxc.config.*

Options:
  -h, --help           Show this help
  -V, --version        Show the oxc-kit, Oxfmt, and Oxlint versions
`

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2)
  if (!command || command === '--help' || command === '-h') {
    process.stdout.write(HELP)
    return
  }

  if (command === '--version' || command === '-V') {
    for (const [name, version] of Object.entries(getVersions())) {
      process.stdout.write(`${name} ${version}\n`)
    }
    return
  }

  if (command === 'init') {
    if (args.length > 0) {
      throw new Error(`The init command does not accept arguments\n\n${HELP}`)
    }

    const result = await initializeVsCodeSettings()
    process.stdout.write(`${INIT_VERBS[result]} .vscode/settings.json\n`)
    return
  }

  const tool = (Object.keys(TOOL_USAGE) as OxcTool[]).find(
    (candidate) => TOOL_USAGE[candidate].command === command,
  )
  if (tool) {
    await runTool(tool, args)
    return
  }

  throw new Error(`Unknown command: ${command}\n\n${HELP}`)
}

try {
  await main()
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(`oxc: ${message}\n`)
  process.exitCode = 1
}
