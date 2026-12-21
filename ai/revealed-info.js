// The trainer AI's "revealed only" knowledge (Settings > Trainer AI): instead of the player's real
// team, the AI plays against what the player has shown, as a player would in the cartridge's
// Battle Tower before team previews existed.
//
// What counts as revealed about a player's Pokémon:
//   - the Pokémon itself, once it has been on the field (the team's size is always known, as the
//     Poké Ball count shows it);
//   - each move it used (|move| in the log, or a move slot Showdown marked as used);
//   - its item, once an event names it (Leftovers recovery, a berry eaten, Trick, Knock Off...);
//   - its ability, once an event names it (Intimidate, Levitate's immunity, Rough Skin...).
// HP (as a percentage), status, stat stages and field effects are shown to both players anyway.
//
// Everything else is guessed: a "world" is a copy of the live battle where each revealed Pokémon
// keeps what it showed and gets the rest (other moves, item, ability, EVs, nature, IVs) from a set
// it plausibly runs, and each Pokémon not seen yet is replaced by a plausible Pokémon of that
// facility (each world keeps its guesses from one decision to the next). The search AI plans
// across several worlds (search-ai.js); the heuristic AI plays on one world with only the revealed
// moves (it estimates unseen coverage from the Pokémon's types instead).
//
// Choice items are inferred as Foul Play does: a Pokémon that chose two different moves since it
// came in holds no Choice item; one that kept choosing the same move more likely does, and a
// guessed Choice item locks the active Pokémon into that move.

import Showdown from 'pokemon-showdown';

const { Battle, Dex } = Showdown;

const p1Ident = /^p1[a-z]?:\s*(.*)$/;
// Hidden Power's type is only a set detail: the log and the move slot both call it Hidden Power.
const moveKey = id => (String(id).startsWith('hiddenpower') ? 'hiddenpower' : String(id));

function revealedFor(entry, pokemon) {
  const info = entry.revealed;
  let record = info.byPokemon.get(pokemon);
  if (!record) {
    // stint: the moves chosen since it last came in (Choice item inference); notChoice: it once chose
    // two different moves in one stint, so it cannot be holding a Choice item.
    record = { moves: new Set(), item: false, ability: false, stint: [], notChoice: false };
    info.byPokemon.set(pokemon, record);
  }
  return record;
}

// Reads the battle log written since the last call and records what the player's Pokémon showed.
export function trackRevealedInfo(entry) {
  const { battle } = entry;
  const info = entry.revealed ||= { scanned: 0, byPokemon: new Map() };
  // After |split| Showdown writes a private copy of the next line, then the public one: keep the public one.
  const lines = battle.log.slice(info.scanned)
    .filter((line, index, all) => !all[index - 1]?.startsWith('|split|'))
    .filter(line => !line.startsWith('|split|'))
    .map(line => line.split('|'));
  info.scanned = battle.log.length;

  const p1ByIdent = ident => {
    const match = p1Ident.exec(ident || '');
    return match ? battle.p1.pokemon.find(pokemon => pokemon.name === match[1].trim()) || null : null;
  };
  const tagged = (parts, tag) => {
    const part = parts.find(value => value.startsWith(`[${tag}]`));
    return part ? part.slice(tag.length + 2).trim() : '';
  };
  // An effect's owner: the subject or the [of] Pokémon, whichever really has it (the log's [of] is
  // sometimes the owner, as with Rough Skin, and sometimes the attacker, as with Water Absorb).
  const ownerOf = (parts, has) => {
    const subject = p1ByIdent(parts[2]);
    const of = p1ByIdent(tagged(parts, 'of'));
    // The trainer's own Pokémon may have it too: only ever a player's Pokémon is returned.
    const owner = [subject, of].find(pokemon => pokemon && has(pokemon));
    if (owner) return owner;
    // Neither has it now (a consumed item): the player's subject, else the player's [of] Pokémon,
    // unless the line names a Pokémon of the trainer's that might be the owner.
    if (subject) return subject;
    return p1Ident.test(parts[2] || '') || /^p2/.test(parts[2] || '') ? null : of;
  };

  for (const parts of lines) {
    const command = parts[1];
    if (['switch', 'drag', 'replace'].includes(command)) {
      const pokemon = p1ByIdent(parts[2]);
      if (pokemon) revealedFor(entry, pokemon).stint = [];
    }
    if (command === 'move') {
      const pokemon = p1ByIdent(parts[2]);
      const id = moveKey(Dex.toID(parts[3]));
      if (pokemon && pokemon.baseMoveSlots.some(slot => moveKey(slot.id) === id)) {
        const record = revealedFor(entry, pokemon);
        record.moves.add(id);
        // A move called by another (Sleep Talk) or forced on it says nothing about a Choice lock.
        if (!parts.some(value => value.startsWith('[from]'))) {
          record.stint.push(id);
          if (new Set(record.stint).size > 1) record.notChoice = true;
        }
      }
    }
    if (command === '-item' || command === '-enditem') {
      const pokemon = p1ByIdent(parts[2]);
      if (pokemon) revealedFor(entry, pokemon).item = true;
    }
    if (command === '-ability') {
      const pokemon = p1ByIdent(parts[2]);
      if (pokemon) revealedFor(entry, pokemon).ability = true;
    }
    const fromItem = parts.find(value => value.startsWith('[from] item:'));
    if (fromItem && command !== '-item' && command !== '-enditem') {
      const itemId = Dex.toID(fromItem.slice('[from] item:'.length));
      const owner = ownerOf(parts, pokemon => pokemon.item === itemId || pokemon.lastItem === itemId);
      if (owner) revealedFor(entry, owner).item = true;
    }
    const fromAbility = parts.find(value => value.startsWith('[from] ability:'));
    if (fromAbility) {
      const abilityId = Dex.toID(fromAbility.slice('[from] ability:'.length));
      const owner = ownerOf(parts, pokemon => pokemon.ability === abilityId || pokemon.baseAbility === abilityId);
      if (owner) revealedFor(entry, owner).ability = true;
    }
  }
  // A move used through Showdown's own bookkeeping (a slot it marked used) counts too.
  for (const pokemon of battle.p1.pokemon) {
    for (const slot of pokemon.baseMoveSlots) if (slot.used) revealedFor(entry, pokemon).moves.add(moveKey(slot.id));
  }
  return info;
}

// Has the player's Pokémon been seen on the field?
const isSeen = pokemon => pokemon.isActive || pokemon.previouslySwitchedIn > 0 || pokemon.fainted;

// ---- Set guesses ------------------------------------------------------------------------------

// Candidate sets per species, made once per battle (making them runs Showdown's validator).
function candidatesFor(entry, generation, speciesId) {
  const cache = entry.setGuesses ||= new Map();
  if (!cache.has(speciesId)) {
    let sets = [];
    try { sets = generation.candidateSetsFor(speciesId, entry.facility, 8, entry.playerLevel); } catch { sets = []; }
    cache.set(speciesId, sets);
  }
  return cache.get(speciesId);
}

// A guess for a revealed Pokémon, weighted toward sets that agree with what it showed.
function guessSet(entry, generation, pokemon, record) {
  const candidates = candidatesFor(entry, generation, pokemon.baseSpecies.id);
  const fallback = {
    moves: [], item: '', ability: pokemon.baseSpecies.abilities[0] || '', nature: 'Serious',
    evs: { hp: 84, atk: 84, def: 84, spa: 84, spd: 84, spe: 84 }, ivs: {},
  };
  if (!candidates.length) return fallback;
  // Kept choosing one move: a Choice item is more likely. Chose two in one stint: it has none.
  const repeatedOneMove = record.stint.length >= 2 && new Set(record.stint).size === 1;
  const weights = candidates.map(set => {
    let score = set.moves.filter(name => record.moves.has(moveKey(Dex.toID(name)))).length;
    if (record.item && Dex.toID(set.item) === pokemon.item) score += 1;
    if (record.ability && Dex.toID(set.ability) === pokemon.baseAbility) score += 1;
    let weight = 4 ** score;
    if (!record.item && isChoiceItem(set.item)) weight *= record.notChoice ? 0.01 : (repeatedOneMove ? 3 : 1);
    return weight;
  });
  let roll = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let index = 0; index < candidates.length; index += 1) {
    roll -= weights[index];
    if (roll <= 0) return candidates[index];
  }
  return candidates[0];
}

const isChoiceItem = item => Boolean(item && Dex.items.get(item).isChoice);

// Sets for the player's Pokémon not seen yet: Pokémon this facility's generator would make.
function unseenPool(entry, generation) {
  if (!entry.unseenSets?.length) {
    entry.unseenSets = [];
    for (let team = 0; team < 2; team += 1) {
      try { entry.unseenSets.push(...generation.createOpponentTeam(entry.facility, entry.playerTier)); } catch { break; }
    }
  }
  return entry.unseenSets;
}

const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const fullSpread = (values, fill) => Object.fromEntries(STATS.map(stat => [stat, Number.isFinite(values?.[stat]) ? values[stat] : fill]));

function moveSlot(battle, move) {
  const ppUps = move.noPPBoosts || move.id === 'trumpcard' ? 0 : 3;
  const pp = battle.calculatePP(move, ppUps);
  return { move: move.name, id: move.id, pp, maxpp: pp, target: move.target, disabled: false, disabledSource: '', used: false };
}

// Showdown's save/restore finds each Pokémon's place by its set's place in the side's team list.
function replaceSet(pokemon, set) {
  const team = pokemon.side.team;
  const index = team.indexOf(pokemon.set);
  if (index >= 0) team[index] = set;
  pokemon.set = set;
}

// Gives a revealed Pokémon of the world the guessed set's hidden parts, keeping what it showed.
function applyGuess(world, pokemon, guess, record, guessMoves) {
  const { dex } = world;
  const kept = pokemon.baseMoveSlots.filter(slot => record.moves.has(moveKey(slot.id)));
  const keptKeys = new Set(kept.map(slot => moveKey(slot.id)));
  let hpType = '';
  const added = [];
  if (guessMoves) {
    for (const name of guess.moves) {
      if (kept.length + added.length >= 4) break;
      let move = dex.moves.get(name);
      if (!move.exists || keptKeys.has(moveKey(move.id))) continue;
      if (move.id.startsWith('hiddenpower')) {
        if (move.type !== 'Normal') hpType = move.type;
        move = dex.moves.get('hiddenpower');
      }
      keptKeys.add(moveKey(move.id));
      added.push(moveSlot(world, move));
    }
  }
  const slots = [...kept, ...added];
  pokemon.baseMoveSlots = slots;
  if (!pokemon.transformed) pokemon.moveSlots = slots.slice();

  const set = {
    ...pokemon.set,
    nature: guess.nature || 'Serious',
    evs: fullSpread(guess.evs, 0),
    ivs: fullSpread(guess.ivs, 31),
    moves: slots.map(slot => slot.move),
  };
  if (!record.item) {
    // A Pokémon seen choosing two moves in one stint holds no Choice item, whatever the set says.
    const item = record.notChoice && isChoiceItem(guess.item) ? 'Leftovers' : (guess.item || '');
    pokemon.item = Dex.toID(item);
    pokemon.itemState = world.initEffectState({ id: pokemon.item, target: pokemon });
    set.item = item;
    // The real Choice lock (hidden state) is dropped; a guessed Choice item locks the active Pokémon
    // into the move it chose since coming in, as Foul Play does.
    delete pokemon.volatiles.choicelock;
    const lockedId = record.stint[record.stint.length - 1];
    const lockedSlot = lockedId && pokemon.moveSlots.find(slot => moveKey(slot.id) === lockedId);
    if (isChoiceItem(item) && pokemon.isActive && lockedSlot) {
      pokemon.volatiles.choicelock = world.initEffectState({ id: 'choicelock', target: pokemon, move: lockedSlot.id });
      for (const slot of pokemon.moveSlots) if (slot !== lockedSlot) slot.disabled = true;
    }
  }
  if (!record.ability && guess.ability) {
    const ability = Dex.toID(guess.ability);
    if (pokemon.ability === pokemon.baseAbility) {
      pokemon.ability = ability;
      pokemon.abilityState = world.initEffectState({ id: ability, target: pokemon });
    }
    pokemon.baseAbility = ability;
    set.ability = guess.ability;
  }
  replaceSet(pokemon, set);
  if (!keptKeys.has('hiddenpower') || !record.moves.has('hiddenpower')) {
    const hiddenPower = dex.getHiddenPower(set.ivs);
    pokemon.hpType = pokemon.baseHpType = hpType || hiddenPower.type;
    pokemon.hpPower = pokemon.baseHpPower = hiddenPower.power;
  }
  if (!pokemon.transformed) {
    const stats = world.spreadModify(pokemon.species.baseStats, set);
    const maxhp = pokemon.species.maxHP || stats.hp;
    if (pokemon.hp > 0) pokemon.hp = Math.min(maxhp, Math.max(1, Math.round(pokemon.hp / pokemon.maxhp * maxhp)));
    pokemon.maxhp = pokemon.baseMaxhp = maxhp;
    pokemon.baseStoredStats = stats;
    for (const stat of Object.keys(pokemon.storedStats)) pokemon.storedStats[stat] = stats[stat];
    pokemon.speed = pokemon.storedStats.spe;
  }
}

// One world: the live battle with the player's hidden information replaced by guesses. `base` is
// the battle's JSON (choices cleared). `guessMoves: false` keeps only revealed moves (heuristic AI).
function buildWorld(entry, generation, base, { guessMoves }, worldIndex) {
  const { battle } = entry;
  const world = Battle.fromJSON(base);
  world.send = () => {};
  const knownSpecies = new Set(battle.p1.pokemon.filter(isSeen).map(pokemon => pokemon.baseSpecies.baseSpecies));
  const pool = unseenPool(entry, generation);
  const PokemonClass = world.p1.pokemon[0].constructor;
  battle.p1.pokemon.forEach((real, index) => {
    const pokemon = world.p1.pokemon[index];
    if (isSeen(real)) {
      const record = entry.revealed.byPokemon.get(real) || { moves: new Set(), item: false, ability: false, stint: [], notChoice: false };
      applyGuess(world, pokemon, guessSet(entry, generation, real, record), record, guessMoves);
      return;
    }
    // Not seen yet: a plausible Pokémon the player could still have (species clause respected). Each
    // world keeps its guess from one decision to the next, until the guess clashes with a Pokémon
    // that has been seen, so the AI does not play around a different phantom team every turn.
    const guesses = (entry.unseenGuesses ||= [])[worldIndex] ||= new Map();
    const baseOf = set => Dex.species.get(set.species).baseSpecies;
    let pick = guesses.get(real);
    if (!pick || knownSpecies.has(baseOf(pick))) {
      const options = pool.filter(set => !knownSpecies.has(baseOf(set)));
      pick = options[Math.floor(Math.random() * options.length)];
      if (!pick) return;
      guesses.set(real, pick);
    }
    knownSpecies.add(baseOf(pick));
    const set = JSON.parse(JSON.stringify(pick));
    set.level = real.level;
    set.name = set.species;
    const team = world.p1.team;
    const teamIndex = team.indexOf(pokemon.set);
    const replacement = new PokemonClass(set, world.p1);
    if (teamIndex >= 0) team[teamIndex] = replacement.set;
    replacement.position = index;
    replacement.aiUnseen = true;
    world.p1.pokemon[index] = replacement;
  });
  // The player's request is rebuilt from the guessed team (the saved one lists the real moves).
  if (world.p1.activeRequest && world.requestState) {
    world.p1.activeRequest = world.getRequests(world.requestState)[0];
  }
  return world;
}

// `count` worlds for the trainer's current decision, as Battle objects. `base` is the battle's JSON
// with no choices made (search-ai.js's snapshotForClient).
export function buildRevealedWorlds(entry, generation, base, { count = 4, guessMoves = true } = {}) {
  trackRevealedInfo(entry);
  return Array.from({ length: count }, (_, index) => buildWorld(entry, generation, base, { guessMoves }, index));
}
