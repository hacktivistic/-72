// Bundles src/ with esbuild and inlines it into a single self-contained HTML file (works offline / from file://).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const out = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none' });
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('index.html', 'utf8').replace('<script>/*__GAME__*/</script>', () => `<script>${js}</script>`);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
writeFileSync('dist/Poultry_Farm_Sunny_Valley.html', html);
console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB`);
