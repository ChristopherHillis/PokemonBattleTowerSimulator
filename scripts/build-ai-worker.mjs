// Builds public/vendor/ai/search-worker.js: the search AI plus the Pokémon Showdown simulator and
// the Gen 3, 4 and 5 data it needs, as one Web Worker script for the browser (AI_MODE=client).
//
//   npm run build:ai
//
// Rebuild after updating pokemon-showdown: the server sends its simulator version with every
// search request, and a worker built from another version declines (the heuristic AI plays then).

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const showdownRoot = path.join(root, 'node_modules', 'pokemon-showdown');
const simVersion = JSON.parse(readFileSync(path.join(showdownRoot, 'package.json'), 'utf8')).version;
const outfile = path.join(root, 'public', 'vendor', 'ai', 'search-worker.js');

// Gen 3 inherits its data from gen4 … gen8 and then the base data (Gen 4 from gen5 …, Gen 5 from gen6 …). Learnsets are only needed to
// validate teams (done on the server), so they stay out of the bundle; so do text and Pokémon GO data.
const TEXT_TABLES = {
  pokedex: 'PokedexText', moves: 'MovesText', abilities: 'AbilitiesText', items: 'ItemsText', default: 'DefaultText',
};
// The formats server.js battles use (gen3customgame, gen4customgame, gen5customgame).
const FORMAT_NAMES = ['[Gen 3] Custom Game', '[Gen 4] Custom Game', '[Gen 5] Custom Game'];
const MOD_CHAIN = ['gen3', 'gen4', 'gen5', 'gen6', 'gen7', 'gen8'];
const SKIPPED = new Set(['learnsets', 'pokemongo', 'tags']);
const dataFiles = folder => readdirSync(path.join(showdownRoot, 'dist', folder))
  .filter(file => file.endsWith('.js') && !SKIPPED.has(file.slice(0, -3)))
  .map(file => file.slice(0, -3));

// Showdown resolves its data folder from __dirname: with __dirname = '/ps/sim' (see `define`) the
// data lives under '/ps/data' and the formats list at '/ps/config/formats'.
const modules = [
  ...dataFiles('data').map(name => [`/ps/data/${name}`, `pokemon-showdown/dist/data/${name}.js`]),
  ...MOD_CHAIN.flatMap(mod => dataFiles(`data/mods/${mod}`)
    .map(name => [`/ps/data/mods/${mod}/${name}`, `pokemon-showdown/dist/data/mods/${mod}/${name}.js`])),
  ['/ps/config/formats', 'pokemon-showdown/dist/config/formats.js'],
];

const shims = {
  // Text data only holds descriptions (no mechanics), so the worker gets empty text tables.
  'virtual:showdown-data': `module.exports = {\n${[
    ...modules.map(([key, file]) => `  ${JSON.stringify(key)}: require(${JSON.stringify(file)}),`),
    ...Object.entries(TEXT_TABLES).map(([name, exportName]) => `  "/ps/data/text/${name}": { ${exportName}: {} },`),
  ].join('\n')}\n};`,
  // Only the simulator classes the search uses (not the package index, which pulls in servers and tools).
  'pokemon-showdown': `export { Battle } from 'pokemon-showdown/dist/sim/battle.js';
    export { PRNG } from 'pokemon-showdown/dist/sim/prng.js';
    import { Battle } from 'pokemon-showdown/dist/sim/battle.js';
    import { PRNG } from 'pokemon-showdown/dist/sim/prng.js';
    export default { Battle, PRNG };`,
  fs: `module.exports = {
    readdirSync: () => ${JSON.stringify(MOD_CHAIN)},
    existsSync: () => false,
  };`,
  path: `const normalize = parts => {
      const out = [];
      for (const part of parts.join('/').split('/')) {
        if (!part || part === '.') continue;
        if (part === '..') out.pop(); else out.push(part);
      }
      return '/' + out.join('/');
    };
    module.exports = {
      sep: '/',
      resolve: (...parts) => normalize(parts),
      join: (...parts) => normalize(parts),
      dirname: file => normalize([file, '..']),
      basename: file => String(file).split('/').pop(),
    };`,
  'node:util': `function isDeepStrictEqual(a, b) {
      if (Object.is(a, b)) return true;
      if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
      if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
      const keys = Object.keys(a);
      if (keys.length !== Object.keys(b).length) return false;
      return keys.every(key => Object.prototype.hasOwnProperty.call(b, key) && isDeepStrictEqual(a[key], b[key]));
    }
    module.exports = { isDeepStrictEqual };`,
  'node:crypto': 'module.exports = globalThis.crypto;',
};

const shimPlugin = {
  name: 'showdown-browser-shims',
  setup(builder) {
    const filter = new RegExp(`^(${Object.keys(shims).map(name => name.replace(/[.*+?^${}()|[\]\\:/-]/g, '\\$&')).join('|')})$`);
    builder.onResolve({ filter }, args => {
      // The search module's own import of 'pokemon-showdown' gets the slim shim; Showdown's
      // internal imports of its own files resolve normally.
      if (args.path === 'pokemon-showdown' && args.importer.includes(`${path.sep}node_modules${path.sep}`)) return undefined;
      return { path: args.path, namespace: 'shim' };
    });
    builder.onLoad({ filter: /.*/, namespace: 'shim' }, args => ({
      contents: shims[args.path],
      resolveDir: root,
      loader: 'js',
    }));
    // With __dirname defined, the formats list is a fixed path. The battles only use
    // the Custom Game formats, so the list holds just those, taken unchanged from Showdown's own
    // list (other formats refer to mods that are not bundled). The optional custom formats file
    // reports itself missing, as it does on a server without one.
    builder.onResolve({ filter: /^\/ps\/sim\/\.\.\/config\// }, args => (args.path.endsWith('/formats')
      ? { path: 'formats', namespace: 'formats' }
      : { path: args.path, namespace: 'missing' }));
    builder.onLoad({ filter: /.*/, namespace: 'formats' }, () => ({
      contents: `const { Formats } = require('pokemon-showdown/dist/config/formats.js');
        module.exports = { Formats: Formats.filter(format => ${JSON.stringify(FORMAT_NAMES)}.includes(format.name)) };`,
      resolveDir: root,
      loader: 'js',
    }));
    builder.onLoad({ filter: /.*/, namespace: 'missing' }, () => ({
      contents: "const error = new Error('Cannot find module'); error.code = 'MODULE_NOT_FOUND'; throw error;",
      loader: 'js',
    }));
    // Random-battle team generators are loaded by name; the search never generates teams.
    builder.onResolve({ filter: /random-battles|random-teams/ }, args => ({ path: args.path, namespace: 'empty' }));
    builder.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: 'module.exports = {};', loader: 'js' }));
  },
};

const result = await build({
  entryPoints: [path.join(root, 'ai', 'browser', 'search-worker.js')],
  outfile,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  keepNames: true, // Showdown's battle save/restore (state.js) identifies objects by class name
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
  logOverride: { 'empty-glob': 'silent' }, // the stubbed random-battle team generators
  define: {
    __dirname: '"/ps/sim"',
    __SIM_VERSION__: JSON.stringify(simVersion),
  },
  banner: {
    js: `/* Battle Tower search AI worker. Generated by scripts/build-ai-worker.mjs from ai/ and pokemon-showdown ${simVersion} (MIT). Do not edit. */`,
  },
  plugins: [shimPlugin],
});

if (process.env.AI_BUILD_META) {
  const inputs = Object.entries(result.metafile.outputs[Object.keys(result.metafile.outputs)[0]].inputs)
    .sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput).slice(0, 15);
  for (const [file, info] of inputs) console.log((info.bytesInOutput / 1024).toFixed(0).padStart(6), 'KiB', file);
}
// A gzipped copy, served to browsers that accept it (the server does not compress on the fly).
const code = readFileSync(outfile);
const gzipped = gzipSync(code, { level: 9 });
writeFileSync(`${outfile}.gz`, gzipped);
const kib = bytes => `${(bytes / 1024).toFixed(0)} KiB`;
console.log(`Built ${path.relative(root, outfile)} (${kib(code.length)}, ${kib(gzipped.length)} gzipped; pokemon-showdown ${simVersion}).`);
