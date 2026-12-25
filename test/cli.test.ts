import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, test } from 'vitest'

import {
  cleanupTemporaryDirectories,
  createTempDirectory,
  createUnifiedFixture,
} from './helpers.ts'
import { runProcess } from './process.ts'

const CLI_PATH = fileURLToPath(new URL('../src/cli.ts', import.meta.url))

async function runOxc(
  command: 'fmt' | 'lint',
  args: string[],
  cwd: string,
): Promise<{ exitCode: number | null; output: string }> {
  const { exitCode, stderr, stdout } = await runProcess(
    process.execPath,
    [CLI_PATH, command, ...args],
    { cwd },
  )
  return { exitCode, output: stdout + stderr }
}

afterEach(async () => {
  await cleanupTemporaryDirectories()
})

describe('oxc CLI', () => {
  test('prints the versions of oxc-kit and the tools it runs', async () => {
    const { exitCode, stdout } = await runProcess(process.execPath, [CLI_PATH, '--version'])

    expect(exitCode).toBe(0)
    expect(stdout).toMatch(
      /^oxc-kit \d+\.\d+\.\d+\S*\noxfmt \d+\.\d+\.\d+\noxlint \d+\.\d+\.\d+\n$/,
    )
  })

  test('runs Oxfmt and Oxlint with their unified config sections', async () => {
    const { directory } = await createUnifiedFixture()
    const sourcePath = path.join(directory, 'source.ts')
    await writeFile(sourcePath, `const message = "hello";\nconsole.log(message);\n`)

    expect((await runOxc('fmt', ['source.ts'], directory)).exitCode).toBe(0)
    expect(await readFile(sourcePath, 'utf8')).toBe(
      `const message = 'hello'\nconsole.log(message)\n`,
    )
    expect((await runOxc('fmt', ['--check', '.'], directory)).exitCode).toBe(0)
    expect((await runOxc('lint', ['source.ts'], directory)).exitCode).toBe(0)
  })

  test('loads an ES module config without a package type warning', async () => {
    const directory = await createTempDirectory('oxc-kit-typeless-')
    await writeFile(path.join(directory, 'package.json'), '{ "name": "fixture" }\n')
    await writeFile(
      path.join(directory, 'oxc.config.ts'),
      'export default { fmt: { semi: false } }\n',
    )
    await writeFile(path.join(directory, 'source.ts'), 'const message = "hello"\n')

    const { exitCode, output } = await runOxc('fmt', ['--check', 'source.ts'], directory)

    expect(exitCode).toBe(0)
    expect(output).not.toContain('MODULE_TYPELESS_PACKAGE_JSON')
  })

  test('loads a parent unified config from a nested working directory', async () => {
    const { directory } = await createUnifiedFixture()
    const nestedDirectory = path.join(directory, 'packages', 'app')
    await mkdir(nestedDirectory, { recursive: true })
    const sourcePath = path.join(nestedDirectory, 'source.ts')
    await writeFile(sourcePath, 'const message = "hello";\n')

    expect((await runOxc('fmt', ['source.ts'], nestedDirectory)).exitCode).toBe(0)
    expect(await readFile(sourcePath, 'utf8')).toBe("const message = 'hello'\n")
  })

  test('returns the underlying Oxlint failure code', async () => {
    const { directory } = await createUnifiedFixture()
    await writeFile(path.join(directory, 'source.ts'), 'debugger\n')
    const { exitCode, output } = await runOxc('lint', ['source.ts'], directory)

    expect(exitCode).not.toBe(0)
    expect(output).toContain('eslint(no-debugger)')
  })

  test('preserves sortPackageJson rules for package.json files', async () => {
    const directory = await createTempDirectory('oxc-kit-package-json-')

    await writeFile(
      path.join(directory, 'oxc.config.mjs'),
      `export default {
  fmt: {
    sortPackageJson: {
      sortScripts: true,
    },
  },
}\n`,
    )
    const packageJsonPath = path.join(directory, 'package.json')
    await writeFile(
      packageJsonPath,
      `{
  "name": "fixture",
  "scripts": {
    "zeta": "echo z",
    "alpha": "echo a",
    "beta": "echo b"
  }
}\n`,
    )

    expect((await runOxc('fmt', ['.'], directory)).exitCode).toBe(0)
    expect(await readFile(packageJsonPath, 'utf8')).toBe(`{
  "name": "fixture",
  "scripts": {
    "alpha": "echo a",
    "beta": "echo b",
    "zeta": "echo z"
  }
}\n`)
  })

  test.each([
    { configArgs: ['--config', 'custom.config.mjs'] },
    { configArgs: ['--config=custom.config.mjs'] },
    { configArgs: ['-c', 'custom.config.mjs'] },
    { configArgs: ['-c=custom.config.mjs'] },
    { configArgs: ['-ccustom.config.mjs'] },
  ])('uses $configArgs instead of the nearest unified config', async ({ configArgs }) => {
    const { directory } = await createUnifiedFixture()
    await writeFile(
      path.join(directory, 'custom.config.mjs'),
      'export default { fmt: { semi: true } }\n',
    )
    const sourcePath = path.join(directory, 'source.ts')
    await writeFile(sourcePath, 'const message = "hello"\n')

    expect((await runOxc('fmt', [...configArgs, 'source.ts'], directory)).exitCode).toBe(0)
    expect(await readFile(sourcePath, 'utf8')).toBe('const message = "hello";\n')
  })

  test('returns an error when the selected config section is missing', async () => {
    const { directory } = await createUnifiedFixture(`export default {
  fmt: { semi: false },
}\n`)

    expect((await runOxc('lint', ['source.ts'], directory)).exitCode).not.toBe(0)
  })

  test('runs type-aware lint with the bundled tsgolint runtime', async () => {
    const { directory } = await createUnifiedFixture(`export default {
  lint: { options: { typeAware: true } },
}
`)
    await writeFile(
      path.join(directory, 'tsconfig.json'),
      `{
  "compilerOptions": { "strict": true },
  "include": ["source.ts"]
}
`,
    )
    await writeFile(path.join(directory, 'source.ts'), 'const _value: string = "ok"\n')

    expect((await runOxc('lint', ['--type-aware', 'source.ts'], directory)).exitCode).toBe(0)
  })
})
