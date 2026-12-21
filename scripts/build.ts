import { build, type UserConfig } from 'tsdown'

const shared = {
  fixedExtension: false,
  format: 'esm',
  outDir: 'dist',
  platform: 'node',
  root: 'src',
  tsconfig: 'tsconfig.json',
} satisfies UserConfig

// Runtime modules stay unbundled; `types.ts` only holds types and would emit an empty module.
await build({
  ...shared,
  clean: true,
  dts: false,
  entry: ['src/*.ts', '!src/types.ts'],
  sourcemap: false,
  treeshake: false,
  unbundle: true,
})

// Only the package entry needs public type declarations.
await build({
  ...shared,
  clean: false,
  dts: { dtsOnly: true },
  entry: 'src/index.ts',
})
