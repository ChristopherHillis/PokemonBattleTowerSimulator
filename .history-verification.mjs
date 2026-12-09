import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGeneration } from './lib/generation.js';
import { levelFor } from './public/battle-data.js';

const app = await readFile(new URL('./public/app.js', import.meta.url), 'utf8');
const extract = (source, start, end) => {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex);
  assert.notEqual(startIndex, -1, `Missing source marker: ${start}`);
  assert.notEqual(endIndex, -1, `Missing source marker: ${end}`);
  return source.slice(startIndex, endIndex);
};

const storage = new Map();
const state = {
  facility: 'tower',
  team: Array.from({ length: 6 }, (_, index) => ({
    species: `Species${index + 1}`,
    item: `Item${index + 1}`,
    moves: [`Move${index + 1}`],
  })),
  save: null,
  battleFloor: 1,
  battle: { opponent: { name: 'Trainer' } },
};
const context = vm.createContext({
  state,
  Date,
  localStorage: {
    getItem(key) { return storage.get(key) ?? null; },
    setItem(key, value) { storage.set(key, String(value)); },
  },
  showToast() {},
  getSpecies(mon) { return { name: mon.species }; },
  isGeneratedTeamFacility: facility => ['randoms', 'metronome'].includes(facility),
  levelFor,
});
const saveHelpers = extract(app, 'const genPrefix =', '\n// Generation 3 unless');
const runHelpers = extract(app, 'function currentFloor()', '\n// ---- Hidden Power');
vm.runInContext(`const SAVE_VERSION = 2; const MAX_HISTORY = 50; ${saveHelpers}\n${runHelpers}`, context);

for (const facility of ['tower', 'little-cup', 'randoms']) {
  state.facility = facility;
  state.save = context.loadSave(facility, 3);
  assert.equal(state.save.runActive, false);
  assert.equal(storage.has(`tower-save-v2-${facility}`), false, 'loading a save does not write');

  const result = context.recordBattleResult('You', 'You');
  assert.equal(result.fought, 1);
  assert.equal(state.save.floor, 2, 'a win advances to the next floor');
  assert.equal(state.save.runActive, true, 'a win leaves a resumable run');
  assert.ok(state.save.team.every(mon => mon.happiness === 255));
}

assert.deepEqual(
  [...storage.keys()].sort(),
  ['tower-save-v2-little-cup', 'tower-save-v2-randoms', 'tower-save-v2-tower'],
  'each facility has an independent browser save',
);

// Generation 4 is a separate tower: its own keys, and nothing it does touches Generation 3's saves.
state.save = context.loadSave('tower', 4);
assert.equal(state.save.floor, 1, 'a new generation starts at Floor 1');
context.recordBattleResult('You', 'You');
assert.equal(context.loadSave('tower', 4).floor, 2, 'Generation 4 keeps its own checkpoint');
assert.ok(storage.has('tower-g4-save-v2-tower'), 'Generation 4 saves under its own key');
assert.equal(context.loadSave('tower', 3).floor, 2, "Generation 3's checkpoint is unchanged");
storage.delete('tower-g4-save-v2-tower');

state.facility = 'tower';
state.save = context.loadSave('tower', 3);
state.battleFloor = 2;
const beforeDraw = storage.get('tower-save-v2-tower');
assert.equal(context.recordBattleResult(null, 'You'), null, 'a draw has no decided winner');
assert.equal(storage.get('tower-save-v2-tower'), beforeDraw, 'a draw does not write a checkpoint');

const loss = context.recordBattleResult('Trainer', 'You');
assert.equal(loss.didWin, false);
assert.equal(state.save.floor, 1, 'a loss resets the run floor');
assert.equal(state.save.runActive, false, 'a loss is not resumable');
assert.equal(state.save.history[0].floor, 2, 'history records the floor that ended');
assert.equal(state.save.history[0].team.length, 6);

context.failRun(state.save);
assert.equal(state.save.runActive, false, 'explicitly closing a run clears its continuation status');

const legacyKey = 'tower-save-v2-little-cup';
storage.set(legacyKey, JSON.stringify({
  version: 2, floor: 4, team: state.team, battleInProgress: true,
}));
assert.equal(context.loadSave('little-cup', 3).runActive, true, 'older active checkpoints remain resumable');

const root = path.dirname(fileURLToPath(import.meta.url));
for (const gen of [3, 4]) {
  const normalized = createGeneration(gen, { root }).prepareBattleTeam([{ species: 'Pikachu', happiness: 0 }]);
  assert.equal(normalized[0].happiness, 255, `Generation ${gen} battles use maximum friendship`);
}

assert.doesNotMatch(
  extract(app, 'async function startBattle()', '\nasync function submitChoice'),
  /commitSave\(|state\.save\.team\s*=|state\.save\.runActive\s*=/,
  'starting a battle does not checkpoint progress',
);
assert.doesNotMatch(app, /function persistTeam\(/, 'team edits do not checkpoint progress');

console.log('PASS: independent generation and facility checkpoints, winner-only saves, resumable reloads, run closure, and max friendship.');
