import { build, context } from 'esbuild';
import { cpSync, rmSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
process.chdir(root);

const watch = process.argv.includes('--watch');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const options = {
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: 'dist/index.js',
  target: 'node18',
  define: {
    __VERSION__: JSON.stringify(pkg.version),
  },
};

function copyContent() {
  cpSync('../../content', 'dist/content', { recursive: true });
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
copyContent();

if (watch) {
  const ctx = await context(options);
  await ctx.watch();
  console.log('watching for changes...');
} else {
  await build(options);
  console.log(`dist/index.js (v${pkg.version}) + content/ ready`);
}
