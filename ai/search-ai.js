// Opponent AI: a JavaScript port of the approach used by Foul Play (github.com/pmariglia/foul-play),
// the strongest open-source Pokémon Showdown bot: a time-budgeted Monte Carlo Tree Search over
// simultaneous choices (decoupled UCT, as in pmariglia/poke-engine), scored at the leaves with
// poke-engine's evaluation function, and Foul Play's final pick (a weighted random choice among the
// options visited at least 75% as often as the best one).
//
// The forward model is the real Pokémon Showdown simulator: every iteration clones the live battle,
// so every Gen 3 mechanic the battle itself uses is also what the AI plans with.
//
// What the AI may know: by default the player's whole team (as the old Tower AI did); with the
// "revealed only" setting it searches several guessed versions of the battle instead
// (ai/revealed-info.js). Never the action the player has already chosen this turn (it is cleared
// in every clone), and never the battle's future random rolls (every clone gets a fresh seed).
//
// The same module runs on the server (AI_MODE=search) and, bundled with the simulator, in the
// player's browser (AI_MODE=client, public/vendor/ai/search-worker.js; build with npm run build:ai).

import Showdown from 'pokemon-showdown';

const { Battle, PRNG } = Showdown;

// ---- Settings ---------------------------------------------------------------------------------
const env = typeof process === 'undefined' ? {} : process.env; // {} in the browser
const numberFromEnv = (name, fallback) => {
  const value = Number(env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};
// The budget is counted in iterations, not time, so the CPU a decision costs does not grow on a
// faster host and the AI plays the same on every host; the time limit is only a hard ceiling for
// slow hosts (e.g. an interpreted JavaScript engine). Every root option is tried at least once.
export const SEARCH_SETTINGS = {
  iterations: numberFromEnv('AI_ITERATIONS', 200),     // simulated futures per decision
  timeMs: numberFromEnv('AI_SEARCH_MS', 2000),         // hard ceiling per decision
  maxDepth: numberFromEnv('AI_SEARCH_DEPTH', 4),       // decisions (turns + forced switches) per rollout
  exploration: 0.75,                                   // UCB1 constant for values in [0, 1]
  candidateShare: 0.75,                                // Foul Play: keep options >= 75% of the best
  log: env.AI_LOG === '1',                             // log iterations and time per decision
};

// ---- Evaluation (poke-engine's evaluate.rs, applied to Showdown's battle objects) -------------
const EVAL = {
  alive: 30, hp: 100, item: 10,
  boosts: { atk: 30, def: 15, spa: 30, spd: 15, spe: 30 },
  frozen: -40, asleep: -25, paralyzed: -25, toxic: -30, poisoned: -10, burned: -25,
  leechSeed: -30, substitute: 75, confusion: -20,
  reflect: 20, lightScreen: 20, safeguard: 5, spikes: -7,
};
const BOOST_MULTIPLIER = { '-6': -3.3, '-5': -3.15, '-4': -3, '-3': -2.5, '-2': -2, '-1': -1, 0: 0, 1: 1, 2: 2, 3: 2.5, 4: 3, 5: 3.15, 6: 3.3 };
// Values become win chances with poke-engine's MCTS squash.
const squash = score => 1 / (1 + Math.exp(-0.0125 * score));

function evaluatePoison(pokemon, base) {
  return ['guts', 'marvelscale'].includes(pokemon.ability) ? 10 : base;
}

function evaluateBurn(battle, pokemon) {
  if (['guts', 'marvelscale'].includes(pokemon.ability)) return -2 * EVAL.burned;
  let physical = pokemon.moveSlots.filter(slot => battle.dex.moves.get(slot.id).category === 'Physical').length;
  if (pokemon.storedStats.spa > pokemon.storedStats.atk) physical /= 2;
  return physical * EVAL.burned;
}

function evaluatePokemon(battle, pokemon) {
  let score = EVAL.hp * pokemon.hp / pokemon.maxhp;
  switch (pokemon.status) {
    case 'brn': score += evaluateBurn(battle, pokemon); break;
    case 'frz': score += EVAL.frozen; break;
    case 'slp': score += EVAL.asleep; break;
    case 'par': score += EVAL.paralyzed; break;
    case 'tox': score += evaluatePoison(pokemon, EVAL.toxic); break;
    case 'psn': score += evaluatePoison(pokemon, EVAL.poisoned); break;
    default: break;
  }
  if (pokemon.item) score += EVAL.item;
  return Math.max(0, score) + EVAL.alive;
}

function evaluateSide(battle, side) {
  let score = 0;
  const spikes = Number(side.sideConditions.spikes?.layers) || 0;
  for (const pokemon of side.pokemon) {
    if (pokemon.fainted || pokemon.hp <= 0) continue;
    score += evaluatePokemon(battle, pokemon);
    const grounded = !pokemon.hasType('Flying') && pokemon.ability !== 'levitate';
    if (spikes && grounded) score += spikes * EVAL.spikes;
  }
  const active = side.active[0];
  if (active && !active.fainted) {
    if (active.volatiles.leechseed) score += EVAL.leechSeed;
    if (active.volatiles.substitute) score += EVAL.substitute;
    if (active.volatiles.confusion) score += EVAL.confusion;
    for (const [stat, weight] of Object.entries(EVAL.boosts)) {
      score += (BOOST_MULTIPLIER[active.boosts[stat] || 0] || 0) * weight;
    }
  }
  if (side.sideConditions.reflect) score += EVAL.reflect;
  if (side.sideConditions.lightscreen) score += EVAL.lightScreen;
  if (side.sideConditions.safeguard) score += EVAL.safeguard;
  return score;
}

// The position's value for `side` (0 = lost, 1 = won).
export function evaluateBattle(battle, side) {
  if (battle.ended) {
    if (!battle.winner) return 0.5;
    return battle.winner === side.name ? 1 : 0;
  }
  return squash(evaluateSide(battle, side) - evaluateSide(battle, side.foe));
}

// ---- Legal options, read from Showdown's own request ------------------------------------------
// [] when the side has nothing to decide (it is waiting for the other side).
export function legalOptions(side) {
  const request = side.activeRequest;
  if (!request || request.wait) return [];
  const bench = (request.side?.pokemon || [])
    .map((pokemon, index) => ({ pokemon, slot: index + 1 }))
    .filter(({ pokemon }) => !pokemon.active && !String(pokemon.condition).endsWith(' fnt'))
    .map(({ slot }) => `switch ${slot}`);
  if (request.forceSwitch?.some(Boolean)) return bench;
  const active = request.active?.[0];
  const moves = (active?.moves || [])
    .map((move, index) => ({ move, index }))
    .filter(({ move }) => !move.disabled && move.pp !== 0)
    .map(({ index }) => `move ${index + 1}`);
  const switches = active?.trapped ? [] : bench;
  const options = [...moves, ...switches];
  return options.length ? options : ['default'];
}

// ---- Pointless moves --------------------------------------------------------------------------
// In Gens 3 and 4 Rapid Spin is a 20-power attack whose real use is clearing the user's side. With
// nothing to clear it is almost never right, but when every option scores about the same (a
// doomed Pokémon, an even matchup) the final weighted-random pick would still choose it as often
// as a real attack. So it is dropped while there is nothing to clear and another attack can hit.
const SPIN_CLEARS = ['spikes', 'toxicspikes', 'stealthrock'];

// Hazards only matter while a teammate is left to switch in over them.
function hasSomethingToSpin(pokemon) {
  const teammateLeft = pokemon.side.pokemon.some(ally => ally !== pokemon && !ally.fainted && ally.hp > 0);
  return (teammateLeft && SPIN_CLEARS.some(id => pokemon.side.sideConditions[id])) ||
    Boolean(pokemon.volatiles.leechseed || pokemon.volatiles.partiallytrapped);
}

// Can this move damage the target at all (type immunity and the absorbing abilities of Gens 3-4)?
function canHit(battle, target, move) {
  if (move.category === 'Status') return false;
  if (!target.runImmunity(move.type, false)) return false;
  const absorbs = { Water: ['waterabsorb'], Electric: ['voltabsorb', 'motordrive'], Fire: ['flashfire'], Ground: ['levitate'] };
  if (absorbs[move.type]?.includes(target.ability)) return false;
  if (target.ability === 'wonderguard' && battle.dex.getEffectiveness(move.type, target) <= 0) return false;
  return true;
}

function withoutPointlessSpin(battle, side, options) {
  const pokemon = side.active[0];
  const target = side.foe.active[0];
  if (!pokemon || pokemon.fainted || !target || target.fainted) return options;
  // A spin that cannot hit (a Ghost) clears nothing either.
  if (hasSomethingToSpin(pokemon) && canHit(battle, target, battle.dex.moves.get('rapidspin'))) return options;
  const moveAt = option => {
    const match = /^move (\d)$/.exec(option);
    const slot = match && pokemon.moveSlots[Number(match[1]) - 1];
    return slot ? battle.dex.moves.get(slot.id) : null;
  };
  const isSpin = option => moveAt(option)?.id === 'rapidspin';
  if (!options.some(isSpin)) return options;
  const otherAttack = options.some(option => {
    const move = moveAt(option);
    return move && move.id !== 'rapidspin' && canHit(battle, target, move);
  });
  return otherAttack ? options.filter(option => !isSpin(option)) : options;
}

// The options the search considers: the legal ones, minus pointless ones.
function searchOptions(battle, side) {
  return withoutPointlessSpin(battle, side, legalOptions(side));
}

// Makes a choice in a cloned battle; an option Showdown refuses (a hidden trap) falls back to 'default'.
function choose(battle, sideId, option) {
  if (battle.choose(sideId, option)) return;
  battle[sideId].clearChoice();
  battle.choose(sideId, 'default');
}

// ---- Decoupled UCT ----------------------------------------------------------------------------
class SearchNode {
  constructor() {
    this.visits = 0;
    this.stats = { p1: new Map(), p2: new Map() };
    this.children = new Map();
  }

  // UCB1 over the options legal right now (open-loop search: they can change between visits).
  select(sideId, options, exploration) {
    if (!options.length) return null;
    const stats = this.stats[sideId];
    const unvisited = options.filter(option => !stats.get(option)?.visits);
    if (unvisited.length) return unvisited[Math.floor(Math.random() * unvisited.length)];
    const logVisits = Math.log(Math.max(1, this.visits));
    let best = options[0];
    let bestScore = -Infinity;
    for (const option of options) {
      const { visits, total } = stats.get(option);
      const score = total / visits + exploration * Math.sqrt(logVisits / visits);
      if (score > bestScore) { bestScore = score; best = option; }
    }
    return best;
  }

  record(sideId, option, value) {
    if (option === null) return;
    const entry = this.stats[sideId].get(option) || { visits: 0, total: 0 };
    entry.visits += 1;
    entry.total += value;
    this.stats[sideId].set(option, entry);
  }

  child(key) {
    let node = this.children.get(key);
    if (!node) { node = new SearchNode(); this.children.set(key, node); }
    return node;
  }
}

// The live battle as JSON, without its log (clones do not need it, and a long log trips
// Showdown's runaway-event guard in a deserialized battle).
function snapshot(battle) {
  const log = battle.log;
  battle.log = [];
  try {
    return JSON.stringify(battle.toJSON());
  } finally {
    battle.log = log;
  }
}

// A copy of the battle for the player's browser to search on. The random generator's state and
// seed are replaced (they would let a reader predict the real battle's rolls) and the logs are
// dropped (the input log holds the seed), as are choices already made this turn. It does show the
// trainer's whole team, which the browser needs to simulate it.
export function snapshotForClient(battle) {
  const choices = battle.sides.map(side => side.choice);
  let json;
  try {
    for (const side of battle.sides) side.clearChoice();
    json = JSON.parse(snapshot(battle));
  } finally {
    battle.sides.forEach((side, index) => { side.choice = choices[index]; });
  }
  json.prng = PRNG.generateSeed();
  json.prngSeed = PRNG.generateSeed();
  json.inputLog = [];
  json.messageLog = [];
  json.log = [];
  return json;
}

// The browser's entry point: the search on a snapshot made by snapshotForClient.
export function chooseSearchActionFromSnapshot(json, sideId = 'p2', settings = SEARCH_SETTINGS) {
  return chooseSearchActionFromSnapshots([json], sideId, settings);
}

// The search over several snapshots of the same decision that differ only in what the AI guessed
// about the player's hidden information (ai/revealed-info.js): one tree, each simulation played
// on the next snapshot in turn, so the choice is the one that does best across the guesses.
export function chooseSearchActionFromSnapshots(jsons, sideId = 'p2', settings = SEARCH_SETTINGS) {
  const battles = jsons.map(json => {
    const battle = Battle.fromJSON(json);
    battle.send = () => {};
    return battle;
  });
  return searchRoots(battles, sideId, settings);
}

function cloneForSearch(rootJson) {
  const clone = Battle.fromJSON(rootJson);
  clone.send = () => {};
  clone.prng = new clone.prng.constructor(); // fresh random seed: the AI cannot foresee the real rolls
  for (const side of clone.sides) side.clearChoice(); // nor see the choice the player already made
  return clone;
}

// Early stop: no other option can reach the share of the best option's visits needed to be a
// candidate for the final pick, even if every remaining iteration went to it.
function decided(stats, options, remaining, share) {
  const visits = options.map(option => stats.get(option)?.visits || 0).sort((a, b) => b - a);
  return visits[1] + remaining < visits[0] * share;
}

// Runs the search and returns the option the AI side should send to the live battle. Given an
// array of battles (guessed versions of the live one), it searches across all of them.
export function chooseSearchAction(battle, sideId = 'p2', settings = SEARCH_SETTINGS) {
  return searchRoots(Array.isArray(battle) ? battle : [battle], sideId, settings);
}

// The search from one or more battles of the same decision (the AI side's options are the same in
// each). An option one battle finds pointless is kept if another does not.
//
// Several battles are guessed versions of the live one (ai/revealed-info.js). They share one tree,
// each simulation played on the next guess in turn, so the whole budget builds one search. The
// player's options are told apart by what they are ("move 3" is Wood Hammer in one guess and
// Earthquake in another; "switch 4" may be a different Pokémon), so the player is always credited
// with the right move in each guess. settings.treePerWorld instead searches each guess in its own
// tree with an equal share of the budget and averages their visit shares (Foul Play's way).
function searchRoots(battles, sideId, settings) {
  const rootOptions = legalOptions(battles[0][sideId])
    .filter(option => battles.some(battle => searchOptions(battle, battle[sideId]).includes(option)));
  if (rootOptions.length <= 1) return rootOptions[0] || 'default';

  const rootJsons = battles.map(snapshot);
  const started = performance.now();
  const policy = new Map(rootOptions.map(option => [option, 0]));
  const budget = Math.max(settings.iterations, rootOptions.length);
  const groups = settings.treePerWorld && rootJsons.length > 1 ? rootJsons.map(json => [json]) : [rootJsons];
  let iterations = 0;
  groups.forEach((group, index) => {
    const remaining = groups.length - index;
    const share = {
      iterations: Math.max(rootOptions.length, Math.round(budget / groups.length)),
      // What is left of the time limit, shared between the trees still to search.
      timeMs: Math.max(0, settings.timeMs - (performance.now() - started)) / remaining,
    };
    const result = searchTree(group, rootOptions, sideId, settings, share);
    iterations += result.iterations;
    const total = rootOptions.reduce((sum, option) => sum + (result.stats.get(option)?.visits || 0), 0);
    if (!total) return;
    for (const option of rootOptions) {
      policy.set(option, policy.get(option) + (result.stats.get(option)?.visits || 0) / total / groups.length);
    }
  });

  const choice = finalPick(policy, rootOptions, settings.candidateShare);
  if (settings.log) {
    const elapsed = Math.round(performance.now() - started);
    const worlds = rootJsons.length > 1 ? ` over ${rootJsons.length} guessed teams` : '';
    console.log(`[ai] ${choice} after ${iterations}/${budget} simulations${worlds} in ${elapsed} ms`);
  }
  return choice;
}

// The foe's options as the tree records them: by the move or Pokémon each one is, not by its slot.
// A label is the option plus '#' and that identity; choose() takes the part before the '#'.
function foeLabels(battle, side, options) {
  const pokemon = side.active[0];
  return options.map(option => {
    const move = /^move (\d)$/.exec(option);
    if (move) return `${option}#${pokemon?.moveSlots[Number(move[1]) - 1]?.id || ''}`;
    const swap = /^switch (\d)$/.exec(option);
    if (swap) return `${option}#${side.pokemon[Number(swap[1]) - 1]?.species.id || ''}`;
    return option;
  });
}
const optionOf = label => label.split('#')[0];

// One decoupled-UCT search over one or more battles' JSON (taken in turn); returns the AI side's
// root statistics.
function searchTree(rootJsons, rootOptions, sideId, settings, { iterations: budget, timeMs }) {
  const foeId = sideId === 'p1' ? 'p2' : 'p1';
  const root = new SearchNode();
  const started = performance.now();
  const rootStats = root.stats[sideId];
  let iterations = 0;
  for (; iterations < budget; iterations += 1) {
    if (iterations >= rootOptions.length) {
      if (performance.now() - started >= timeMs) break;
      if (iterations % 16 === 0 && decided(rootStats, rootOptions, budget - iterations, settings.candidateShare)) break;
    }
    const sim = cloneForSearch(rootJsons[iterations % rootJsons.length]);
    const path = [];
    let node = root;
    for (let depth = 0; depth < settings.maxDepth && !sim.ended; depth += 1) {
      const options = { p1: searchOptions(sim, sim.p1), p2: searchOptions(sim, sim.p2) };
      if (depth === 0) options[sideId] = options[sideId].filter(option => rootOptions.includes(option));
      if (!options.p1.length && !options.p2.length) break;
      if (rootJsons.length > 1) options[foeId] = foeLabels(sim, sim[foeId], options[foeId]);
      const picks = {
        p1: node.select('p1', options.p1, settings.exploration),
        p2: node.select('p2', options.p2, settings.exploration),
      };
      try {
        if (picks.p1 !== null) choose(sim, 'p1', optionOf(picks.p1));
        if (picks.p2 !== null) choose(sim, 'p2', optionOf(picks.p2));
      } catch {
        break; // a simulator error ends this rollout; it is scored where it stopped
      }
      path.push({ node, picks });
      node = node.child(`${picks.p1}|${picks.p2}`);
    }
    const value = evaluateBattle(sim, sim[sideId]);
    for (const { node: visited, picks } of path) {
      visited.visits += 1;
      visited.record(sideId, picks[sideId], value);
      visited.record(foeId, picks[foeId], 1 - value);
    }
  }
  return { stats: rootStats, iterations };
}

// Foul Play's final pick from the policy (each option's share of the search): keep the options
// with at least 75% of the best share, then a weighted random choice among those.
function finalPick(policyMap, rootOptions, candidateShare) {
  const policy = rootOptions
    .map(option => ({ option, weight: policyMap.get(option) || 0 }))
    .filter(entry => entry.weight > 0);
  if (!policy.length) return rootOptions[0];
  const top = Math.max(...policy.map(entry => entry.weight));
  const candidates = policy.filter(entry => entry.weight >= top * candidateShare);
  let roll = Math.random() * candidates.reduce((sum, entry) => sum + entry.weight, 0);
  for (const entry of candidates) {
    roll -= entry.weight;
    if (roll <= 0) return entry.option;
  }
  return candidates[0].option;
}
