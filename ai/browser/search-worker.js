// Web Worker entry: runs the search AI (ai/search-ai.js) in the player's browser, so the server only
// runs the battle itself. Bundled with the Pokémon Showdown simulator into
// public/vendor/ai/search-worker.js by scripts/build-ai-worker.mjs (npm run build:ai).
//
// Message in:  { token, snapshot, settings, simVersion }  (the server's state.ai); with the
//              "revealed only" trainer AI, `snapshots` (several guessed versions of the battle)
//              replaces `snapshot`.
// Message out: { token, choice, ms, error? }  choice is null when the search could not run, and the
//              server then uses its heuristic AI instead.

import './require-shim.js';
import { chooseSearchActionFromSnapshots, SEARCH_SETTINGS } from '../search-ai.js';

/* global __SIM_VERSION__ */
const SIM_VERSION = __SIM_VERSION__;

self.addEventListener('message', ({ data }) => {
  const { token, snapshot, snapshots, settings, simVersion } = data || {};
  const started = performance.now();
  try {
    // A snapshot from another simulator version may not load the same way: let the server decide.
    if (simVersion && simVersion !== SIM_VERSION) {
      throw new Error(`Simulator version mismatch (server ${simVersion}, browser ${SIM_VERSION})`);
    }
    const roots = Array.isArray(snapshots) && snapshots.length ? snapshots : [snapshot];
    const choice = chooseSearchActionFromSnapshots(roots, 'p2', { ...SEARCH_SETTINGS, ...settings, log: false });
    self.postMessage({ token, choice, ms: Math.round(performance.now() - started) });
  } catch (error) {
    self.postMessage({ token, choice: null, ms: Math.round(performance.now() - started), error: String(error?.message || error) });
  }
});
