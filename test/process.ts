import { spawn } from 'node:child_process'

export interface ProcessResult {
  exitCode: number | null
  stderr: string
  stdout: string
}

export interface ProcessOptions {
  cwd?: string
  env?: NodeJS.ProcessEnv
}

/** Runs a command to completion and collects its output; Windows `.cmd` shims run through `cmd.exe`. */
export function runProcess(
  command: string,
  args: string[],
  { cwd, env }: ProcessOptions = {},
): Promise<ProcessResult> {
  const usesCommandShim = command.endsWith('.cmd')
  const executable = usesCommandShim ? (process.env.ComSpec ?? 'cmd.exe') : command
  const executableArgs = usesCommandShim ? ['/d', '/s', '/c', command, ...args] : args
  const child = spawn(executable, executableArgs, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''

  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    stdout += chunk
  })
  child.stderr.on('data', (chunk: string) => {
    stderr += chunk
  })

  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (exitCode) => resolve({ exitCode, stderr, stdout }))
  })
}
