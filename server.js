import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Showdown from 'pokemon-showdown';
import {
  BATTLE_LEVELS, FIELD_EFFECTS, HAZARD_IDS, HP_TYPE_ORDER, MAX_STAT_EV, MAX_TOTAL_EV, PHYSICAL_TYPES_GEN3, SCREEN_IDS, STAT_KEYS, VOLATILE_IDS,
  applyHiddenPowerToSet, describeHiddenPowerIvs, facilityOrDefault, getHiddenPower, hiddenPowerTypeOfMove,
  isGeneratedTeamFacility,
  levelFor, moveDisplayName, perfectIvs,
} from './public/battle-data.js';

const { Battle, Dex, TeamValidator } = Showdown;
const root = path.dirname(fileURLToPath(import.meta.url));
const dex = Dex.mod('gen3');
const teamValidator = new TeamValidator('gen3customgame@@@Obtainable Moves');
const smogonTierFiles = {
  ubers: 'gen3ubers.json',
  ou: 'gen3ou.json',
  uu: 'gen3uu.json',
  ru: 'gen3ru.json',
  nu: 'gen3nu.json',
  pu: 'gen3pu.json',
  zu: 'gen3zu.json',
  lc: 'gen3lc.json',
  doublesou: 'gen3doublesou.json',
};
function mergeSmogonSets() {
  const merged = new Map();
  for (const [tier, fileName] of Object.entries(smogonTierFiles)) {
    const tierSets = JSON.parse(readFileSync(
      path.join(root, 'DBs', 'gen3-tiers', fileName),
      'utf8',
    ));
    for (const [name, sets] of Object.entries(tierSets)) {
      const speciesId = Dex.toID(name);
      const speciesTiers = merged.get(speciesId) || {};
      speciesTiers[tier] = { ...(speciesTiers[tier] || {}), ...sets };
      merged.set(speciesId, speciesTiers);
    }
  }
  return merged;
}
const smogonSetsBySpecies = mergeSmogonSets();
const randomBattleSets = JSON.parse(readFileSync(
  path.join(root, 'node_modules', 'pokemon-showdown', 'data', 'random-battles', 'gen3', 'sets.json'),
  'utf8',
));
const battles = new Map();
const trainerNames = [
  'Ace Trainer Maya', 'Cooltrainer Reid', 'Veteran Lena', 'Ranger Cole',
  'Poké Maniac Grant', 'Dragon Tamer Iris', 'Expert Nolan', 'Ruin Maniac Tess',
  'Hex Maniac Violet', 'Gentleman Arthur', 'Collector Jun', 'Battle Girl Kira',
  'Psychic Rowan', 'Black Belt Dax', 'Kindler Ember', 'Camper Finn',
];
const learnsetCache = new Map();
const speciesByMoveCache = new Map();
const usableSmogonSetsCache = new Map();
const MAX_BODY_BYTES = 100_000;

const speciesList = dex.species.all()
  .filter(species => species.exists && species.num > 0 && species.gen <= 3 && !species.isNonstandard)
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(species => ({
    id: species.id,
    name: species.name,
    num: species.num,
    types: species.types,
    abilities: Object.values(species.abilities).filter(id => dex.abilities.get(id).gen <= 3),
    baseStats: species.baseStats,
    tier: species.tier,
  }));
const speciesById = new Map(speciesList.map(species => [species.id, species]));
const fullyEvolvedSpecies = speciesList.filter(species => {
  const speciesData = dex.species.get(species.id);
  return speciesData.tier !== 'NFE' && speciesData.evos.length === 0;
});
const items = dex.items.all()
  .filter(item => item.exists && item.gen <= 3 && !item.isNonstandard)
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(item => ({
    id: item.id,
    name: item.name,
    num: item.num,
    shortDesc: item.shortDesc,
    desc: item.desc,
  }));
const teamBuilderItems = dex.items.all()
  .filter(item => item.exists && item.gen <= 3 && !item.isNonstandard)
  .filter(item => item.id === 'quickclaw' || Object.entries(item).some(([key, value]) =>
    key.startsWith('on') &&
    !['onDrive', 'onMemory', 'onPlate', 'onTakeItem'].includes(key) &&
    typeof value === 'function',
  ))
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(item => ({
    id: item.id,
    name: item.name,
    num: item.num,
    shortDesc: item.shortDesc,
    desc: item.desc,
  }));
const abilities = [...new Set(speciesList.flatMap(species => species.abilities))]
  .map(id => dex.abilities.get(id))
  .filter(ability => ability.exists)
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(ability => ({
    id: ability.id,
    name: ability.name,
    shortDesc: ability.shortDesc,
    desc: ability.desc,
  }));

const baseMoves = dex.moves.all()
  .filter(move => move.exists && move.gen <= 3 && !move.isNonstandard &&
    (!move.id.startsWith('hiddenpower') || move.id === 'hiddenpower'))
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(move => ({
    id: move.id,
    name: move.name,
    type: move.type,
    category: move.category,
    power: move.basePower,
    accuracy: move.accuracy,
    pp: move.pp,
    target: move.target,
    shortDesc: move.shortDesc,
    desc: move.desc,
  }));
// One selectable move per Hidden Power type. The generic 'hiddenpower' entry is kept
// only so battle logs/animations can still look it up; it is never offered in a learnset.
const genericHiddenPower = baseMoves.find(move => move.id === 'hiddenpower');
const hiddenPowerMoves = HP_TYPE_ORDER.map(type => ({
  id: `hiddenpower${Dex.toID(type)}`,
  name: `Hidden Power ${type}`,
  type,
  category: PHYSICAL_TYPES_GEN3.has(type) ? 'Physical' : 'Special',
  power: 70,
  accuracy: 100,
  pp: genericHiddenPower?.pp ?? 15,
  target: 'normal',
  shortDesc: `${type}-type, power 70. Selecting it sets IVs: ${describeHiddenPowerIvs(type)}.`,
  desc: `In Generation 3 Hidden Power's type and power come from the user's IVs. ` +
    `This ${type} version needs IVs of ${describeHiddenPowerIvs(type)} (others 31), which gives power 70.`,
}));
const moves = [...baseMoves, ...hiddenPowerMoves].sort((a, b) => a.name.localeCompare(b.name));
const moveById = new Map(moves.map(move => [move.id, move]));
const itemsById = new Map(items.map(item => [item.id, item]));
const natures = dex.natures.all().map(nature => ({
  name: nature.name,
  plus: nature.plus || null,
  minus: nature.minus || null,
}));
const natureIds = new Set(natures.map(nature => Dex.toID(nature.name)));
const neutralNatures = ['Hardy', 'Docile', 'Serious', 'Bashful', 'Quirky'];
const neutralNatureIds = new Set(neutralNatures.map(Dex.toID));
const gen3Types = [...new Set(speciesList.flatMap(species => species.types))];
const typeChart = Object.fromEntries(gen3Types.map(attackingType => [
  attackingType,
  Object.fromEntries(gen3Types.map(defendingType => {
    const effectiveness = dex.types.get(defendingType).damageTaken[attackingType];
    return [defendingType, effectiveness === 1 ? 2 : effectiveness === 2 ? 0.5 : effectiveness === 3 ? 0 : 1];
  })),
]));

function sendJson(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(body));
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

function getLearnsetMoves(speciesId, level = 50, allGen3Moves = false) {
  const species = speciesById.get(speciesId);
  if (!species) return null;
  const cacheKey = `${speciesId}:${level}:${allGen3Moves}`;
  if (learnsetCache.has(cacheKey)) return learnsetCache.get(cacheKey);

  const learnset = dex.species.getFullLearnset(speciesId);
  const moveIds = new Set();
  let learnsHiddenPower = false;
  for (const entry of learnset) {
    for (const [moveId, sources] of Object.entries(entry.learnset)) {
      const obtainableAtLevel = sources.some(source => {
        if (Number(source[0]) > 3) return false;
        return allGen3Moves || source[1] !== 'L' || Number(source.slice(2)) <= level;
      });
      if (!obtainableAtLevel) continue;
      if (moveId.startsWith('hiddenpower')) learnsHiddenPower = true;
      else if (moveById.has(moveId)) moveIds.add(moveId);
    }
  }
  // Hidden Power is a TM in Gen 3 and every type is legal (IVs decide the type).
  if (learnsHiddenPower) hiddenPowerMoves.forEach(move => moveIds.add(move.id));
  const result = [...moveIds].map(id => moveById.get(id)).sort((a, b) => a.name.localeCompare(b.name));
  learnsetCache.set(cacheKey, result);
  return result;
}

const LITTLE_CUP_ALLOWED_EXCEPTIONS = new Set([
  'Abra',
  'Magnemite',
  'Aipom',
  'Cutiefly',
  'Drifloon',
  'Gligar',
  'Gothita',
  'Meditite',
  'Misdreavus',
  'Murkrow',
  'Porygon',
  'Scyther',
  'Sneasel',
  'Tangela',
  'Trapinch',
  'Vulpix',
  'Wingull',
  'Yanma',
].map(Dex.toID));

function isLittleCupEligible(speciesId) {
  const species = dex.species.get(speciesId);
  if (!species?.exists) return false;
  return species.tier === 'LC' || LITTLE_CUP_ALLOWED_EXCEPTIONS.has(species.id);
}

// A move counts as learnable if its id is in the learnset. Generic 'Hidden Power' is
// accepted whenever any typed Hidden Power is learnable; unknown types never are.
function isLearnableMove(learnableIds, moveName) {
  const hpType = hiddenPowerTypeOfMove(moveName);
  if (hpType === undefined) return learnableIds.has(Dex.toID(moveName));
  if (hpType === false) return false;
  return learnableIds.has(`hiddenpower${Dex.toID(hpType === null ? 'Dark' : hpType)}`);
}

function moveNameFromId(moveId) {
  const hpType = hiddenPowerTypeOfMove(moveId);
  if (hpType === undefined) {
    const move = dex.moves.get(moveId);
    return move.exists ? move.name : null;
  }
  if (hpType === false) return null;
  return hpType === null ? 'Hidden Power' : `Hidden Power ${hpType}`;
}

function hiddenPowerOf(pokemon) {
  const fromIvs = getHiddenPower(pokemon?.set?.ivs);
  return { type: pokemon?.hpType || fromIvs.type, power: pokemon?.hpPower || fromIvs.power };
}

function hiddenPowerMoveInfo(pokemon) {
  const { type, power } = hiddenPowerOf(pokemon);
  return { type, power, category: PHYSICAL_TYPES_GEN3.has(type) ? 'Physical' : 'Special' };
}

// Same as dex.moves.get(), but Hidden Power reports the type/power/category this
// particular Pokémon's IVs give it (the AI would otherwise see a Normal-type, 0-power move).
function moveDataFor(pokemon, moveId) {
  const data = dex.moves.get(moveId);
  if (moveId !== 'hiddenpower' || !data.exists) return data;
  const info = hiddenPowerMoveInfo(pokemon);
  return { ...data, exists: data.exists, type: info.type, basePower: info.power, category: info.category };
}

function validateTeam(team, facility = 'tower') {
  if (!Array.isArray(team) || team.length < 1 || team.length > 6) {
    return 'A team must contain between one and six Pokémon.';
  }
  if (facility === 'metronome' && team.length !== 6) {
    return 'Metronome Tower requires exactly six Pokémon.';
  }

  const speciesSeen = new Set();
  for (const [index, set] of team.entries()) {
    const position = index + 1;
    const speciesId = Dex.toID(set?.species);
    if (!speciesById.has(speciesId)) return `Pokémon ${position} is not available in Generation 3.`;
    if (speciesSeen.has(speciesId)) return 'A team cannot use the same species more than once.';
    speciesSeen.add(speciesId);
    if (facility === 'little-cup' && !isLittleCupEligible(speciesId)) {
      return `${speciesById.get(speciesId).name} is not eligible for Little Cup.`;
    }
    if (facility === 'metronome' && !fullyEvolvedSpecies.some(species => species.id === speciesId)) {
      return `${speciesById.get(speciesId).name} is not fully evolved for Metronome Tower.`;
    }
    const expectedLevel = levelFor(facility);
    if (set.level !== expectedLevel) return `Pokémon ${position} must be level ${expectedLevel}.`;
    if (set.name != null && (typeof set.name !== 'string' || set.name.length > 18 || /[|\r\n]/.test(set.name))) {
      return `Pokémon ${position} has an invalid nickname.`;
    }
    if (!natureIds.has(Dex.toID(set.nature))) return `${speciesById.get(speciesId).name} has an invalid nature.`;

    if (!Array.isArray(set.moves) || set.moves.length < 1 || set.moves.length > 4) {
      return `Pokémon ${position} needs between one and four moves.`;
    }
    if (facility === 'metronome' &&
      (set.moves.length !== 1 || Dex.toID(set.moves[0]) !== 'metronome')) {
      return `${speciesById.get(speciesId).name} must know only Metronome in Metronome Tower.`;
    }
    const allGen3Moves = facility === 'little-cup';
    const learnable = facility === 'metronome'
      ? null
      : new Set(getLearnsetMoves(speciesId, expectedLevel, allGen3Moves).map(move => move.id));
    const moveSeen = new Set();
    for (const moveName of set.moves) {
      const moveId = normalizedMoveId(moveName);
      if (learnable && !isLearnableMove(learnable, moveName)) {
        return `${speciesById.get(speciesId).name} cannot learn ${moveName} in Generation 3.`;
      }
      if (moveSeen.has(moveId)) {
        return moveId === 'hiddenpower'
          ? `${speciesById.get(speciesId).name} can only have one Hidden Power type, because the type comes from its IVs.`
          : `${speciesById.get(speciesId).name} cannot use the same move twice.`;
      }
      moveSeen.add(moveId);
    }

    const itemId = Dex.toID(set.item || '');
    if (itemId && !itemsById.has(itemId)) return `${set.item} is not a Generation 3 item.`;
    if (facility === 'metronome' && itemId !== 'leppaberry') {
      return `${speciesById.get(speciesId).name} must hold a Leppa Berry in Metronome Tower.`;
    }
    const speciesData = dex.species.get(speciesId);
    const allowedAbilities = Object.values(speciesData.abilities)
      .filter(id => dex.abilities.get(id).gen <= 3)
      .map(Dex.toID);
    if (!allowedAbilities.includes(Dex.toID(set.ability))) {
      return `${speciesData.name} does not have that Generation 3 ability.`;
    }

    const evTotal = Object.values(set.evs || {}).reduce((total, value) => total + Number(value || 0), 0);
    if (evTotal > MAX_TOTAL_EV || Object.values(set.evs || {}).some(value => !Number.isInteger(value) || value < 0 || value > MAX_STAT_EV)) {
      return `${speciesData.name} has an invalid EV spread.`;
    }
    if (facility === 'metronome' &&
      (!neutralNatureIds.has(Dex.toID(set.nature)) || Object.values(set.evs || {}).some(value => value !== 0))) {
      return `${speciesData.name} must have a neutral nature and no EVs in Metronome Tower.`;
    }
    if (!set.ivs || STAT_KEYS.some(stat => !Number.isInteger(set.ivs[stat]) || set.ivs[stat] < 0 || set.ivs[stat] > 31)) {
      return `${speciesData.name} has invalid IVs.`;
    }
    // Hidden Power: the chosen type must match what the IVs actually produce.
    const hpIndex = set.moves.findIndex(moveName => hiddenPowerTypeOfMove(moveName) !== undefined);
    if (hpIndex !== -1) {
      const requested = hiddenPowerTypeOfMove(set.moves[hpIndex]);
      const actual = getHiddenPower(set.ivs);
      if (requested === null) {
        set.moves[hpIndex] = `Hidden Power ${actual.type}`; // resolve a generic move from the IVs
      } else if (requested !== actual.type) {
        return `${speciesData.name}'s Hidden Power ${requested} does not match its IVs (they give ` +
          `Hidden Power ${actual.type}). Use IVs of ${describeHiddenPowerIvs(requested)}, other stats 31.`;
      }
    }
  }
  const validationErrors = facility === 'metronome' ? null : teamValidator.validateTeam(team);
  return validationErrors?.[0] || null;
}

function withMaxFriendship(team) {
  return team.map(set => ({ ...set, happiness: 255 }));
}

function pickRandom(itemsList) {
  return itemsList[Math.floor(Math.random() * itemsList.length)];
}

const TYPE_BOOST_ITEMS = {
  bug: ['silverpowder'],
  dark: ['blackglasses'],
  dragon: ['dragonfang'],
  electric: ['magnet'],
  fighting: ['blackbelt'],
  fire: ['charcoal'],
  flying: ['sharpbeak'],
  ghost: ['spelltag'],
  grass: ['miracleseed'],
  ground: ['softsand'],
  ice: ['nevermeltice'],
  normal: ['silkscarf'],
  poison: ['poisonbarb'],
  psychic: ['twistedspoon'],
  rock: ['hardstone'],
  steel: ['metalcoat'],
  water: ['mysticwater', 'seaincense'],
};

function chooseRandomSetItem(species, moveNames, usedItems) {
  const moveData = moveNames.map(name => moveById.get(Dex.toID(name)) || dex.moves.get(name));
  const moveIds = new Set(moveData.map(move => move.id));
  const moveTypes = new Set(moveData.map(move => move.type.toLowerCase()));
  const physicalMoves = moveData.filter(move => move.category === 'Physical' && move.basePower > 0);
  const specialMoves = moveData.filter(move => move.category === 'Special' && move.basePower > 0);
  const itemIds = new Set([
    'leftovers', 'lumberry'
  ]);

  if (moveIds.has('substitute') || moveIds.has('endure') ||
    moveIds.has('reversal') || moveIds.has('flail')) {
    itemIds.add('salacberry');
    if (physicalMoves.length) itemIds.add('liechiberry');
    if (specialMoves.length) itemIds.add('petayaberry');
    itemIds.add('apicotberry');
  }
  for (const [type, boosters] of Object.entries(TYPE_BOOST_ITEMS)) {
    if (moveTypes.has(type)) boosters.forEach(itemId => itemIds.add(itemId));
  }
  if (physicalMoves.length === moveNames.length && physicalMoves.length >= 3) {
    itemIds.add('choiceband');
  }
  if (species.id === 'pikachu') itemIds.add('lightball');
  if (species.id === 'cubone' || species.id === 'marowak') itemIds.add('thickclub');
  if (species.id === 'farfetchd') itemIds.add('stick');
  if (species.id === 'clamperl') {
    itemIds.add('deepseatooth');
    itemIds.add('deepseascale');
  }
  if (species.id === 'latias' || species.id === 'latios') itemIds.add('souldew');
  if (species.id === 'ditto') itemIds.add('metalpowder');

  const candidates = items.filter(item => itemIds.has(item.id) && !usedItems.has(item.id));
  return pickRandom(candidates.length ? candidates : items.filter(item => itemIds.has(item.id)))?.name || '';
}

function createOpponentTeam(facility = 'tower') {
  if (facility === 'metronome') return createMetronomeTeam();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const team = createOpponentTeamAttempt(facility);
    if (!teamValidator.validateTeam(team)) return team;
  }
  throw new Error('Could not generate a legal Generation 3 opponent team.');
}

function createMetronomeTeam() {
  const pool = [...fullyEvolvedSpecies];
  const team = [];
  while (team.length < 6) {
    const [species] = pool.splice(Math.floor(Math.random() * pool.length), 1);
    team.push({
      name: '',
      species: species.name,
      ability: species.abilities[0],
      item: 'Leppa Berry',
      level: levelFor('metronome'),
      nature: pickRandom(neutralNatures),
      evs: Object.fromEntries(STAT_KEYS.map(stat => [stat, 0])),
      ivs: perfectIvs(),
      moves: ['Metronome'],
    });
  }
  return team;
}

function createOpponentTeamAttempt(facility = 'tower') {
  const usedSpecies = new Set();
  const usedItems = new Set();
  const pool = facility === 'little-cup'
    ? speciesList.filter(species => isLittleCupEligible(species.id))
    : [...fullyEvolvedSpecies];
  const team = [];

  while (team.length < 6) {
    if (!pool.length) throw new Error('Not enough eligible species have usable opponent sets.');
    const speciesIndex = Math.floor(Math.random() * pool.length);
    const [species] = pool.splice(speciesIndex, 1);
    if (usedSpecies.has(species.id)) continue;
    usedSpecies.add(species.id);

    const level = levelFor(facility);
    const requireFourMoves = facility === 'randoms';
    const allGen3Moves = facility === 'little-cup';
    const set = createSmogonSet(species, level, requireFourMoves, allGen3Moves) ||
      createRandomBattleSet(species, usedItems, level, requireFourMoves, allGen3Moves) ||
      createGeneratedSet(species, usedItems, level, allGen3Moves);
    if (!set) continue;
    set.shiny = Math.random() < 1 / 4096;
    if (set.item) usedItems.add(Dex.toID(set.item));
    team.push(set);
  }
  return team;
}

function chooseOption(value) {
  return Array.isArray(value) ? pickRandom(value) : value;
}

function normalizedMoveId(moveName) {
  const id = Dex.toID(moveName);
  return id.startsWith('hiddenpower') ? 'hiddenpower' : id;
}

function normalizeSetMoves(moveOptions, speciesId, level = 50, allGen3Moves = false) {
  if (!Array.isArray(moveOptions)) return null;
  const learnableIds = new Set(getLearnsetMoves(speciesId, level, allGen3Moves).map(move => move.id));
  const selected = [];
  const selectedIds = new Set();
  for (const moveOption of moveOptions) {
    const options = Array.isArray(moveOption) ? moveOption : [moveOption];
    const usable = options.filter(moveName =>
      typeof moveName === 'string' &&
      isLearnableMove(learnableIds, moveName) &&
      !selectedIds.has(normalizedMoveId(moveName)),
    );
    if (!usable.length) return null;
    const moveName = pickRandom(usable);
    selected.push(moveName);
    selectedIds.add(normalizedMoveId(moveName));
  }
  return selected.length > 0 && selected.length <= 4 ? selected : null;
}

function isOneTurnFillerMove(move) {
  const data = dex.moves.get(move.id);
  return !data.flags.charge && !data.flags.recharge && data.self?.volatileStatus !== 'mustrecharge';
}

function fillerBasePower(move) {
  if (move.id === 'return') return 102;
  if (move.id === 'frustration') return 1;
  return move.power;
}

function fillerDamageScore(move, species) {
  const attack = move.category === 'Physical' ? species.baseStats.atk : species.baseStats.spa;
  const accuracy = move.accuracy === true ? 1 : move.accuracy / 100;
  return fillerBasePower(move) * attack * accuracy;
}

function strongestFillerMove(candidates, species, includeMove = () => true) {
  return candidates
    .filter(move => includeMove(move) && fillerBasePower(move) > 0 && isOneTurnFillerMove(move))
    .sort((a, b) => fillerDamageScore(b, species) - fillerDamageScore(a, species))[0] || null;
}

function pickBestUnselectedMove(candidates, species, selectedIds) {
  return strongestFillerMove(
    candidates,
    species,
    move => !selectedIds.has(normalizedMoveId(move.name)),
  );
}

function generatedStatusPriority(move) {
  const data = dex.moves.get(move.id);
  if (move.id === 'toxic') return 0;
  if (move.id === 'thunderwave') return 1;
  if (move.id === 'willowisp') return 2;
  if (data.flags.heal && data.target === 'self') return 3;
  if (['reflect', 'lightscreen'].includes(data.sideCondition)) return 4;
  return 5;
}

function createGeneratedSet(species, usedItems, level = 50, allGen3Moves = false) {
  const learnableMoves = getLearnsetMoves(species.id, level, allGen3Moves) || [];
  const availableMoves = learnableMoves.filter(isOneTurnFillerMove);
  const moves = [];
  const selectedIds = new Set();
  const addMove = move => {
    if (!move || selectedIds.has(normalizedMoveId(move.name))) return false;
    moves.push(move.name);
    selectedIds.add(normalizedMoveId(move.name));
    return true;
  };

  const attackCategory = species.baseStats.atk >= species.baseStats.spa ? 'Physical' : 'Special';
  const stabMoves = availableMoves.filter(move => species.types.includes(move.type));
  addMove(pickBestUnselectedMove(
    stabMoves.filter(move => move.category === attackCategory),
    species,
    selectedIds,
  ) || pickBestUnselectedMove(stabMoves, species, selectedIds));

  addMove(pickBestUnselectedMove(
    availableMoves.filter(move => ['allAdjacent', 'allAdjacentFoes'].includes(move.target)),
    species,
    selectedIds,
  ));

  const statusMoves = availableMoves
    .filter(move => move.category === 'Status')
    .sort((a, b) => generatedStatusPriority(a) - generatedStatusPriority(b));
  addMove(statusMoves.find(move => !selectedIds.has(normalizedMoveId(move.name))));

  while (moves.length < 4) {
    const nextAttack = pickBestUnselectedMove(availableMoves, species, selectedIds);
    if (nextAttack) {
      addMove(nextAttack);
      continue;
    }
    const nextStatus = statusMoves.find(move => !selectedIds.has(normalizedMoveId(move.name)));
    if (!addMove(nextStatus)) break;
  }
  if (moves.length < 4) {
    const remainingMoves = availableMoves
      .filter(move => !selectedIds.has(normalizedMoveId(move.name)))
      .sort((a, b) => {
        const aAttack = fillerBasePower(a) > 0 ? 1 : 0;
        const bAttack = fillerBasePower(b) > 0 ? 1 : 0;
        if (aAttack !== bAttack) return bAttack - aAttack;
        const aStatusPriority = a.category === 'Status' ? generatedStatusPriority(a) : 5;
        const bStatusPriority = b.category === 'Status' ? generatedStatusPriority(b) : 5;
        return aStatusPriority - bStatusPriority ||
          fillerDamageScore(b, species) - fillerDamageScore(a, species) ||
          a.name.localeCompare(b.name);
      });
    for (const move of remainingMoves) {
      if (moves.length === 4) break;
      addMove(move);
    }
  }
  if (!moves.length) return null;

  const attackScores = moves.reduce((scores, name) => {
    const move = availableMoves.find(candidate => Dex.toID(candidate.name) === Dex.toID(name));
    if (move?.category === 'Physical') scores.physical += fillerDamageScore(move, species);
    if (move?.category === 'Special') scores.special += fillerDamageScore(move, species);
    return scores;
  }, { physical: 0, special: 0 });
  const usesPhysicalAttack = attackScores.physical > attackScores.special ||
    (attackScores.physical === attackScores.special && attackCategory === 'Physical');
  const attackStat = usesPhysicalAttack ? 'atk' : 'spa';
  const item = chooseRandomSetItem(species, moves, usedItems);
  const set = {
    name: '',
    species: species.name,
    ability: species.abilities[0],
    item,
    level,
    nature: pickRandom(usesPhysicalAttack ? ['Jolly', 'Adamant'] : ['Timid', 'Modest']),
    evs: { hp: 4, [attackStat]: 252, spe: 252 },
    ivs: perfectIvs(),
    moves,
  };
  if (!applyHiddenPowerToSet(set, { speciesTypes: species.types, randomizeGeneric: true })) return null;
  return teamValidator.validateTeam([set]) ? null : set;
}

function chooseFillerMove(set, species, level, allGen3Moves = false) {
  const learnableMoves = getLearnsetMoves(species.id, level, allGen3Moves) || [];
  const selectedIds = new Set(set.moves.map(normalizedMoveId));
  const available = learnableMoves.filter(move =>
    !selectedIds.has(normalizedMoveId(move.name)) && isOneTurnFillerMove(move),
  );
  const attackCategory = species.baseStats.atk >= species.baseStats.spa ? 'Physical' : 'Special';
  const stabMoves = learnableMoves.filter(move => species.types.includes(move.type));
  const bestStab = strongestFillerMove(
    stabMoves.filter(move => move.category === attackCategory),
    species,
  ) || strongestFillerMove(stabMoves, species);
  if (bestStab && !selectedIds.has(normalizedMoveId(bestStab.name))) return bestStab.name;

  const statusMove = pickRandom(available.filter(move => move.category === 'Status'));
  if (statusMove) return statusMove.name;

  const spreadMove = strongestFillerMove(
    available.filter(move => ['allAdjacent', 'allAdjacentFoes'].includes(move.target)),
    species,
  );
  if (spreadMove) return spreadMove.name;

  return strongestFillerMove(available, species)?.name || null;
}

function fillRandomSetMoves(set, species, level = 50, allGen3Moves = false) {
  if (!Array.isArray(set.moves)) return false;
  while (set.moves.length < 4) {
    const move = chooseFillerMove(set, species, level, allGen3Moves);
    if (!move) return false;
    set.moves.push(move);
  }
  return set.moves.length === 4;
}

function normalizeOpponentSet(species, sourceSet, level = 50, requireFourMoves = false, allGen3Moves = false) {
  const set = {
    name: '',
    species: species.name,
    ability: chooseOption(sourceSet.ability) || species.abilities[0],
    item: chooseOption(sourceSet.item) || '',
    level,
    nature: chooseOption(sourceSet.nature) || 'Serious',
    evs: chooseOption(sourceSet.evs) || {},
    ivs: { ...perfectIvs(), ...(sourceSet.ivs || {}) },
    moves: normalizeSetMoves(sourceSet.moves, species.id, level, allGen3Moves),
  };
  if (!set.moves || !set.ivs || Array.isArray(set.ivs)) return null;
  if (requireFourMoves && !fillRandomSetMoves(set, species, level, allGen3Moves)) return null;
  // Resolve Hidden Power: concrete type name + IVs that actually produce it.
  if (!applyHiddenPowerToSet(set, { speciesTypes: species.types })) return null;
  if (Object.values(set.evs).some(value => !Number.isInteger(value) || value < 0 || value > MAX_STAT_EV) ||
    Object.values(set.evs).reduce((total, value) => total + value, 0) > MAX_TOTAL_EV) return null;
  if (teamValidator.validateTeam([set])) return null;
  return set;
}

function getSmogonSetOptions(species) {
  const speciesSets = smogonSetsBySpecies.get(species.id);
  if (!speciesSets || typeof speciesSets !== 'object') return [];
  return Object.values(speciesSets)
    .filter(tierSets => tierSets && typeof tierSets === 'object')
    .flatMap(tierSets => Object.values(tierSets))
    .filter(set => set && typeof set === 'object' && Array.isArray(set.moves));
}

function createSmogonSet(species, level = 50, requireFourMoves = false, allGen3Moves = false) {
  const cacheKey = `${species.id}:${level}:${requireFourMoves}:${allGen3Moves}`;
  if (!usableSmogonSetsCache.has(cacheKey)) {
    const usableSets = getSmogonSetOptions(species)
      .map(set => normalizeOpponentSet(species, set, level, requireFourMoves, allGen3Moves))
      .filter(Boolean);
    usableSmogonSetsCache.set(cacheKey, usableSets);
  }
  const usableSets = usableSmogonSetsCache.get(cacheKey);
  return usableSets.length ? pickRandom(usableSets) : null;
}

function createRandomBattleSet(species, usedItems, level = 50, requireFourMoves = false, allGen3Moves = false) {
  const randomSpecies = randomBattleSets[species.id];
  const learnableIds = new Set(getLearnsetMoves(species.id, level, allGen3Moves).map(move => move.id));
  const options = (randomSpecies?.sets || [])
    .map(randomSet => {
      const moves = [...new Set((randomSet.movepool || [])
        .filter(moveId => isLearnableMove(learnableIds, moveId))
        .map(moveId => moveNameFromId(moveId))
        .filter(Boolean))];
      if (!moves.length) return null;
      const selectedMoves = [];
      // Only one Hidden Power type per Pokémon (its IVs can only make one).
      const distinctMoves = new Set(moves.map(normalizedMoveId)).size;
      while (selectedMoves.length < Math.min(4, distinctMoves)) {
        const move = pickRandom(moves.filter(candidate =>
          !selectedMoves.some(chosen => normalizedMoveId(chosen) === normalizedMoveId(candidate))));
        selectedMoves.push(move);
      }
      const item = chooseRandomSetItem(species, selectedMoves, usedItems);
      const set = {
        name: '',
        species: species.name,
        ability: chooseOption(randomSet.abilities) || species.abilities[0],
        item,
        level,
        nature: 'Serious',
        evs: { hp: 84, atk: 84, def: 84, spa: 84, spd: 84, spe: 84 },
        ivs: perfectIvs(),
        moves: selectedMoves,
      };
      if (requireFourMoves && !fillRandomSetMoves(set, species, level, allGen3Moves)) return null;
      if (!applyHiddenPowerToSet(set, { speciesTypes: species.types, randomizeGeneric: true })) return null;
      return teamValidator.validateTeam([set]) ? null : set;
    })
    .filter(Boolean);
  return options.length ? pickRandom(options) : null;
}

// Showdown keeps shininess on the Pokémon's set (and in its details string, "Gengar, L50, shiny"),
// not on a `shiny` field of the Pokémon itself. Reading `pokemon.shiny` always gave false.
function isShinyPokemon(pokemon) {
  return Boolean(pokemon?.set?.shiny) || /(?:^|, )shiny(?:,|$)/.test(String(pokemon?.details || ''));
}

function pokemonSummary(pokemon, { revealMoves = false, slot = 0, hidden = false } = {}) {
  if (hidden) return { slot, revealed: false };
  const summary = {
    slot,
    revealed: true,
    name: pokemon.name,
    species: pokemon.species.name,
    level: pokemon.level,
    num: pokemon.species.num,
    types: pokemon.getTypes(),
    hp: pokemon.hp,
    maxhp: pokemon.maxhp,
    status: pokemon.status,
    fainted: pokemon.fainted,
    shiny: isShinyPokemon(pokemon),
    active: pokemon.isActive,
    boosts: { ...pokemon.boosts },
    // Every effect in VOLATILE_EFFECTS (battle-data.js), so the page can draw whichever it supports.
    volatiles: Object.fromEntries(VOLATILE_IDS.map(id => [id, Boolean(pokemon.volatiles[id])])),
  };
  if (revealMoves === true) {
    const nature = pokemon.set.nature || 'Serious';
    Object.assign(summary, {
      ivs: { ...pokemon.set.ivs },
      evs: { ...pokemon.set.evs },
      item: pokemon.item || '',
      ability: pokemon.ability,
      nature,
      stats: Object.fromEntries(STAT_KEYS.map(stat => [
        stat,
        stat === 'hp' ? pokemon.maxhp : pokemon.getStat(stat),
      ])),
    });
  }
  if (revealMoves) {
    summary.moves = pokemon.moveSlots
      .filter(move => revealMoves === 'used' ? move.used : true)
      .map(move => {
        const hiddenPower = move.id === 'hiddenpower' ? hiddenPowerMoveInfo(pokemon) : null;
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

function getFieldState(battle) {
  const weatherState = battle.field.weatherState;
  const trickRoom = battle.field.pseudoWeather.trickroom;
  return {
    weather: battle.field.weather || '',
    weatherTurns: weatherState?.duration ?? null,
    trickRoom: Boolean(trickRoom),
    trickRoomTurns: trickRoom?.duration ?? null,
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

function availableActions(side) {
  const request = side.activeRequest;
  if (!request || request.wait) return { kind: 'waiting' };
  if (request.forceSwitch?.some(Boolean)) {
    return {
      kind: 'switch',
      options: request.side.pokemon
        .map((pokemon, index) => ({ pokemon, index }))
        .filter(({ pokemon, index }) => !pokemon.active && !pokemon.condition.includes('fnt'))
        .map(({ pokemon, index }) => ({ index: index + 1, name: pokemon.ident.split(': ').pop(), num: side.pokemon[index].species.num })),
    };
  }
  return {
    kind: 'move',
    moves: request.active?.[0]?.moves?.map((move, index) => ({
      index: index + 1,
      name: move.move,
      id: move.id,
      disabled: Boolean(move.disabled),
      pp: move.pp,
      ...(move.id === 'hiddenpower' ? hiddenPowerMoveInfo(side.pokemon.find(pokemon => pokemon.isActive)) : {}),
    })) || [],
    switches: side.pokemon
      .map((pokemon, index) => ({ pokemon, index }))
      .filter(({ pokemon }) => !pokemon.isActive && !pokemon.fainted)
      .map(({ pokemon, index }) => ({ index: index + 1, name: pokemon.name, num: pokemon.species.num, hp: pokemon.hp, maxhp: pokemon.maxhp })),
  };
}

function battleState(entry) {
  const { battle } = entry;
  for (const line of battle.log) {
    const parts = line.split('|');
    const command = parts[1];
    const ident = parts[2] || '';
    if (!['switch', 'drag', 'replace'].includes(command) || !/^p2[a-z]?:/i.test(ident)) continue;
    const name = ident.replace(/^p2[a-z]?:\s*/i, '');
    const speciesId = Dex.toID((parts[3] || '').split(',')[0]);
    const speciesMatches = battle.p2.pokemon.filter(pokemon => pokemon.species.id === speciesId);
    const pokemon = speciesMatches.find(candidate => Dex.toID(candidate.name) === Dex.toID(name)) ||
      (speciesMatches.length === 1 ? speciesMatches[0] : null) ||
      battle.p2.pokemon.find(candidate => Dex.toID(candidate.name) === Dex.toID(name));
    if (!pokemon) throw new Error(`Could not resolve opponent switch event: ${line}`);
    entry.revealedOpponentPokemon.add(pokemon);
  }
  for (const pokemon of battle.p2.pokemon) {
    if (pokemon.isActive || pokemon.fainted || pokemon.hp < pokemon.maxhp || pokemon.status) {
      entry.revealedOpponentPokemon.add(pokemon);
    }
  }
  return {
    id: entry.id,
    turn: battle.turn,
    field: getFieldState(battle),
    ended: battle.ended,
    winner: battle.winner || null,
    nextPlayerTeam: entry.nextPlayerTeam || null,
    log: battle.log.slice(entry.lastLogPosition),
    player: {
      name: battle.p1.name,
      team: battle.p1.pokemon.map((pokemon, index) => pokemonSummary(pokemon, {
        revealMoves: true,
        slot: index,
      })),
      actions: availableActions(battle.p1),
    },
    opponent: {
      name: battle.p2.name,
      team: battle.p2.pokemon.map((pokemon, index) => pokemonSummary(pokemon, {
        revealMoves: 'used',
        slot: index,
        hidden: !entry.revealedOpponentPokemon.has(pokemon),
      })),
    },
  };
}

function estimateDamage(battle, source, target, moveId) {
  const savedSeed = battle.prng.getSeed();
  const savedTarget = battle.activeTarget;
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
  const weather = Dex.toID(moveData.weather);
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
      const code = dex.types.get(targetType).damageTaken[type];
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

function forcedSwitchTarget(battle) {
  const active = battle.p1.active.find(pokemon => pokemon && !pokemon.fainted);
  if (active) return active;
  const queuedSwitch = battle.p1.choice.actions.find(action =>
    action.choice === 'instaswitch' || action.choice === 'switch',
  );
  return queuedSwitch?.target || null;
}

function chooseForcedSwitch(battle) {
  const opponentSide = battle.p2;
  const target = forcedSwitchTarget(battle);
  const targets = target ? [target] : battle.p1.pokemon.filter(pokemon => !pokemon.fainted);
  const candidates = opponentSide.pokemon
    .map((pokemon, index) => ({ pokemon, index }))
    .filter(({ pokemon }) => !pokemon.isActive && !pokemon.fainted);
  if (!candidates.length) throw new Error('Opponent has no available Pokémon to switch in.');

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

function chooseStrategicSwitch(entry, request, current, target, bestMove) {
  const battle = entry.battle;
  if (entry.switchCooldown || request.active?.[0]?.trapped || !target) return null;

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

function chooseOpponentAction(entry) {
  const battle = entry.battle;
  const side = battle.p2;
  const request = side.activeRequest;
  if (!request || request.wait) return;

  if (request.forceSwitch?.some(Boolean)) {
    const switchIndex = chooseForcedSwitch(battle);
    if (!battle.choose('p2', `switch ${switchIndex}`)) {
      throw new Error('Opponent could not make its required legal switch.');
    }
    entry.switchCooldown = true;
    return;
  }

  const choices = request.active?.[0]?.moves || [];
  const validMoves = choices
    .map((move, index) => ({ move, index, id: move.id }))
    .filter(({ move }) => !move.disabled && move.pp !== 0);
  if (!validMoves.length) throw new Error('Opponent has no legal move available in its battle request.');

  const active = side.active[0];
  const target = battle.p1.active[0];
  const scoredMoves = target
    ? validMoves.map(({ move, index, id }) => scoreOpponentMove(battle, active, target, { ...move, id, index }))
    : validMoves.map(({ index }) => ({ index, score: 0 }));
  const highestScore = Math.max(...scoredMoves.map(candidate => candidate.score));
  const bestMove = pickRandom(scoredMoves.filter(candidate => candidate.score >= highestScore - 1));
  const switchIndex = chooseStrategicSwitch(entry, request, active, target, bestMove);
  if (switchIndex !== null) {
    if (!battle.choose('p2', `switch ${switchIndex}`)) {
      throw new Error('Opponent could not make its selected legal switch.');
    }
    entry.switchCooldown = true;
    return;
  }
  if (!battle.choose('p2', `move ${bestMove.index + 1}`)) {
    throw new Error('Opponent could not select its chosen legal move.');
  }
  entry.switchCooldown = false;
}

function settleOpponentChoices(entry) {
  const battle = entry.battle;
  let choicesMade = 0;
  while (!battle.ended && choicesMade < 12) {
    const request = battle.p2.activeRequest;
    if (!request || request.wait) return;
    if (choicesMade > 0 && battle.p1.activeRequest && !battle.p1.activeRequest.wait) return;
    if (request.forceSwitch?.some(Boolean) && !forcedSwitchTarget(battle) &&
      battle.p1.activeRequest?.forceSwitch?.some(Boolean)) {
      return;
    }
    chooseOpponentAction(entry);
    choicesMade += 1;
  }
  if (!battle.ended && battle.p1.activeRequest?.wait && battle.p2.activeRequest && !battle.p2.activeRequest.wait) {
    throw new Error('Opponent could not resolve its pending battle choices.');
  }
}

async function handleApi(request, response, url) {
  if (request.method === 'POST' && url.pathname === '/api/team-import') {
    const payload = await readJson(request);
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
    sendJson(response, 200, {
      species: speciesList, items: teamBuilderItems, abilities, moves, natures, types: gen3Types, typeChart,
    });
    return;
  }

  if (request.method === 'GET' && url.pathname === '/api/learnset') {
    const speciesId = Dex.toID(url.searchParams.get('species') || '');
    const requestedLevel = Number(url.searchParams.get('level'));
    const level = BATTLE_LEVELS.includes(requestedLevel) ? requestedLevel : levelFor('tower');
    const allGen3Moves = url.searchParams.get('allGen3Moves') === 'true';
    const learnableMoves = getLearnsetMoves(speciesId, level, allGen3Moves);
    if (!learnableMoves) {
      sendJson(response, 404, { error: 'Choose a Generation 3 Pokémon first.' });
      return;
    }
    sendJson(response, 200, { moves: learnableMoves });
    return;
  }

  if (request.method === 'GET' && url.pathname === '/api/species-filter') {
    const moveId = Dex.toID(url.searchParams.get('move') || '');
    const allGen3Moves = url.searchParams.get('allGen3Moves') === 'true';
    if (!moveId) {
      sendJson(response, 200, { speciesIds: speciesList.map(species => species.id) });
      return;
    }
    if (!moveById.has(moveId)) {
      sendJson(response, 400, { error: 'Choose a Generation 3 move.' });
      return;
    }
    const cacheKey = `${moveId}:${allGen3Moves}`;
    if (!speciesByMoveCache.has(cacheKey)) {
      const matchingSpecies = speciesList
        .filter(species => getLearnsetMoves(species.id, 50, allGen3Moves)?.some(move => move.id === moveId))
        .map(species => species.id);
      speciesByMoveCache.set(cacheKey, matchingSpecies);
    }
    sendJson(response, 200, { speciesIds: speciesByMoveCache.get(cacheKey) });
    return;
  }

  if (request.method === 'POST' && url.pathname === '/api/battles') {
    const payload = await readJson(request);
    const facility = facilityOrDefault(payload?.facility);
    const generatedTeamFacility = isGeneratedTeamFacility(facility);
    const playerTeam = generatedTeamFacility && (!Array.isArray(payload?.team) || payload.team.length === 0)
      ? createOpponentTeam(facility)
      : payload?.team;
    const problem = validateTeam(playerTeam, facility);
    if (problem) {
      sendJson(response, 400, { error: problem });
      return;
    }

    const id = randomUUID();
    const opponentTeam = withMaxFriendship(createOpponentTeam(facility));
    const trainerName = pickRandom(trainerNames);
    const battle = new Battle({
      formatid: 'gen3customgame',
      p1: { name: 'You', team: withMaxFriendship(playerTeam) },
      p2: { name: trainerName, team: opponentTeam },
    });
    const entry = {
      id,
      battle,
      facility,
      lastLogPosition: 0,
      revealedOpponentPokemon: new Set(),
      switchCooldown: false,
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
    const choice = payload?.choice;
    if (typeof choice !== 'string' || choice.length > 40 || !/^(move [1-4]|switch [1-6])$/.test(choice)) {
      sendJson(response, 400, { error: 'Choose one of the available moves or Pokémon.' });
      return;
    }

    const accepted = entry.battle.choose('p1', choice);
    if (!accepted) {
      const reason = entry.battle.p1.choice.error || 'That action is not available.';
      entry.battle.p1.clearChoice();
      sendJson(response, 400, { error: reason });
      return;
    }
    settleOpponentChoices(entry);
    if (isGeneratedTeamFacility(entry.facility) && entry.battle.ended &&
      entry.battle.winner === entry.battle.p1.name && !entry.nextPlayerTeam) {
      entry.nextPlayerTeam = createOpponentTeam(entry.facility);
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
      response.writeHead(200, {
        'Content-Type': contentTypes[path.extname(filename).toLowerCase()],
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(contents);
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
      response.writeHead(200, {
        'Content-Type': contentTypes[extension],
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(contents);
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
    const contents = await readFile(filename);
    const mutablePageAsset = ['index.html', 'app.js', 'styles.css', 'showdown-animations.js', 'battle-data.js'].includes(relativePath.replaceAll(path.sep, '/'));
    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(filename)],
      'Cache-Control': mutablePageAsset ? 'no-store' : 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(contents);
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
server.listen(port, '127.0.0.1', () => {
  console.log(`Gen 3 Battle Tower is running at http://127.0.0.1:${port}`);
});