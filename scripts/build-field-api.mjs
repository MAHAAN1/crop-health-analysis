import { build } from 'esbuild';
// Bundle runtime modules into one Vercel entry so no TypeScript source imports
// are required by the deployed Node function. Rebuild from canonical TS on every build.
await build({
  entryPoints: ['server/field-analysis.ts'],
  outfile: 'api/field-analysis.mjs',
  platform: 'node',
  target: 'node22',
  format: 'esm',
  bundle: true,
  minify: false,
  legalComments: 'inline',
  banner: { js: '// Generated from server/field-analysis.ts by npm run build:field-api. Do not edit directly.' },
});
