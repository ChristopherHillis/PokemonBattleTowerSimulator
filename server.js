import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import Showdown from 'pokemon-showdown';
import {
  BATTLE_LEVELS, FIELD_EFFECTS, GENERATIONS, HAZARD_IDS, SCREEN_IDS, STAT_KEYS, VOLATILE_IDS,
  applyHiddenPowerToSet, facilityOrDefault, generationOrDefault, isGeneratedTeamFacility, levelFor, moveDisplayName,
} from './public/battle-data.js';
import { createGeneration } from './lib/generation.js';
import { chooseSearchAction, snapshotForClient, SEARCH_SETTINGS } from './ai/search-ai.js';
import { chooseHeuristicAction } from './ai/heuristic-ai.js';
import { buildRevealedWorlds } from './ai/revealed-info.js';

const { Battle, Dex } = Showdown;
const root = path.dirname(fileURLToPath(import.meta.url));

// ---- Opponent AI mode --------------------------------------------------------------------------
// client:    the search AI runs in the player's browser (public/vendor/ai/search-worker.js), so the
//            server spends almost no CPU on it; the heuristic AI plays whenever the browser's
//            answer is missing, stale or not legal. (Default.)
// search:    the search AI runs on the server (AI_ITERATIONS, AI_SEARCH_MS, AI_SEARCH_DEPTH).
// heuristic: the light heuristic AI only.
const envNumber = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};
// The browser worker only searches snapshots from the simulator version it was built from.
const SIM_VERSION = (() => {
  try {
    const file = createRequire(import.meta.url).resolve('pokemon-showdown/package.json');
    return JSON.parse(readFileSync(file, 'utf8')).version;
  } catch {
    return 'unknown';
  }
})();
const AI_WORKER_URL = (() => {
  try {
    const code = readFileSync(path.join(root, 'public', 'vendor', 'ai', 'search-worker.js'));
    return `/vendor/ai/search-worker.js?v=${createHash('sha1').update(code).digest('hex').slice(0, 12)}`;
  } catch {
    return null;
  }
})();
const AI_MODE = (() => {
  const requested = String(process.env.AI_MODE || 'client').toLowerCase();
  const mode = ['client', 'search', 'heuristic'].includes(requested) ? requested : 'client';
  if (mode === 'client' && !AI_WORKER_URL) {
    console.warn('AI_MODE=client needs public/vendor/ai/search-worker.js (npm run build:ai); using the heuristic AI.');
    return 'heuristic';
  }
  return mode;
})();
// The browser's search budget: browsers run JavaScript fast, and the search overlaps the turn's
// animations and the player's own thinking time.
const CLIENT_SEARCH_SETTINGS = {
  iterations: envNumber('AI_CLIENT_ITERATIONS', 400),
  timeMs: envNumber('AI_CLIENT_SEARCH_MS', 1500),
  maxDepth: SEARCH_SETTINGS.maxDepth,
};
const AI_CHOICE_PATTERN = /^(move [1-4]|switch [1-6]|default)$/;
// What the trainer knows about the player's team, chosen per battle in the page's Settings:
// full:     the whole submitted team, as the cartridge's Battle Tower trainers did. (Default.)
// revealed: only what the player has shown; the rest is guessed (ai/revealed-info.js). The search
//           searches AI_WORLDS guessed versions of the battle (default 4), each with its own share of
//           the budget, which is AI_REVEALED_BUDGET times the full-team one (default 2: simulations
//           and time limit), so each guess still gets a useful search.
const AI_KNOWLEDGE = ['full', 'revealed'];
const AI_WORLDS = Math.min(16, Math.round(envNumber('AI_WORLDS', 4)));
const AI_REVEALED_BUDGET = Math.min(8, envNumber('AI_REVEALED_BUDGET', 2));
const revealedBudget = settings => ({
  ...settings,
  iterations: Math.round(settings.iterations * AI_REVEALED_BUDGET),
  timeMs: Math.round(settings.timeMs * AI_REVEALED_BUDGET),
});
// One Battle Tower per generation (lib/generation.js): its own Pokédex, rules and team generation.
// Requests name theirs with `gen` (default: Generation 3); a battle keeps the one it started with.
const generations = new Map(GENERATIONS.map(gen => [gen, createGeneration(gen, { root })]));
const generationFor = value => generations.get(generationOrDefault(value));
const battles = new Map();
// Opponent names: a random trainer class (prefix) and a random given name (suffix), e.g. "Ranger Kira".
const TRAINER_CLASSES = [
  'Ace Trainer', 'Cooltrainer', 'Veteran', 'Ranger', 'Poké Maniac', 'Dragon Tamer', 'Expert',
  'Ruin Maniac', 'Hex Maniac', 'Gentleman', 'Lady', 'Collector', 'Battle Girl', 'Black Belt',
  'Psychic', 'Kindler', 'Camper', 'Picnicker', 'Hiker', 'Swimmer', 'Fisherman', 'Bird Keeper',
  'Bug Catcher', 'Beauty', 'Aroma Lady', 'Sailor', 'Guitarist', 'Ninja Boy', 'Parasol Lady',
  'Triathlete', 'Rich Boy', 'Socialite', 'Scientist', 'Pokéfan', 'Breeder', 'Juggler',
  'Tuber', 'Artist', 'Idol', 'Worker', 'Biker', 'Cyclist', 'Skier', 'Rocker', 'Clown',
  'Sage', 'Medium', 'Channeler', 'Pilot', 'Waiter', 'Waitress', 'Cowgirl', 'Jogger',
  'School Kid', 'Gambler', 'Tamer', 'Dancer', 'Kimono Girl', 'Elder', 'Veteran Tamer',
];
const TRAINER_GIVEN_NAMES = [
  'Maya', 'Reid', 'Lena', 'Cole', 'Grant', 'Iris', 'Nolan', 'Tess', 'Violet', 'Arthur', 'Jun',
  'Kira', 'Rowan', 'Dax', 'Ember', 'Finn', 'Aiden', 'Bree', 'Cyrus', 'Dana', 'Eli', 'Faye',
  'Gale', 'Hana', 'Ivan', 'Jade', 'Kai', 'Luna', 'Milo', 'Nina', 'Owen', 'Pia', 'Quinn',
  'Rhea', 'Seth', 'Tara', 'Uma', 'Vince', 'Wren', 'Xavi', 'Yuki', 'Zane', 'Ash', 'Bea',
  'Cal', 'Dora', 'Emil', 'Flint', 'Gwen', 'Hugo', 'Ines', 'Joel', 'Kenji', 'Lyra', 'Marco',
  'Noor', 'Opal', 'Pierce', 'Rin', 'Sora', 'Theo', 'Vera', 'Wade', 'Yara', 'Zoe', 'Akira',
  'Bianca', 'Dmitri', 'Elena', 'Felix', 'Greta', 'Hiro', 'Ingrid', 'Jasper', 'Kofi', 'Leila',
  'Mateo', 'Nadia', 'Oscar', 'Priya', 'Ravi', 'Sana', 'Tomas', 'Valen', 'Willa', 'Yusuf',
];
// The tier a generated player team comes from: the Opponent tier setting in Random Battles and the
// Classic Tower (where both teams are dealt out); in Metronome Tower only LC carries over (both teams
// are then Little Cup Pokémon). Anywhere else the player brings what they like.
const playerTierFor = (facility, opponentTier) => {
  if (facility === 'randoms' || facility === 'draft') return opponentTier;
  return facility === 'metronome' && opponentTier === 'lc' ? 'lc' : 'all';
};
const pickRandom = list => list[Math.floor(Math.random() * list.length)];
const randomTrainerName = () => `${pickRandom(TRAINER_CLASSES)} ${pickRandom(TRAINER_GIVEN_NAMES)}`;
const MAX_BODY_BYTES = 100_000;

// Large replies (a battle state carrying the browser AI's snapshots) are gzipped for browsers that
// accept it: the revealed-only trainer sends several snapshots per decision.
function sendJson(response, status, body) {
  const json = JSON.stringify(body);
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (json.length > 8192 && /\bgzip\b/.test(String(response.req?.headers['accept-encoding'] || ''))) {
    response.writeHead(status, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
    response.end(gzipSync(json));
    return;
  }
  response.writeHead(status, headers);
  response.end(json);
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
      const error = new Error('Request body is too large.');
      error.status = 413;
      throw error;
    }
  }
  try {
    return JSON.parse(body);
  } catch {
    const error = new Error('Request body must be valid JSON.');
    error.status = 400;
    throw error;
  }
}

// Showdown keeps shininess on the Pokémon's set (and in its details string, "Gengar, L50, shiny"),
// not on a `shiny` field of the Pokémon itself. Reading `pokemon.shiny` always gave false.
function isShinyPokemon(pokemon) {
  return Boolean(pokemon?.set?.shiny) || /(?:^|, )shiny(?:,|$)/.test(String(pokemon?.details || ''));
}

// The type, power and category this Pokémon's Hidden Power has, by the rules of its battle's generation.
function hiddenPowerMoveInfo(pokemon) {
  return generationFor(pokemon?.battle?.gen).hiddenPowerMoveInfo(pokemon);
}

// The value the page shows for each volatile in VOLATILE_EFFECTS (battle-data.js): false when it
// is not active, otherwise true or the detail its label needs (Perish count, Stockpile layers...).
function volatileValue(pokemon, id) {
  if (id === 'transform') return Boolean(pokemon.transformed);
  if (id === 'mimic') return !pokemon.transformed && pokemon.moveSlots.some(slot => slot.virtual);
  // Gen 4 keeps Slow Start's countdown in the ability's own state, not in a volatile (Gen 5+): report it
  // (turns left, this one included) while it runs, so the page keeps the chip until it ends.
  if (id === 'slowstart' && !pokemon.volatiles.slowstart) {
    const counter = Number(pokemon.abilityState?.counter) || 0;
    return pokemon.isActive && counter > 0 && pokemon.hasAbility('slowstart') ? counter : false;
  }
  const state = pokemon.volatiles[id];
  if (!state) return false;
  if (id === 'perishsong') return Number.isFinite(state.duration) ? state.duration : 3;
  if (id === 'stockpile') return Number(state.layers) || 1;
  if (id === 'partiallytrapped') return state.sourceEffect?.name || true;
  if (id === 'disable') return state.move ? pokemon.battle.dex.moves.get(state.move).name : true;
  return true;
}

// A stat as the battle uses it (boosts, items, abilities). Some abilities' stat handlers only work
// during a move (Gen 4 Slow Start reads the move being used), so outside one they can throw. Showdown's
// runEvent has no try/finally: a throw leaves its event state (and depth counter) wrong, and after a few
// the battle refuses every event ("Stack overflow"). So the state is saved and put back, and the stat is
// shown with its boosts but without those modifiers.
function currentStat(pokemon, stat) {
  const battle = pokemon.battle;
  const saved = { event: battle.event, eventDepth: battle.eventDepth, effect: battle.effect, effectState: battle.effectState };
  try {
    return pokemon.getStat(stat);
  } catch {
    Object.assign(battle, saved);
    return pokemon.getStat(stat, false, true);
  }
}

// Gen 5 Illusion: while Zoroark is disguised, the log names it as the Pokémon it copies. On the
// opponent's side `looksLike` is that Pokémon (see opponentAppearances): the summary shows its name,
// species, types and sprite with Zoroark's own HP, status, boosts and effects, as Showdown's client
// does. `moveSources` adds the moves other Pokémon used under the same appearance (Showdown lists every
// move seen under one name together, which is how a fifth move gives Zoroark away).
function pokemonSummary(pokemon, { revealMoves = false, slot = 0, hidden = false, looksLike = pokemon, moveSources = [] } = {}) {
  if (hidden) return { slot, revealed: false };
  const summary = {
    slot,
    revealed: true,
    name: looksLike.name,
    species: looksLike.species.name,
    level: looksLike.level,
    num: looksLike.species.num,
    types: looksLike === pokemon ? pokemon.getTypes() : looksLike.species.types,
    hp: pokemon.hp,
    maxhp: pokemon.maxhp,
    status: pokemon.status,
    fainted: pokemon.fainted,
    shiny: isShinyPokemon(looksLike),
    active: pokemon.isActive,
    boosts: { ...pokemon.boosts },
    // Every effect in VOLATILE_EFFECTS (battle-data.js), so the page can draw whichever it supports.
    volatiles: Object.fromEntries(VOLATILE_IDS.map(id => [id, volatileValue(pokemon, id)])),
  };
  // The player's own disguised Zoroark: the Pokémon it appears as on the field (the log uses that name
  // and species), so the page can draw it the way Showdown does. Never sent for the opponent.
  if (revealMoves === true && pokemon.illusion) {
    summary.illusion = {
      name: pokemon.illusion.name,
      species: pokemon.illusion.species.name,
      num: pokemon.illusion.species.num,
      types: pokemon.illusion.species.types,
      shiny: isShinyPokemon(pokemon.illusion),
    };
  }
  // Cloud Nine / Air Lock: the page cancels the weather's look the moment this Pokémon switches in.
  // (Gens 3-4 do not announce these abilities in the log.)
  const weatherSuppressor = weatherSuppressingAbility(pokemon);
  if (weatherSuppressor) summary.suppressesWeather = weatherSuppressor;
  if (revealMoves === true) {
    const nature = pokemon.set.nature || 'Serious';
    Object.assign(summary, {
      ivs: { ...pokemon.set.ivs },
      evs: { ...pokemon.set.evs },
      item: pokemon.item ? pokemon.getItem().name : '', // its display name ('Leftovers'), '' once used up or lost
      ability: pokemon.ability,
      nature,
      stats: Object.fromEntries(STAT_KEYS.map(stat => [
        stat,
        stat === 'hp' ? pokemon.maxhp : currentStat(pokemon, stat),
      ])),
    });
  }
  if (revealMoves) {
    const seen = new Set();
    summary.moves = [pokemon, ...moveSources].flatMap(source => source.moveSlots)
      .filter(move => revealMoves === 'used' ? move.used : true)
      .filter(move => !seen.has(move.id) && seen.add(move.id))
      .map(move => {
        // The opponent's Hidden Power shows as plain "Hidden Power", as in Showdown: its type (from
        // the IVs) is not sent to the page, so neither its name nor its animation gives it away.
        const hiddenPower = move.id === 'hiddenpower' && revealMoves === true ? hiddenPowerMoveInfo(pokemon) : null;
        return {
          id: move.id,
          name: moveDisplayName({ id: move.id, name: move.move, type: hiddenPower?.type }),
          pp: move.pp,
          maxpp: move.maxpp,
          ...hiddenPower,
        };
      });
  }
  return summary;
}

function getSideHazards(side) {
  return HAZARD_IDS
    .filter(id => side.sideConditions[id])
    .map(id => ({
      id,
      name: FIELD_EFFECTS[id].name,
      layers: Math.max(1, Number(side.sideConditions[id].layers) || 1),
    }));
}

function getSideScreens(side) {
  return SCREEN_IDS
    .filter(id => side.sideConditions[id])
    .map(id => ({
      id,
      name: FIELD_EFFECTS[id].name,
      turns: Number.isFinite(side.sideConditions[id].duration)
        ? side.sideConditions[id].duration
        : null,
    }));
}

// The ability name if this Pokémon's ability cancels weather's effects (Cloud Nine, Air Lock), else ''.
function weatherSuppressingAbility(pokemon) {
  if (!pokemon || pokemon.fainted || pokemon.ignoringAbility()) return '';
  const ability = pokemon.getAbility();
  return ability.suppressWeather ? ability.name : '';
}

// For each side, the ability of its active Pokémon that is cancelling the weather, if any. While
// either is set the weather stays on the field (and keeps counting down) but has no effect.
function getWeatherSuppressors(battle) {
  return Object.fromEntries([['player', battle.p1], ['opponent', battle.p2]].map(([key, side]) => [
    key,
    side.active.map(weatherSuppressingAbility).find(Boolean) || null,
  ]));
}

function getFieldState(battle) {
  const weatherState = battle.field.weatherState;
  const trickRoom = battle.field.pseudoWeather.trickroom;
  const gravity = battle.field.pseudoWeather.gravity;
  // Gen 5 rooms: Magic Room (held items do nothing) and Wonder Room (Defense and Sp. Def swap).
  const magicRoom = battle.field.pseudoWeather.magicroom;
  const wonderRoom = battle.field.pseudoWeather.wonderroom;
  return {
    weather: battle.field.weather || '',
    weatherTurns: weatherState?.duration ?? null,
    weatherSuppressors: getWeatherSuppressors(battle),
    trickRoom: Boolean(trickRoom),
    trickRoomTurns: trickRoom?.duration ?? null,
    gravity: Boolean(gravity),
    gravityTurns: gravity?.duration ?? null,
    magicRoom: Boolean(magicRoom),
    magicRoomTurns: magicRoom?.duration ?? null,
    wonderRoom: Boolean(wonderRoom),
    wonderRoomTurns: wonderRoom?.duration ?? null,
    hazards: {
      player: getSideHazards(battle.p1),
      opponent: getSideHazards(battle.p2),
    },
    screens: {
      player: getSideScreens(battle.p1),
      opponent: getSideScreens(battle.p2),
    },
  };
}

// Showdown reorders side.pokemon on every switch (the active Pokémon moves to the front), so a
// position changes meaning from turn to turn. The page always talks in team slots that never change
// (the order the team was sent in), and the server converts a slot to the current position itself.
function stampTeamSlots(battle) {
  for (const side of [battle.p1, battle.p2]) side.pokemon.forEach((pokemon, index) => { pokemon.towerSlot = index; });
}
const teamSlot = pokemon => (Number.isInteger(pokemon.towerSlot) ? pokemon.towerSlot : pokemon.position);

// A player's "switch N" (N = team slot + 1) as Showdown's "switch <current position>", or null.
function switchChoiceForShowdown(side, choice) {
  const match = /^switch ([1-6])$/.exec(choice);
  if (!match) return choice;
  const position = side.pokemon.findIndex(pokemon => teamSlot(pokemon) === Number(match[1]) - 1);
  return position < 0 ? null : `switch ${position + 1}`;
}

function availableActions(side) {
  const request = side.activeRequest;
  if (!request || request.wait) return { kind: 'waiting' };
  if (request.forceSwitch?.some(Boolean)) {
    return {
      kind: 'switch',
      options: request.side.pokemon
        .map((pokemon, index) => ({ pokemon, index }))
        .filter(({ pokemon, index }) => !pokemon.active && !pokemon.condition.includes('fnt'))
        .map(({ pokemon, index }) => ({ index: teamSlot(side.pokemon[index]) + 1, name: pokemon.ident.split(': ').pop(), num: side.pokemon[index].species.num })),
    };
  }
  // Shadow Tag, Arena Trap, Magnet Pull, Mean Look, binding moves...: Showdown's request says so,
  // and then no switch is legal (the page must not offer one).
  const trapped = Boolean(request.active?.[0]?.trapped);
  return {
    kind: 'move',
    trapped,
    moves: request.active?.[0]?.moves?.map((move, index) => ({
      index: index + 1,
      name: move.move,
      id: move.id,
      disabled: Boolean(move.disabled),
      pp: move.pp,
      ...(move.id === 'hiddenpower' ? hiddenPowerMoveInfo(side.pokemon.find(pokemon => pokemon.isActive)) : {}),
    })) || [],
    switches: trapped ? [] : side.pokemon
      .map((pokemon, index) => ({ pokemon, index }))
      .filter(({ pokemon }) => !pokemon.isActive && !pokemon.fainted)
      .map(({ pokemon }) => ({ index: teamSlot(pokemon) + 1, name: pokemon.name, num: pokemon.species.num, hp: pokemon.hp, maxhp: pokemon.maxhp })),
  };
}

// ---- Opponent appearances (Gen 5 Illusion) ------------------------------------------------------
// The page sees the opponent the way Showdown's client does: by the names and species in the log.
// A disguised Zoroark is shown as the Pokémon it copies (also once it switches out still disguised:
// Showdown keeps the disguise while it is benched). One that faints without its Illusion breaking
// (poison, weather...) stays shown as that Pokémon, fainted, until the real one appears; then the page
// learns it was Zoroark, as Showdown's client works out. When two Pokémon look the same (the disguise
// and the real one), the page gets one entry, the one seen on the field last, as Showdown merges them.
const p2Ident = /^p2[a-z]?:\s*/i;
const identity = (name, speciesId) => `${Dex.toID(name)}|${speciesId}`;
const hasIllusion = pokemon => pokemon.getAbility().id === 'illusion' || pokemon.baseAbility === 'illusion';

function trackOpponentAppearances(entry) {
  const { battle } = entry;
  const track = entry.appearances ||= { scanned: 0, seq: 0, lastSeen: new Map(), faintedAs: new Map(), disguiseOf: new Map() };
  // After |split| Showdown writes a private copy of the next line, then the public one: keep the public one.
  const lines = battle.log.slice(track.scanned)
    .filter((line, index, all) => !all[index - 1]?.startsWith('|split|'))
    .filter(line => !line.startsWith('|split|'))
    .map(line => line.split('|'));
  track.scanned = battle.log.length;
  const byName = name => battle.p2.pokemon.find(pokemon => Dex.toID(pokemon.name) === Dex.toID(name));
  const isP2Switch = parts => ['switch', 'drag'].includes(parts[1]) && p2Ident.test(parts[2] || '');
  const lastSwitch = lines.findLastIndex(isP2Switch);
  lines.forEach((parts, index) => {
    const command = parts[1];
    const ident = parts[2] || '';
    if (!p2Ident.test(ident)) return;
    const name = ident.replace(p2Ident, '');
    let pokemon = null;
    if (command === 'faint') {
      // A disguised Zoroark fainting without its Illusion breaking faints under the copied name.
      const copied = byName(name);
      for (const [zoroark, lookalike] of track.disguiseOf) {
        if (lookalike === copied && zoroark.fainted && !copied.fainted) track.faintedAs.set(zoroark, copied);
      }
      return;
    }
    if (command === 'replace') {
      pokemon = byName(name); // Illusion broke: this is Zoroark itself
      track.faintedAs.delete(pokemon);
      // The Pokémon it copied stays in the party list (it is known to be there), as in Showdown.
      const copied = track.disguiseOf.get(pokemon);
      if (copied) entry.revealedOpponentPokemon.add(copied);
      track.disguiseOf.delete(pokemon);
    } else if (command === 'switch' || command === 'drag') {
      const speciesId = Dex.toID((parts[3] || '').split(',')[0]);
      const key = identity(name, speciesId);
      const real = battle.p2.pokemon.find(candidate => identity(candidate.name, candidate.species.id) === key);
      const until = lines.slice(index + 1).findIndex(isP2Switch);
      const following = lines.slice(index + 1, until < 0 ? undefined : index + 1 + until);
      const brokeAs = following.find(next => next[1] === 'replace');
      const faintedHere = following.some(next => next[1] === 'faint' && Dex.toID((next[2] || '').replace(p2Ident, '')) === Dex.toID(name));
      const faintedZoroark = battle.p2.pokemon.find(candidate => candidate.fainted && hasIllusion(candidate) && candidate !== real);
      const active = battle.p2.active.find(candidate => candidate && !candidate.fainted);
      const activeLooks = active && (active.illusion || active);
      if (brokeAs) {
        pokemon = byName(brokeAs[2].replace(p2Ident, ''));
      } else if (faintedHere && real && !real.fainted && faintedZoroark) {
        pokemon = faintedZoroark; // fainted without its Illusion breaking
        track.faintedAs.set(pokemon, real);
      } else if (index === lastSwitch && activeLooks && identity(activeLooks.name, activeLooks.species.id) === key) {
        pokemon = active;
      } else {
        pokemon = battle.p2.pokemon.find(candidate => candidate.illusion &&
          identity(candidate.illusion.name, candidate.illusion.species.id) === key) || real;
      }
      if (pokemon && real && pokemon !== real) track.disguiseOf.set(pokemon, real);
      // The real Pokémon appearing shows that a fainted look-alike was Zoroark.
      if (pokemon && pokemon === real && !pokemon.illusion) {
        for (const [zoroark, lookalike] of track.faintedAs) if (lookalike === real) track.faintedAs.delete(zoroark);
      }
    }
    if (!pokemon) {
      if (command === 'switch' || command === 'drag') throw new Error(`Could not resolve opponent switch event: ${parts.join('|')}`);
      return;
    }
    entry.revealedOpponentPokemon.add(pokemon);
    track.lastSeen.set(pokemon, ++track.seq);
  });
  for (const pokemon of battle.p2.pokemon) if (pokemon.isActive) track.lastSeen.set(pokemon, ++track.seq);
}

// For each opponent Pokémon: who it looks like, whether the page sees it, and the other Pokémon whose
// moves were seen under the same appearance.
function opponentAppearances(entry) {
  const track = entry.appearances;
  const looksLike = pokemon => pokemon.illusion || track.faintedAs.get(pokemon) || pokemon;
  const groups = new Map();
  for (const pokemon of entry.battle.p2.pokemon) {
    if (!entry.revealedOpponentPokemon.has(pokemon)) continue;
    const look = looksLike(pokemon);
    const key = identity(look.name, look.species.id);
    groups.set(key, [...(groups.get(key) || []), pokemon]);
  }
  const result = new Map();
  for (const members of groups.values()) {
    const shown = members.reduce((best, pokemon) =>
      (track.lastSeen.get(pokemon) || 0) > (track.lastSeen.get(best) || 0) ? pokemon : best);
    for (const pokemon of members) {
      result.set(pokemon, pokemon === shown
        ? { looksLike: looksLike(pokemon), moveSources: members.filter(other => other !== pokemon) }
        : null);
    }
  }
  return result;
}

function battleState(entry) {
  const { battle } = entry;
  trackOpponentAppearances(entry);
  for (const pokemon of battle.p2.pokemon) {
    if (pokemon.isActive || pokemon.fainted || pokemon.hp < pokemon.maxhp || pokemon.status) {
      entry.revealedOpponentPokemon.add(pokemon);
    }
  }
  return {
    id: entry.id,
    gen: battle.gen,
    turn: battle.turn,
    field: getFieldState(battle),
    ended: battle.ended,
    winner: battle.winner || null,
    nextPlayerTeam: entry.nextPlayerTeam || null,
    // Classic Tower, after a win: the beaten trainer's sets, one of which may replace one of the player's.
    draftOffer: entry.draft && entry.nextPlayerTeam ? entry.draft.opponentSets : null,
    log: battle.log.slice(entry.lastLogPosition),
    ai: clientAiRequest(entry),
    player: {
      name: battle.p1.name,
      team: battle.p1.pokemon.map(pokemon => pokemonSummary(pokemon, {
        revealMoves: true,
        slot: teamSlot(pokemon),
      })),
      actions: availableActions(battle.p1),
    },
    opponent: {
      name: battle.p2.name,
      team: (appearances => battle.p2.pokemon.map(pokemon => pokemonSummary(pokemon, {
        revealMoves: 'used',
        slot: teamSlot(pokemon),
        hidden: !appearances.get(pokemon),
        ...appearances.get(pokemon),
      })))(opponentAppearances(entry)),
    },
  };
}

// ---- Opponent AI -------------------------------------------------------------------------------
// See AI_MODE above. In client mode every decision the trainer has to make is first offered to the
// browser (battleState's `ai`: a token and a snapshot of the battle); the browser runs the search
// and returns { token, choice } with the player's next request.

// The browser's search request for the trainer's pending decision, or null.
function clientAiRequest(entry) {
  const battle = entry.battle;
  const request = battle.p2.activeRequest;
  if (AI_MODE !== 'client' || battle.ended || !request || request.wait || battle.p2.isChoiceDone()) return null;
  if (entry.aiPending?.request !== request) entry.aiPending = { request, token: randomUUID() };
  let roots;
  try {
    roots = entry.aiKnowledge === 'revealed'
      ? { snapshots: revealedWorlds(entry).map(snapshotForClient) }
      : { snapshot: snapshotForClient(battle) };
  } catch (error) {
    // No search in the browser this time: the server's heuristic AI plays the decision.
    console.error('[ai] could not prepare the browser search:', error);
    roots = { snapshots: [] };
  }
  return {
    token: entry.aiPending.token,
    worker: AI_WORKER_URL,
    simVersion: SIM_VERSION,
    settings: entry.aiKnowledge === 'revealed' ? revealedBudget(CLIENT_SEARCH_SETTINGS) : CLIENT_SEARCH_SETTINGS,
    ...roots,
  };
}

// The guessed versions of the battle a "revealed only" trainer plays on (ai/revealed-info.js).
function revealedWorlds(entry, options = {}) {
  const generation = generationFor(entry.battle.gen);
  return buildRevealedWorlds(entry, generation, snapshotForClient(entry.battle), { count: AI_WORLDS, ...options });
}

// The battle the heuristic AI reads: the live one, or for a "revealed only" trainer a guessed one
// that holds only the moves the player has used.
function heuristicBattle(entry) {
  if (entry.aiKnowledge !== 'revealed') return entry.battle;
  try {
    return revealedWorlds(entry, { count: 1, guessMoves: false })[0];
  } catch (error) {
    console.error('[ai] could not build the revealed-only battle; the heuristic AI reads the live one:', error);
    return entry.battle;
  }
}

// The browser's answer, if it is for the decision the trainer faces now.
function browserChoice(entry, answer) {
  const pending = entry.aiPending;
  if (!pending || !answer || pending.request !== entry.battle.p2.activeRequest) return null;
  if (answer.token !== pending.token || typeof answer.choice !== 'string') return null;
  return AI_CHOICE_PATTERN.test(answer.choice) ? answer.choice : null;
}

function chooseOpponentAction(entry, answer) {
  const battle = entry.battle;
  let choice = null;
  let source = AI_MODE;
  if (AI_MODE === 'search') {
    try {
      choice = entry.aiKnowledge === 'revealed'
        ? chooseSearchAction(revealedWorlds(entry), 'p2', revealedBudget(SEARCH_SETTINGS))
        : chooseSearchAction(battle, 'p2');
    } catch (error) {
      console.error('[ai] search failed:', error);
    }
  }
  else if (AI_MODE === 'client') choice = browserChoice(entry, answer);
  if (choice && !battle.choose('p2', choice)) {
    battle.p2.clearChoice();
    choice = null;
  }
  if (choice) {
    entry.heuristicMemory.switchCooldown = choice.startsWith('switch');
  } else {
    // The heuristic AI: AI_MODE=heuristic, or the browser's answer was missing, stale or not legal.
    source = 'heuristic';
    choice = chooseHeuristicAction(heuristicBattle(entry), entry.heuristicMemory) || 'default';
    if (!battle.choose('p2', choice)) {
      battle.p2.clearChoice();
      choice = 'default';
      if (!battle.choose('p2', choice)) throw new Error('Opponent could not make a legal choice.');
    }
  }
  entry.aiPending = null;
  if (SEARCH_SETTINGS.log) console.log(`[ai] ${entry.id.slice(0, 8)} turn ${battle.turn}: ${choice} (${source}, ${entry.aiKnowledge})`);
}

function settleOpponentChoices(entry, answer = null) {
  const battle = entry.battle;
  let choicesMade = 0;
  while (!battle.ended && choicesMade < 12) {
    const request = battle.p2.activeRequest;
    if (!request || request.wait || battle.p2.isChoiceDone()) return;
    if (choicesMade > 0 && battle.p1.activeRequest && !battle.p1.activeRequest.wait) return;
    // Both sides replacing a fainted Pokémon: the player picks first (the AI never reads that pick).
    if (request.forceSwitch?.some(Boolean) && !battle.p1.isChoiceDone() &&
      battle.p1.activeRequest?.forceSwitch?.some(Boolean)) {
      return;
    }
    // Client mode: a decision the browser has not been shown yet goes to the browser first.
    if (AI_MODE === 'client' && entry.aiPending?.request !== request) return;
    chooseOpponentAction(entry, answer);
    choicesMade += 1;
  }
  if (AI_MODE !== 'client' && !battle.ended && battle.p1.activeRequest?.wait &&
    battle.p2.activeRequest && !battle.p2.activeRequest.wait) {
    throw new Error('Opponent could not resolve its pending battle choices.');
  }
}

async function handleApi(request, response, url) {
  // The generation a request is for: `?gen=4`, or `gen` in a POST body. Generation 3 by default.
  const generation = generationFor(url.searchParams.get('gen'));

  if (request.method === 'POST' && url.pathname === '/api/team-import') {
    const payload = await readJson(request);
    const { speciesById, validateTeam } = payload?.gen === undefined ? generation : generationFor(payload.gen);
    if (typeof payload?.text !== 'string' || payload.text.length > 20_000) {
      sendJson(response, 400, { error: 'Paste a team text of at most 20,000 characters.' });
      return;
    }
    const facility = facilityOrDefault(payload.facility);
    let team;
    try {
      team = Showdown.Teams.import(payload.text);
    } catch (error) {
      sendJson(response, 400, { error: `Could not parse team text: ${error.message}` });
      return;
    }
    if (!Array.isArray(team)) {
      sendJson(response, 400, { error: 'Could not parse team text. Use Pokémon Showdown import/export format.' });
      return;
    }
    for (const set of team) {
      set.level = levelFor(facility);
      set.nature ||= 'Serious';
      set.name ||= '';
      set.item ||= '';
      const species = speciesById.get(Dex.toID(set.species));
      if (species) set.ability ||= species.abilities[0];
      if (!Array.isArray(set.moves) || !applyHiddenPowerToSet(set)) {
        sendJson(response, 400, { error: `${set.species} has an invalid Hidden Power type.` });
        return;
      }
    }
    const problem = validateTeam(team, facility);
    if (problem) {
      sendJson(response, 400, { error: problem });
      return;
    }
    sendJson(response, 200, { team });
    return;
  }

  if (request.method === 'POST' && url.pathname === '/api/team-export') {
    const payload = await readJson(request);
    if (!Array.isArray(payload?.team) || payload.team.length > 6 ||
      payload.team.some(set => !set || typeof set.species !== 'string' || !Array.isArray(set.moves))) {
      sendJson(response, 400, { error: 'Choose a valid team to export.' });
      return;
    }
    sendJson(response, 200, { text: Showdown.Teams.export(payload.team) });
    return;
  }

  if (request.method === 'GET' && url.pathname === '/api/dex') {
    sendJson(response, 200, generation.dexPayload);
    return;
  }

  if (request.method === 'GET' && url.pathname === '/api/learnset') {
    const speciesId = Dex.toID(url.searchParams.get('species') || '');
    const requestedLevel = Number(url.searchParams.get('level'));
    const level = BATTLE_LEVELS.includes(requestedLevel) ? requestedLevel : levelFor('tower');
    const learnableMoves = generation.getLearnsetMoves(speciesId, level);
    if (!learnableMoves) {
      sendJson(response, 404, { error: `Choose a ${generation.genName} Pokémon first.` });
      return;
    }
    sendJson(response, 200, { moves: learnableMoves });
    return;
  }

  if (request.method === 'GET' && url.pathname === '/api/species-filter') {
    const moveId = Dex.toID(url.searchParams.get('move') || '');
    const requestedLevel = Number(url.searchParams.get('level'));
    const level = BATTLE_LEVELS.includes(requestedLevel) ? requestedLevel : levelFor('tower');
    if (!moveId) {
      sendJson(response, 200, { speciesIds: [...generation.speciesById.keys()] });
      return;
    }
    if (!generation.moveById.has(moveId)) {
      sendJson(response, 400, { error: `Choose a ${generation.genName} move.` });
      return;
    }
    sendJson(response, 200, { speciesIds: generation.speciesIdsForMove(moveId, level) });
    return;
  }

  if (request.method === 'POST' && url.pathname === '/api/battles') {
    const payload = await readJson(request);
    const { createOpponentTeam, formatId, generatedTeamLevel, opponentTierOrAll, prepareBattleTeam, validateTeam } = payload?.gen === undefined
      ? generation
      : generationFor(payload.gen);
    const facility = facilityOrDefault(payload?.facility);
    const generatedTeamFacility = isGeneratedTeamFacility(facility);
    // Settings > Opponent tier: the tier the trainer's Pokémon come from. It also picks the player's
    // Pokémon in Random Battles, where both teams are generated; elsewhere the player brings anything.
    const opponentTier = opponentTierOrAll(payload?.opponentTier);
    const playerTier = playerTierFor(facility, opponentTier);
    // Generated-team facilities play at the level of the tier the teams are dealt from: the LC tier is
    // always level 5, for both sides. A team carried over from the last floor is kept only if it is at
    // that level; after a change to or from LC mid-run, a fresh team is dealt instead.
    const playerLevel = generatedTeamFacility ? generatedTeamLevel(facility, playerTier) : levelFor(facility);
    const carriedTeam = Array.isArray(payload?.team) && payload.team.length > 0 ? payload.team : null;
    const playerTeam = generatedTeamFacility && !carriedTeam?.every(set => set?.level === playerLevel)
      ? createOpponentTeam(facility, playerTier)
      : payload?.team;
    const problem = validateTeam(playerTeam, facility, { level: playerLevel });
    if (problem) {
      sendJson(response, 400, { error: problem });
      return;
    }

    const id = randomUUID();
    const opponentSets = createOpponentTeam(facility, opponentTier);
    const opponentTeam = prepareBattleTeam(opponentSets);
    const trainerName = randomTrainerName();
    const battle = new Battle({
      formatid: formatId,
      p1: { name: 'You', team: prepareBattleTeam(playerTeam) },
      p2: { name: trainerName, team: opponentTeam },
    });
    stampTeamSlots(battle);
    const entry = {
      id,
      battle,
      facility,
      opponentTier,
      playerTier,
      playerLevel,
      // Classic Tower: the sets as dealt (before battle formes), so a win can offer them for a swap.
      ...(facility === 'draft' ? { draft: { playerSets: structuredClone(playerTeam), opponentSets: structuredClone(opponentSets) } } : {}),
      aiKnowledge: AI_KNOWLEDGE.includes(payload?.aiKnowledge) ? payload.aiKnowledge : 'full',
      lastLogPosition: 0,
      revealedOpponentPokemon: new Set(),
      heuristicMemory: {},
      aiPending: null, // { request, token }: the trainer's decision offered to the browser
    };
    battles.set(id, entry);
    sendJson(response, 201, battleState(entry));
    entry.lastLogPosition = battle.log.length;
    return;
  }

  const match = url.pathname.match(/^\/api\/battles\/([a-f0-9-]+)$/);
  if (request.method === 'POST' && match) {
    const entry = battles.get(match[1]);
    if (!entry) {
      sendJson(response, 404, { error: 'This battle has expired. Start a new battle.' });
      return;
    }
    const payload = await readJson(request);
    if (entry.battle.ended) {
      sendJson(response, 409, { error: 'This battle is already over.' });
      return;
    }
    // { choice } is the player's action; { ai: { token, choice } } is the browser's answer for the
    // trainer (AI_MODE=client). A request may carry either or both: when only the trainer has a
    // decision to make, the browser sends its answer alone.
    const choice = payload?.choice ?? null;
    const answer = payload?.ai && typeof payload.ai === 'object' ? payload.ai : null;
    const playerRequest = entry.battle.p1.activeRequest;
    const playerCanChoose = Boolean(playerRequest && !playerRequest.wait && !entry.battle.p1.isChoiceDone());
    if (choice !== null || playerCanChoose) {
      if (typeof choice !== 'string' || choice.length > 40 || !/^(move [1-4]|switch [1-6])$/.test(choice)) {
        sendJson(response, 400, { error: 'Choose one of the available moves or Pokémon.' });
        return;
      }
      // The player's choice for this turn is already in and the battle is waiting on the trainer
      // (e.g. the page lost track after an error, or sent the same click twice): ignore the extra
      // choice and carry on, so the page catches up instead of being refused on every click.
      if (playerCanChoose) {
        const showdownChoice = switchChoiceForShowdown(entry.battle.p1, choice);
        if (!showdownChoice) {
          sendJson(response, 400, { error: 'That Pokémon is not on your team.' });
          return;
        }
        const accepted = entry.battle.choose('p1', showdownChoice);
        if (!accepted) {
          const reason = entry.battle.p1.choice.error || 'That action is not available.';
          entry.battle.p1.clearChoice();
          // Refusing can teach the player something (a trap that was hidden until now): send the
          // actions as they stand, so the page stops offering what was just refused.
          sendJson(response, 400, { error: reason, actions: availableActions(entry.battle.p1) });
          return;
        }
      }
    }
    settleOpponentChoices(entry, answer);
    if (isGeneratedTeamFacility(entry.facility) && entry.battle.ended &&
      entry.battle.winner === entry.battle.p1.name && !entry.nextPlayerTeam) {
      // Classic Tower keeps the player's team (the page then offers the swap); the other generated
      // facilities deal a fresh one for the next floor.
      entry.nextPlayerTeam = entry.draft
        ? entry.draft.playerSets
        : generationFor(entry.battle.gen).createOpponentTeam(entry.facility, entry.playerTier);
    }
    const state = battleState(entry);
    entry.lastLogPosition = entry.battle.log.length;
    sendJson(response, 200, state);
    return;
  }

  sendJson(response, 404, { error: 'API route not found.' });
}

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ttf': 'font/ttf',
  '.md': 'text/markdown; charset=utf-8',
};

// Sends a static file with its length and, unless it is a gzipped copy, support for one byte range
// ("Range: bytes=start-end"). Audio and video need both: without a length and ranges, browsers treat
// a song as an endless stream that cannot be sought, so looping battle music back to the start fails.
function sendFile(request, response, contents, headers, { ranges = true } = {}) {
  const size = contents.length;
  const range = ranges ? /^bytes=(\d*)-(\d*)$/.exec(request.headers.range || '') : null;
  if (range && (range[1] || range[2])) {
    // "bytes=500-" (from 500 on), "bytes=-500" (the last 500), "bytes=0-499".
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) {
      response.writeHead(416, { 'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes' });
      response.end();
      return;
    }
    response.writeHead(206, {
      ...headers,
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': end - start + 1,
    });
    response.end(contents.subarray(start, end + 1));
    return;
  }
  response.writeHead(200, {
    ...headers,
    ...(ranges ? { 'Accept-Ranges': 'bytes' } : {}),
    'Content-Length': size,
  });
  response.end(contents);
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      await handleApi(request, response, url);
      return;
    }

    const audioMatch = url.pathname.match(/^\/audio\/([a-z0-9][a-z0-9.-]*\.(?:ogg|wav))$/i);
    if (audioMatch) {
      const filename = audioMatch[1];
      const contents = await readFile(path.join(root, 'public', 'audio', filename));
      sendFile(request, response, contents, {
        'Content-Type': contentTypes[path.extname(filename).toLowerCase()],
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      });
      return;
    }

    const cryMatch = url.pathname.match(/^\/audio\/cries\/(\d+)\.ogg$/);
    const spriteMatch = url.pathname.match(/^\/sprites\/gen5\/(front|back)-(\d+)\.png$/);
    const animatedSpriteMatch = url.pathname.match(/^\/sprites\/gen5\/(gen5ani(?:-back)?(?:-shiny)?)\/([a-z0-9-]+)\.gif$/i);
    if (cryMatch || spriteMatch || animatedSpriteMatch) {
      const relativePath = cryMatch
        ? path.join('audio', 'cries', `${cryMatch[1]}.ogg`)
        : spriteMatch
          ? path.join('sprites', 'gen5', `${spriteMatch[1]}-${spriteMatch[2]}.png`)
          : path.join('sprites', 'gen5', animatedSpriteMatch[1], `${animatedSpriteMatch[2]}.gif`);
      const contents = await readFile(path.join(root, 'public', relativePath));
      const extension = path.extname(relativePath);
      sendFile(request, response, contents, {
        'Content-Type': contentTypes[extension],
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      });
      return;
    }

    const publicRoot = path.resolve(root, 'public');
    const requestedPath = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const filename = path.resolve(publicRoot, `.${requestedPath}`);
    const relativePath = path.relative(publicRoot, filename);
    if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
      response.writeHead(404);
      response.end('Not found');
      return;
    }
    // A prebuilt gzipped copy (the AI worker bundle has one) goes to browsers that accept gzip.
    const acceptsGzip = /\bgzip\b/.test(request.headers['accept-encoding'] || '');
    const gzipped = acceptsGzip ? await readFile(`${filename}.gz`).catch(() => null) : null;
    const contents = gzipped || await readFile(filename);
    const mutablePageAsset = ['index.html', 'app.js', 'styles.css', 'showdown-animations.js', 'battle-data.js'].includes(relativePath.replaceAll(path.sep, '/'));
    sendFile(request, response, contents, {
      'Content-Type': contentTypes[path.extname(filename)],
      'Cache-Control': mutablePageAsset ? 'no-store' : 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      ...(gzipped ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}),
    }, { ranges: !gzipped });
  } catch (error) {
    if (response.headersSent) {
      response.destroy(error);
      return;
    }
    if (error.code === 'ENOENT') {
      response.writeHead(404);
      response.end('Not found');
      return;
    }
    const status = error.status || 500;
    sendJson(response, status, { error: status === 500 ? 'The simulator could not complete that request.' : error.message });
    if (status === 500) console.error(error);
  }
});

const port = Number(process.env.PORT) || 3000;
// Resolves once the server is listening, so the desktop app (electron/main.js) knows when to load
// the page; rejects if the port cannot be used.
export const serverReady = new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(port, '127.0.0.1', () => {
    server.off('error', reject);
    console.log(`Battle Tower (Gens ${GENERATIONS.join(' & ')}) is running at http://127.0.0.1:${port}`);
    resolve(port);
  });
});