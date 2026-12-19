// Opponent AI, heuristic: the trainer logic this simulator used before the search AI, inspired by
// the Battle Tower's scripted trainers. It scores each move from the simulator's own damage
// calculation and its effects, and switches when another Pokémon is clearly better placed.
//
// It costs almost no CPU, so it is the fallback whenever the search AI cannot run: the browser
// did not send a choice (AI_MODE=client), or the server is set to AI_MODE=heuristic.
//
// By default it knows the player's whole team (as the Battle Tower trainers did). With the "revealed
// only" setting the server hands it a guessed copy of the battle instead (ai/revealed-info.js), in
// which the player's Pokémon hold only the moves they have used, so its threat estimates rest on
// those moves and the Pokémon's types. Either way it never sees the action the player has already
// chosen this turn.

import { HAZARD_IDS, hiddenPowerCategory } from '../public/battle-data.js';

// Every lookup uses the battle's own data (battle.dex), so the AI plays each generation's mechanics.
const dexOf = pokemon => pokemon.battle.dex;

function pickRandom(itemsList) {
  return itemsList[Math.floor(Math.random() * itemsList.length)];
}

// Same as dex.moves.get(), but Hidden Power reports the type/power/category this particular
// Pokémon's IVs give it (the AI would otherwise see a Normal-type, 0-power move).
function moveDataFor(pokemon, moveId) {
  const data = dexOf(pokemon).moves.get(moveId);
  if (moveId !== 'hiddenpower' || !data.exists) return data;
  const type = pokemon.hpType || 'Dark';
  return {
    ...data,
    exists: data.exists,
    type,
    basePower: pokemon.hpPower || 70,
    category: hiddenPowerCategory(type, pokemon.battle.gen),
  };
}

// Some moves' power is only set up while the move is really used (Gen 5 Beat Up reads the allies the
// move prepares), so estimating it outside a move can throw: such a move is estimated at 0. Showdown's
// event state is saved and put back, as a throw inside an event would leave it wrong.
function estimateDamage(battle, source, target, moveId) {
  const savedSeed = battle.prng.getSeed();
  const savedTarget = battle.activeTarget;
  const savedEvent = { event: battle.event, eventDepth: battle.eventDepth, effect: battle.effect, effectState: battle.effectState };
  let total = 0;
  let samples = 0;
  try {
    battle.activeTarget = target;
    for (let sample = 0; sample < 5; sample += 1) {
      const damage = battle.actions.getDamage(source, target, moveId, true);
      if (typeof damage === 'number') {
        total += damage;
        samples += 1;
      }
    }
  } catch {
    Object.assign(battle, savedEvent);
    return 0;
  } finally {
    battle.prng.setSeed(savedSeed);
    battle.activeTarget = savedTarget;
  }
  return samples ? total / samples : 0;
}

function scoreStatChanges(boosts, pokemon) {
  if (!boosts) return 0;
  const weights = { atk: 10, spa: 10, spe: 11, def: 8, spd: 8, accuracy: 4, evasion: 5 };
  let score = 0;
  for (const [stat, change] of Object.entries(boosts)) {
    const current = pokemon.boosts[stat] || 0;
    const stages = change > 0
      ? Math.min(change, 6 - current)
      : Math.min(-change, 6 + current);
    score += stages * (weights[stat] || 6);
  }
  return score;
}

function weatherAffinity(side, weather, revealedOnly = false) {
  let score = 0;
  const team = side.pokemon.filter(pokemon =>
    !pokemon.fainted && (!revealedOnly || pokemon.isActive),
  );
  for (const pokemon of team) {
    if (pokemon.fainted) continue;
    const ability = pokemon.ability;
    if (!revealedOnly && weather === 'raindance') {
      if (['swiftswim', 'raindish', 'hydration'].includes(ability)) score += 9;
    } else if (!revealedOnly && weather === 'sunnyday') {
      if (['chlorophyll', 'forecast'].includes(ability)) score += 9;
    } else if (!revealedOnly && weather === 'sandstorm') {
      if (['sandveil'].includes(ability)) score += 5;
    }
    if (weather === 'sandstorm' && pokemon.hasType('Rock')) score += 3;

    for (const move of pokemon.moveSlots) {
      if (revealedOnly && !move.used) continue;
      const moveData = moveDataFor(pokemon, move.id);
      if (weather === 'raindance') {
        if (moveData.type === 'Water' && moveData.category !== 'Status') score += 2;
        if (moveData.type === 'Fire' && moveData.category !== 'Status') score -= 2;
      } else if (weather === 'sunnyday') {
        if (moveData.type === 'Fire' && moveData.category !== 'Status') score += 2;
        if (moveData.type === 'Water' && moveData.category !== 'Status') score -= 2;
      }
    }
  }
  return score;
}

function weatherMoveUtility(battle, source, moveData) {
  const weather = String(moveData.weather || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!weather || battle.field.weather === weather) return 0;
  const ownAffinity = weatherAffinity(source.side, weather);
  const opposingAffinity = weatherAffinity(source.side.foe, weather, true);
  return Math.max(-18, Math.min(24, ownAffinity - opposingAffinity + 4));
}

function hazardMoveUtility(battle, source, target, moveData) {
  if (!moveData.sideCondition) return 0;
  const hazard = HAZARD_IDS.includes(moveData.sideCondition);
  const side = hazard ? target.side : source.side;
  if (side.sideConditions[moveData.sideCondition]) return 0;
  if (!hazard) return 12;

  const eligible = target.side.pokemon.filter(pokemon =>
    !pokemon.fainted && !pokemon.hasType('Flying') && !pokemon.hasAbility('levitate'),
  ).length;
  if (!eligible) return 0;
  const existingLayers = Number(side.sideConditions[moveData.sideCondition]?.layers) || 0;
  return Math.min(24, 8 + eligible * 2 - existingLayers * 3);
}

// Rapid Spin (no stat boost in Gens 3-4) is worth what it clears from the user's side: hazards,
// counted per Pokémon still to switch in (none left: hazards are worth nothing), plus Leech Seed and
// binding on the user. Nothing to clear: 0.
function rapidSpinUtility(source) {
  const conditions = source.side.sideConditions;
  const benched = source.side.pokemon.filter(pokemon => !pokemon.fainted && !pokemon.isActive).length;
  let score = 0;
  if (benched) {
    if (conditions.stealthrock) score += 4 + benched * 2;
    const layers = (Number(conditions.spikes?.layers) || 0) + (Number(conditions.toxicspikes?.layers) || 0);
    score += layers * (2 + benched);
  }
  if (source.volatiles.leechseed) score += 12;
  if (source.volatiles.partiallytrapped) score += 6;
  return Math.min(30, score);
}

function focusPunchUtility(battle, source, target, moveData) {
  if (source.volatiles.substitute || target.volatiles.mustrecharge) return 26;
  const focusPriority = moveData.priority || 0;
  const canInterrupt = target.moveSlots.some(move => {
    if (move.pp <= 0) return false;
    const candidate = moveDataFor(target, move.id);
    if (!candidate.exists || candidate.category === 'Status' || candidate.basePower <= 0) return false;
    const actsFirst = candidate.priority > focusPriority ||
      (candidate.priority === focusPriority && target.getStat('spe') >= source.getStat('spe'));
    return actsFirst && estimateDamage(battle, target, source, move.id) > 0;
  });
  return canInterrupt ? -220 : 24;
}

function moveUtility(battle, source, target, moveData) {
  let score = 0;
  const selfBoosts = moveData.self?.boosts;
  const selfBoostUtility = scoreStatChanges(selfBoosts, source);
  // Stat boosts on the opponent are harmful to the trainer and should make
  // debuff moves attractive, rather than rewarding the opponent's boost.
  score -= scoreStatChanges(moveData.boosts, target);
  score += selfBoostUtility;
  if (battle.turn <= 2 && selfBoostUtility > 0 && source.hp / source.maxhp > 0.55) score += 10;
  if (selfBoostUtility > 0 && source.hp / source.maxhp < 0.3) score -= 18;

  const heal = moveData.heal || moveData.self?.heal;
  if (heal && source.hp < source.maxhp) {
    const missingHealth = 1 - source.hp / source.maxhp;
    score += Math.min(36, missingHealth * (heal[0] / heal[1]) * source.maxhp * 0.8);
  }

  const status = moveData.status || moveData.self?.status;
  const selfInflictedStatus = Boolean(moveData.self?.status);
  const statusTarget = selfInflictedStatus ? source : target;
  if (status && !selfInflictedStatus && !statusTarget.status &&
    statusTarget.runStatusImmunity(status, false)) {
    score += ({ slp: 30, frz: 30, par: 26, tox: 24, brn: 20, psn: 17 })[status] || 15;
  }

  const volatileStatus = moveData.volatileStatus;
  const volatileTarget = moveData.target === 'self' ? source : target;
  if (volatileStatus && !volatileTarget.volatiles[volatileStatus]) score += 16;
  if (moveData.id === 'focuspunch') score += focusPunchUtility(battle, source, target, moveData);

  score += hazardMoveUtility(battle, source, target, moveData);
  if (moveData.id === 'rapidspin') score += rapidSpinUtility(source);
  if (moveData.weather) score += weatherMoveUtility(battle, source, moveData);
  if (moveData.forceSwitch) {
    score += 8 + Object.values(target.boosts).filter(boost => boost > 0).length * 3;
  }
  if (moveData.stallingMove) {
    score -= source.volatiles.stall ? 24 : 4;
    if (source.item === 'leftovers' && source.hp < source.maxhp) score += 5;
  }

  return score;
}

function scoreOpponentMove(battle, source, target, move) {
  const moveData = moveDataFor(source, move.id);
  if (!moveData.exists) return { index: move.index, score: 0 };

  const accuracy = moveData.accuracy === true
    ? 1
    : Number.isFinite(moveData.accuracy) ? Math.max(0, moveData.accuracy) / 100 : 1;
  const damage = estimateDamage(battle, source, target, move.id);
  const utility = moveUtility(battle, source, target, moveData);
  const expectedDamage = damage * accuracy;
  let score = expectedDamage + utility;
  if (damage >= target.hp && damage > 0) score += 32;
  else if (damage >= target.hp * 0.75) score += 12;
  if (moveData.selfdestruct && damage < target.hp) score -= 40;
  if (moveData.priority > 0) {
    const targetThreat = estimateIncomingThreat(battle, target, source);
    score += moveData.priority * (targetThreat >= source.hp ? 10 : 2);
  }
  if (moveData.recoil && damage > 0) {
    const recoilFraction = Array.isArray(moveData.recoil) ? moveData.recoil[0] / moveData.recoil[1] : 0.25;
    if (source.hp <= damage * recoilFraction + 1 && damage < target.hp) score -= 28;
  }
  const secondaries = moveData.secondaries || (moveData.secondary ? [moveData.secondary] : []);
  if (moveData.category !== 'Status' && !target.status) {
    for (const secondary of secondaries) {
      if (!secondary.status || !target.runStatusImmunity(secondary.status, false)) continue;
      score += (({ slp: 30, frz: 30, par: 26, tox: 24, brn: 20, psn: 17 })[secondary.status] || 15) *
        (secondary.chance || 100) / 100 * accuracy;
    }
  }
  return { index: move.index, score };
}

function bestMoveScore(battle, source, target) {
  const moves = source.moveSlots
    .filter(move => move.pp > 0)
    .map((move, index) => ({ id: move.id, index }));
  if (!moves.length) return 0;
  return Math.max(...moves.map(move => scoreOpponentMove(battle, source, target, move).score));
}

function estimateStabThreat(attacker, defender) {
  const attack = attacker.species.baseStats.atk * stageMultiplier(attacker.boosts.atk);
  const specialAttack = attacker.species.baseStats.spa * stageMultiplier(attacker.boosts.spa);
  const attackerStat = Math.max(attack, specialAttack);
  const defenseStat = attack >= specialAttack
    ? defender.species.baseStats.def * stageMultiplier(defender.boosts.def)
    : defender.species.baseStats.spd * stageMultiplier(defender.boosts.spd);
  const statRatio = Math.max(0.65, Math.min(1.35, attackerStat / Math.max(1, defenseStat)));
  const stabThreats = attacker.species.types.map(type => {
    let effectiveness = 1;
    for (const targetType of defender.species.types) {
      const code = dexOf(defender).types.get(targetType).damageTaken[type];
      if (code === 1) effectiveness *= 2;
      if (code === 2) effectiveness *= 0.5;
      if (code === 3) return 0;
    }
    if (type === 'Ground' && defender.hasAbility('levitate')) return 0;
    return defender.maxhp * 0.2 * 1.5 * effectiveness * statRatio;
  });
  return Math.max(...stabThreats, 0);
}

function stageMultiplier(stage = 0) {
  return stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage);
}

function estimateIncomingThreat(battle, attacker, defender) {
  const threats = attacker.moveSlots
    // The Tower trainer is allowed to inspect the player's submitted set. Include
    // unrevealed moves here so switch and survival decisions account for the
    // strongest legal attack the player can actually bring.
    .filter(move => move.pp > 0)
    .map(move => {
      const data = moveDataFor(attacker, move.id);
      if (!data.exists || data.category === 'Status' || !data.basePower) return 0;
      const accuracy = data.accuracy === true
        ? 1
        : Number.isFinite(data.accuracy) ? Math.max(0, data.accuracy) / 100 : 1;
      return estimateDamage(battle, attacker, defender, move.id) * accuracy;
    })
    .filter(damage => damage > 0)
    .sort((a, b) => b - a);
  const observedThreat = threats.length > 1
    ? threats[0] * 0.8 + threats[1] * 0.2
    : threats[0] || 0;
  return Math.max(observedThreat, estimateStabThreat(attacker, defender));
}

function switchHazardDamage(side, pokemon) {
  const spikes = side.sideConditions.spikes;
  if (!spikes || pokemon.hasType('Flying') || pokemon.hasAbility('levitate')) return 0;
  const layers = Number(spikes.layers) || 1;
  const fraction = layers >= 3 ? 0.25 : layers === 2 ? 1 / 6 : 1 / 8;
  return Math.floor(pokemon.maxhp * fraction);
}

function switchEntryBonus(source, target, knownThreat) {
  let score = 0;
  if (source.ability === 'intimidate' && knownThreat > 0) {
    const physicalMoves = target.moveSlots.filter(move => {
      if (!move.used || move.pp <= 0) return false;
      return moveDataFor(target, move.id).category === 'Physical';
    });
    if (physicalMoves.length) score += 10;
  }
  return score;
}

function evaluateSwitchIn(battle, target, pokemon) {
  const risk = estimateIncomingThreat(battle, target, pokemon);
  const offense = bestMoveScore(battle, pokemon, target);
  const hazardDamage = switchHazardDamage(battle.p2, pokemon);
  const entryBonus = switchEntryBonus(pokemon, target, risk);
  return {
    risk,
    offense,
    position: offense - risk * 0.55 - hazardDamage + entryBonus,
  };
}


// The player's active Pokémon, if any. (The player's queued replacement is never read: when both
// sides replace a fainted Pokémon, the trainer picks against the player's whole remaining team.)
function forcedSwitchTarget(battle) {
  return battle.p1.active.find(pokemon => pokemon && !pokemon.fainted) || null;
}

function chooseForcedSwitch(battle) {
  const opponentSide = battle.p2;
  const target = forcedSwitchTarget(battle);
  // Pokémon the player has not shown yet (placeholders in a revealed-only battle) are not counted.
  const targets = target ? [target] : battle.p1.pokemon.filter(pokemon => !pokemon.fainted && !pokemon.aiUnseen);
  const candidates = opponentSide.pokemon
    .map((pokemon, index) => ({ pokemon, index }))
    .filter(({ pokemon }) => !pokemon.isActive && !pokemon.fainted);
  if (!candidates.length) return null;

  const scored = candidates.map(({ pokemon, index }) => {
    const score = targets.length
      ? targets.reduce((total, possibleTarget) =>
        total + evaluateSwitchIn(battle, possibleTarget, pokemon).position,
        0) / targets.length
      : 0;
    return {
      index: index + 1,
      score,
    };
  });
  return scored.reduce((best, candidate) =>
    candidate.score > best.score ? candidate : best,
  ).index;
}

function chooseStrategicSwitch(battle, memory, request, current, target, bestMove) {
  if (memory.switchCooldown || request.active?.[0]?.trapped || !target) return null;

  const currentRisk = estimateIncomingThreat(battle, target, current);
  const currentPosition = bestMove.score - (currentRisk || 0) * 0.55;
  const imminentKnockout = currentRisk !== null && currentRisk >= current.hp * 0.82;
  const candidates = battle.p2.pokemon
    .map((pokemon, index) => ({ pokemon, index }))
    .filter(({ pokemon }) => !pokemon.isActive && !pokemon.fainted)
    .map(({ pokemon, index }) => {
      // Evaluate each candidate against every move in the player's known set,
      // including moves the player has not revealed in battle yet.
      const { risk, offense, position: switchPosition } = evaluateSwitchIn(battle, target, pokemon);
      const naturalCureBonus = current.ability === 'naturalcure' && current.status ? 7 : 0;
      const position = switchPosition + naturalCureBonus;
      const savesFromKnockout = imminentKnockout && risk !== null &&
        risk < pokemon.hp * 0.65 && offense >= bestMove.score * 0.45;
      return { index: index + 1, risk, offense, position, savesFromKnockout };
    })
    .filter(candidate => candidate.savesFromKnockout ||
      candidate.position >= currentPosition + 22);
  if (!candidates.length) return null;

  const best = Math.max(...candidates.map(candidate =>
    candidate.position + (candidate.savesFromKnockout ? 40 : 0),
  ));
  return pickRandom(candidates.filter(candidate =>
    candidate.position + (candidate.savesFromKnockout ? 40 : 0) >= best - 1,
  )).index;
}

// Returns the choice for the trainer (side p2) as a Showdown choice string. `memory` is a per-battle
// object; it remembers a recent switch so the trainer does not switch twice in a row.
export function chooseHeuristicAction(battle, memory = {}) {
  const side = battle.p2;
  const request = side.activeRequest;
  if (!request || request.wait) return null;

  if (request.forceSwitch?.some(Boolean)) {
    const switchIndex = chooseForcedSwitch(battle);
    memory.switchCooldown = true;
    return switchIndex === null ? 'default' : `switch ${switchIndex}`;
  }

  const choices = request.active?.[0]?.moves || [];
  const validMoves = choices
    .map((move, index) => ({ move, index, id: move.id }))
    .filter(({ move }) => !move.disabled && move.pp !== 0);
  if (!validMoves.length) return 'default'; // Struggle, or a move the request locks in

  const active = side.active[0];
  const target = battle.p1.active[0];
  const scoredMoves = target
    ? validMoves.map(({ move, index, id }) => scoreOpponentMove(battle, active, target, { ...move, id, index }))
    : validMoves.map(({ index }) => ({ index, score: 0 }));
  const highestScore = Math.max(...scoredMoves.map(candidate => candidate.score));
  const bestMove = pickRandom(scoredMoves.filter(candidate => candidate.score >= highestScore - 1));
  const switchIndex = chooseStrategicSwitch(battle, memory, request, active, target, bestMove);
  if (switchIndex !== null) {
    memory.switchCooldown = true;
    return `switch ${switchIndex}`;
  }
  memory.switchCooldown = false;
  return `move ${bestMove.index + 1}`;
}
