import { access } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { describe, expect, test } from 'vitest'

import { enableVitePlusConfigDiscovery, resolveTsgolintBin } from '../src/tool.ts'
import type { OxcTool } from '../src/types.ts'
import { runProcess, type ProcessResult } from './process.ts'

const require = createRequire(import.meta.url)
const packageManifest = require('../package.json') as { version: string }

function runWrapper(tool: OxcTool): Promise<ProcessResult> {
  const wrapperPath = fileURLToPath(new URL(`../bin/${tool}.js`, import.meta.url))
  return runProcess(process.execPath, [wrapperPath, '.'])
}

describe('Oxc tool integration', () => {
  test('sets the Vite+ and type-aware environment for Oxlint', async () => {
    const environment: NodeJS.ProcessEnv = {}

    enableVitePlusConfigDiscovery(environment, 'oxlint')

    expect(environment.VP_VERSION).toBe(packageManifest.version)
    expect(environment.OXLINT_TSGOLINT_PATH).toBe(resolveTsgolintBin())
    await expect(access(environment.OXLINT_TSGOLINT_PATH!)).resolves.toBeUndefined()
  })

  test('leaves type-aware linting unset on platforms without a tsgolint binary', () => {
    const environment: NodeJS.ProcessEnv = {}
    const arch = Object.getOwnPropertyDescriptor(process, 'arch')!
    Object.defineProperty(process, 'arch', { ...arch, value: 'riscv64' })

    try {
      enableVitePlusConfigDiscovery(environment, 'oxlint')
    } finally {
      Object.defineProperty(process, 'arch', arch)
    }

    expect(environment.VP_VERSION).toBe(packageManifest.version)
    expect(environment).not.toHaveProperty('OXLINT_TSGOLINT_PATH')
  })

  test('keeps normal CLI use on the oxc command', async () => {
    for (const [tool, action] of [
      ['oxfmt', 'format'],
      ['oxlint', 'lint'],
    ] as const) {
      const result = await runWrapper(tool)

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain(`This ${tool} wrapper is for IDE extension use only.`)
      expect(result.stderr).toContain(`oxc ${tool === 'oxfmt' ? 'fmt' : 'lint'}`)
      expect(result.stderr).toContain(`To ${action} your code`)
    }
  })
})
