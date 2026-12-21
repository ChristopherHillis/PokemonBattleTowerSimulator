// Everything that depends on the generation being played: Pokédex data, learnsets, legality,
// team validation and opponent team generation. server.js keeps one of these per supported
// generation (createGeneration(3), (4), (5)) and picks one by the request's `gen`.
//
// Generation 3 behaves exactly as it did before generations were added; Generation 4 follows the
// same rules with its own data (the physical/special split, new species, items, abilities, moves,
// formes and its own Smogon and random-battle sets). Generation 5 adds Unova, Hidden Abilities and
// the Gen 5 mechanics, all from Showdown's gen5 data.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import Showdown from 'pokemon-showdown';
import {
  HP_TYPE_ORDER, MAX_STAT_EV, MAX_TOTAL_EV, STAT_KEYS, GENERATION_INFO,
  applyHiddenPowerToSet, describeHiddenPowerIvs, getHiddenPower, hiddenPowerCategory, hiddenPowerTypeOfMove,
  levelFor, perfectIvs, teamSizeFor,
} from '../public/battle-data.js';

const { Dex, TeamValidator } = Showdown;

const SMOGON_TIERS = ['ubers', 'ou', 'uu', 'ru', 'nu', 'pu', 'zu', 'lc', 'doublesou'];

// The tiers the Opponent tier setting offers, highest first, plus 'lc' (Little Cup Pokémon), 'all'
// and 'nolegends' (every fully evolved Pokémon but the legendaries and mythicals). Which Pokémon
// opponents may use comes from Showdown's usage tier for the generation; it never limits which sets
// they pick (an RU Pokémon can still bring its OU set).
export const OPPONENT_TIER_LADDER = ['ubers', 'ou', 'uu', 'ru', 'nu', 'pu', 'zu'];
// Showdown's tags for the Pokémon 'nolegends' leaves out (formes such as Deoxys-Speed carry them too).
const LEGENDARY_TAGS = new Set(['Restricted Legendary', 'Sub-Legendary', 'Mythical']);
const SHOWDOWN_TIER_IDS = { uber: 'ubers', ag: 'ubers', ou: 'ou', uu: 'uu', ru: 'ru', nu: 'nu', pu: 'pu', zu: 'zu' };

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

// Formes that only change appearance (or are event-only and cannot evolve): left out so the
// species list has one entry per battle-relevant Pokémon. Gen 5 adds Deerling's seasons.
const COSMETIC_FORMES = new Set([
  'burmysandy', 'burmytrash', 'shelloseast', 'gastrodoneast', 'pichuspikyeared',
  'deerlingsummer', 'deerlingautumn', 'deerlingwinter',
]);
// Formes picked by the held item (Arceus' Plates, Gen 5 Genesect's Drives): the base species is built
// with the item, and prepareBattleTeam turns it into the item's forme, as Showdown's validator does.
const ITEM_FORME_SPECIES = new Set(['Arceus', 'Genesect']);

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

// Team builder items with no effect handler that still have a competitive use: Quick Claw, the
// weather-extending rocks, Light Clay and Grip Claw (their effects live in the moves), and the
// speed-lowering items passed on with Trick, and Mail (Smogon's Gen 4 Dusclops and Tentacruel sets).
const BUILDER_EXTRA_ITEMS = new Set([
  'quickclaw', 'damprock', 'heatrock', 'icyrock', 'smoothrock', 'lightclay', 'gripclaw',
  'laggingtail', 'fullincense', 'mail', 'bindingband',
]);
// Items that do something but have no competitive use: EV-training items (Macho Brace stays, as
// Smogon's Trick / Trick Room sets use it), Destiny Knot, Mental Herb (Gens 3-4: only cures
// infatuation), single-status berries other than Chesto (Lum Berry covers them), and incenses that
// copy a type booster without any Smogon set using them. Gen 3's Sea Incense (only 5%) is dropped
// separately; Gen 4's (20%, Smogon's Kyogre) stays. From Gen 5 Mental Herb also cures Taunt, Encore,
// Torment, Disable and Heal Block, so it is only dropped in Gens 3-4.
const BUILDER_EXCLUDED_ITEMS = new Set([
  'poweranklet', 'powerband', 'powerbelt', 'powerbracer', 'powerlens', 'powerweight',
  'destinyknot',
  'cheriberry', 'pechaberry', 'rawstberry', 'aspearberry', 'persimberry',
  'oddincense', 'rockincense', 'roseincense',
]);

// Moves a set built from scratch (a Pokémon with no Smogon or random-battle set) never takes, nor the
// moves added to fill a set up to four. Dream Eater only works on a sleeping target, which nothing that
// builds these sets accounts for. A Smogon or random-battle set that names one still uses it, and the
// player's team builder still offers it.
const BLACKLISTED_MOVES = new Set(['dreameater']);

function pickRandom(itemsList) {
  return itemsList[Math.floor(Math.random() * itemsList.length)];
}

function chooseOption(value) {
  return Array.isArray(value) ? pickRandom(value) : value;
}

function normalizedMoveId(moveName) {
  const id = Dex.toID(moveName);
  return id.startsWith('hiddenpower') ? 'hiddenpower' : id;
}

export function createGeneration(gen, { root }) {
  const info = GENERATION_INFO[gen];
  const genName = `Generation ${gen}`;
  const dex = Dex.mod(`gen${gen}`);
  const formatId = `gen${gen}customgame`;
  // Gen 5's Custom Game turns on Team Preview; the tower leads with the team's first Pokémon in every
  // generation (the builder's order), so battles turn it off.
  const battleFormatId = gen >= 5 ? `${formatId}@@@!Team Preview` : formatId;
  // Legality is Showdown's own validator, unchanged: a Custom Game with the "Obtainable" rule
  // (learnsets incl. breeding/events/transfers and their combinations, abilities, formes, event
  // requirements, IVs and the 510 EV limit), checked at the Pokémon's real level. Little Cup adds the
  // Pomeg Glitch Clause, as Showdown's own LC formats do. Showdown's tier banlists and clauses
  // (species, sleep, evasion...) are not applied; the tower has its own species clause.
  const LITTLE_CUP_LEVEL = levelFor('little-cup');
  const teamValidator = new TeamValidator(`${formatId}@@@Obtainable`);
  const littleCupValidator = new TeamValidator(`${formatId}@@@Obtainable,Pomeg Glitch Clause`);
  const validatorFor = level => (level === LITTLE_CUP_LEVEL ? littleCupValidator : teamValidator);
  function validateObtainable(sets) {
    return sets.length ? validatorFor(sets[0].level).validateTeam(sets) : null;
  }

  function mergeSmogonSets() {
    const merged = new Map();
    for (const tier of SMOGON_TIERS) {
      const file = path.join(root, 'DBs', `gen${gen}-tiers`, `gen${gen}${tier}.json`);
      if (!existsSync(file)) continue;
      const tierSets = JSON.parse(readFileSync(file, 'utf8'));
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
    path.join(root, 'node_modules', 'pokemon-showdown', 'data', 'random-battles', `gen${gen}`, 'sets.json'),
    'utf8',
  ));
  const learnsetCache = new Map();
  const speciesByMoveCache = new Map();
  const usableSmogonSetsCache = new Map();

  // Battle-only formes (Castform's weather formes, Cherrim-Sunshine, Darmanitan-Zen,
  // Meloetta-Pirouette) and the formes a held item picks (Arceus' Plates, Genesect's Drives) are known
  // to the page, so it can draw and describe them in battle, but they are not offered in the team
  // builder or used for generated teams, as in Showdown's team builder.
  const isBuilderHidden = species => Boolean(species.battleOnly) ||
    (gen >= 4 && ITEM_FORME_SPECIES.has(species.baseSpecies) && Boolean(species.forme));

  const speciesList = dex.species.all()
    .filter(species => species.exists && species.num > 0 && species.gen <= gen && !species.isNonstandard)
    .filter(species => gen < 4 || !COSMETIC_FORMES.has(species.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(species => ({
      id: species.id,
      name: species.name,
      num: species.num,
      types: species.types,
      abilities: Object.values(species.abilities).filter(id => dex.abilities.get(id).gen <= gen),
      baseStats: species.baseStats,
      tier: species.tier,
      baseSpecies: species.baseSpecies,
      ...(isBuilderHidden(species) ? { builderHidden: true } : {}),
      ...(gen >= 4 && requiredItemsOf(species).length ? { requiredItems: requiredItemsOf(species) } : {}),
    }));
  const speciesById = new Map(speciesList.map(species => [species.id, species]));
  const buildableSpecies = speciesList.filter(species => !species.builderHidden);
  const fullyEvolvedSpecies = buildableSpecies.filter(species => {
    const speciesData = dex.species.get(species.id);
    return speciesData.tier !== 'NFE' && speciesData.evos.length === 0;
  });

  function requiredItemsOf(speciesData) {
    if (Array.isArray(speciesData.requiredItems) && speciesData.requiredItems.length) return speciesData.requiredItems;
    return speciesData.requiredItem ? [speciesData.requiredItem] : [];
  }

  const items = dex.items.all()
    .filter(item => item.exists && item.gen <= gen && !item.isNonstandard)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(item => ({
      id: item.id,
      name: item.name,
      num: item.num,
      shortDesc: item.shortDesc,
      desc: item.desc,
    }));
  // The team builder's item list: items with a competitive use. Items that do something in battle
  // (an effect handler) are offered, plus the ones whose effect lives in a move (weather rocks,
  // Light Clay, Grip Claw) or that are only passed on with Trick, minus those with no competitive use.
  // Opponent sets and imported teams may still hold any item of the generation.
  const teamBuilderItems = dex.items.all()
    .filter(item => item.exists && item.gen <= gen && !item.isNonstandard)
    .filter(item => BUILDER_EXTRA_ITEMS.has(item.id) || Object.entries(item).some(([key, value]) =>
      key.startsWith('on') &&
      !['onDrive', 'onMemory', 'onPlate', 'onTakeItem'].includes(key) &&
      typeof value === 'function',
    ))
    .filter(item => !BUILDER_EXCLUDED_ITEMS.has(item.id) && !(gen === 3 && item.id === 'seaincense') &&
      !(gen <= 4 && item.id === 'mentalherb'))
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
    .filter(move => move.exists && move.gen <= gen && !move.isNonstandard &&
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
    category: hiddenPowerCategory(type, gen),
    power: 70,
    accuracy: 100,
    pp: genericHiddenPower?.pp ?? 15,
    target: 'normal',
    shortDesc: `${type}-type, power 70. Selecting it sets IVs: ${describeHiddenPowerIvs(type)}.`,
    desc: `In ${genName} Hidden Power's type and power come from the user's IVs. ` +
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
  // The team builder offers one neutral nature (Serious): the other four give exactly the same stats.
  // Validation still accepts all 25, and Metronome Tower still deals out any of the five.
  const builderNatures = natures.filter(nature => nature.plus || nature.name === 'Serious');
  const types = [...new Set(speciesList.flatMap(species => species.types))];
  const typeChart = Object.fromEntries(types.map(attackingType => [
    attackingType,
    Object.fromEntries(types.map(defendingType => {
      const effectiveness = dex.types.get(defendingType).damageTaken[attackingType];
      return [defendingType, effectiveness === 1 ? 2 : effectiveness === 2 ? 0.5 : effectiveness === 3 ? 0 : 1];
    })),
  ]));

  // Whether Showdown's validator accepts this move on this Pokémon at this level, on its own (a
  // set with only that move, with any of its abilities). This covers level-up moves, breeding (a
  // level-up move above the level can be passed down by parents), events, transfers from earlier
  // generations and Smeargle's Sketch exactly as Showdown does. Moves that are only legal together
  // with some other choices are offered here; the full set is checked by validateTeam.
  function learnableAtLevel(speciesId, move, level) {
    const species = speciesById.get(speciesId);
    const speciesData = dex.species.get(speciesId);
    const item = gen >= 4 ? (requiredItemsOf(speciesData)[0] || '') : '';
    const validator = validatorFor(level);
    return species.abilities.some(ability => {
      const set = {
        name: '', species: species.name, item, ability, level,
        nature: 'Serious', evs: { hp: 4 }, ivs: perfectIvs(), moves: [move.name],
      };
      const errors = validator.validateSet(set, {}) || [];
      return !errors.some(error => error.includes(move.name));
    });
  }

  function getLearnsetMoves(speciesId, level = levelFor('tower')) {
    const species = speciesById.get(speciesId);
    if (!species) return null;
    const cacheKey = `${speciesId}:${level}`;
    if (learnsetCache.has(cacheKey)) return learnsetCache.get(cacheKey);

    const candidateIds = new Set();
    let sketches = false;
    for (const entry of dex.species.getFullLearnset(speciesId)) {
      for (const [moveId, sources] of Object.entries(entry.learnset)) {
        if (!sources.some(source => Number(source[0]) <= gen)) continue;
        if (moveId === 'sketch') sketches = true;
        candidateIds.add(moveId.startsWith('hiddenpower') ? 'hiddenpower' : moveId);
      }
    }
    // Smeargle: every move Sketch can copy (Showdown decides which).
    if (sketches) baseMoves.forEach(move => candidateIds.add(move.id));
    const moveIds = new Set();
    for (const moveId of candidateIds) {
      const move = moveById.get(moveId);
      if (!move || !learnableAtLevel(speciesId, move, level)) continue;
      // Hidden Power is a TM in Gens 3 and 4 and every type is legal (IVs decide the type).
      if (moveId === 'hiddenpower') hiddenPowerMoves.forEach(hp => moveIds.add(hp.id));
      else moveIds.add(moveId);
    }
    const result = [...moveIds].map(id => moveById.get(id)).sort((a, b) => a.name.localeCompare(b.name));
    learnsetCache.set(cacheKey, result);
    return result;
  }

  // Showdown's `tier` is a usage tier, so unevolved Pokémon that also see play in ZU/PU/NU
  // (Cubone, Chinchou, Magnemite, Gastly, ...) are not tagged 'LC'. Eligibility follows Showdown's
  // Little Cup rule instead: first stage of its family (as of this generation) and able to evolve.
  // The generation's LC species banlist still applies, except for the allowed exceptions above
  // and species the curated LC set file provides sets for.
  const LITTLE_CUP_BANNED_SPECIES = new Set(
    (Dex.formats.get(`gen${gen}lc`).banlist || [])
      .map(name => dex.species.get(name))
      .filter(species => species.exists)
      .map(species => species.id)
      .filter(id => !LITTLE_CUP_ALLOWED_EXCEPTIONS.has(id) && !smogonSetsBySpecies.get(id)?.lc),
  );

  function isLittleCupEligible(speciesId) {
    const species = dex.species.get(speciesId);
    if (!species?.exists || !speciesById.has(species.id) || speciesById.get(species.id).builderHidden) return false;
    if (LITTLE_CUP_ALLOWED_EXCEPTIONS.has(species.id)) return true;
    if (LITTLE_CUP_BANNED_SPECIES.has(species.id)) return false;
    const prevo = species.prevo ? dex.species.get(species.prevo) : null;
    if (prevo?.exists && prevo.gen <= gen) return false;
    return Boolean(species.nfe);
  }

  // Sent to the client with /api/dex so the team builder uses the same rule.
  for (const species of speciesList) species.littleCup = isLittleCupEligible(species.id);

  // Opponent tiers: Showdown's tier for each species in this generation. "(OU)" counts as OU, and a
  // banlist tier (UUBL, RUBL, ...) counts as the tier above it in this generation (Gen 4 has no RU,
  // so its NUBL Pokémon are UU). Only fully evolved Pokémon are drawn from a tier, even where Showdown
  // ranks an unevolved one (Kadabra, Metang, ...); the 'lc' choice uses the Little Cup rule above.
  // A tier holds only its own Pokémon, not those of the tiers below it.
  const tierLadder = OPPONENT_TIER_LADDER.filter(tier => fullyEvolvedSpecies.some(species =>
    SHOWDOWN_TIER_IDS[Dex.toID(species.tier)] === tier));
  function opponentTierOf(species) {
    const tierId = Dex.toID(species.tier);
    if (SHOWDOWN_TIER_IDS[tierId]) return SHOWDOWN_TIER_IDS[tierId];
    const banned = tierId.endsWith('bl') ? SHOWDOWN_TIER_IDS[tierId.slice(0, -2)] : null;
    const index = banned ? tierLadder.indexOf(banned) : -1;
    return index > 0 ? tierLadder[index - 1] : null;
  }
  const opponentTiers = ['all', 'nolegends', ...tierLadder, 'lc'];
  const opponentTierOrAll = tier => (opponentTiers.includes(tier) ? tier : 'all');
  const speciesByOpponentTier = new Map(tierLadder.map(tier => [
    tier, fullyEvolvedSpecies.filter(species => opponentTierOf(species) === tier),
  ]));
  speciesByOpponentTier.set('lc', speciesList.filter(species => isLittleCupEligible(species.id)));
  speciesByOpponentTier.set('all', fullyEvolvedSpecies);
  speciesByOpponentTier.set('nolegends', fullyEvolvedSpecies.filter(species =>
    !dex.species.get(species.id).tags.some(tag => LEGENDARY_TAGS.has(tag))));
  // The species a generated team draws from: the facility's own pool (Little Cup is always Little
  // Cup Pokémon), narrowed to the chosen tier everywhere else.
  // The level a generated team plays at: Little Cup Pokémon (the Little Cup facility, or the 'lc'
  // tier anywhere) are level 5, as in the Little Cup tower; everything else uses the facility's level.
  function generatedTeamLevel(facility, tier) {
    return facility === 'little-cup' || opponentTierOrAll(tier) === 'lc' ? LITTLE_CUP_LEVEL : levelFor(facility);
  }

  function generatedTeamPool(facility, tier) {
    if (facility === 'little-cup') return speciesByOpponentTier.get('lc');
    return speciesByOpponentTier.get(opponentTierOrAll(tier));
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

  function hiddenPowerMoveInfo(pokemon) {
    const fromIvs = getHiddenPower(pokemon?.set?.ivs);
    const type = pokemon?.hpType || fromIvs.type;
    const power = pokemon?.hpPower || fromIvs.power;
    return { type, power, category: hiddenPowerCategory(type, gen) };
  }

  // `level`: the level every Pokémon must be (the facility's own unless a generated team says otherwise,
  // such as a Random Battles team dealt from the LC tier at level 5).
  function validateTeam(team, facility = 'tower', { level } = {}) {
    if (!Array.isArray(team) || team.length < 1 || team.length > 6) {
      return 'A team must contain between one and six Pokémon.';
    }
    if (facility === 'metronome' && team.length !== 6) {
      return 'Metronome Tower requires exactly six Pokémon.';
    }
    if (facility === 'draft' && team.length !== teamSizeFor('draft')) {
      return `Classic Tower requires exactly ${teamSizeFor('draft')} Pokémon.`;
    }

    const speciesSeen = new Set();
    for (const [index, set] of team.entries()) {
      const position = index + 1;
      const speciesId = Dex.toID(set?.species);
      if (!speciesById.has(speciesId)) return `Pokémon ${position} is not available in ${genName}.`;
      const speciesData = dex.species.get(speciesId);
      if (speciesData.battleOnly) return `${speciesData.name} only appears during battle.`;
      // Arceus-Fire and Arceus are one Pokémon for the species clause.
      const clauseId = gen >= 4 ? Dex.toID(speciesData.baseSpecies) : speciesId;
      if (speciesSeen.has(clauseId)) return 'A team cannot use the same species more than once.';
      speciesSeen.add(clauseId);
      if (facility === 'little-cup' && !isLittleCupEligible(speciesId)) {
        return `${speciesById.get(speciesId).name} is not eligible for Little Cup.`;
      }
      // Metronome Tower: fully evolved Pokémon, or Little Cup Pokémon when dealt from the LC tier (level 5).
      const littleCupMetronome = (level ?? levelFor(facility)) === LITTLE_CUP_LEVEL;
      if (facility === 'metronome' && littleCupMetronome && !isLittleCupEligible(speciesId)) {
        return `${speciesById.get(speciesId).name} is not eligible for Little Cup.`;
      }
      if (facility === 'metronome' && !littleCupMetronome && !fullyEvolvedSpecies.some(species => species.id === speciesId)) {
        return `${speciesById.get(speciesId).name} is not fully evolved for Metronome Tower.`;
      }
      const expectedLevel = level ?? levelFor(facility);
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
      const learnable = facility === 'metronome'
        ? null
        : new Set(getLearnsetMoves(speciesId, expectedLevel).map(move => move.id));
      const moveSeen = new Set();
      for (const moveName of set.moves) {
        const moveId = normalizedMoveId(moveName);
        if (learnable && !isLearnableMove(learnable, moveName)) {
          return `${speciesById.get(speciesId).name} cannot learn ${moveName} in ${genName}.`;
        }
        if (moveSeen.has(moveId)) {
          return moveId === 'hiddenpower'
            ? `${speciesById.get(speciesId).name} can only have one Hidden Power type, because the type comes from its IVs.`
            : `${speciesById.get(speciesId).name} cannot use the same move twice.`;
        }
        moveSeen.add(moveId);
      }

      const itemId = Dex.toID(set.item || '');
      if (itemId && !itemsById.has(itemId)) return `${set.item} is not a ${genName} item.`;
      if (facility === 'metronome' && itemId !== 'leppaberry') {
        return `${speciesById.get(speciesId).name} must hold a Leppa Berry in Metronome Tower.`;
      }
      // Giratina-Origin needs the Griseous Orb, Arceus-Fire the Flame Plate...
      const requiredItems = gen >= 4 ? requiredItemsOf(speciesData) : [];
      if (requiredItems.length && !requiredItems.map(Dex.toID).includes(itemId)) {
        return `${speciesData.name} must hold ${requiredItems.join(' or ')}.`;
      }
      const allowedAbilities = Object.values(speciesData.abilities)
        .filter(id => dex.abilities.get(id).gen <= gen)
        .map(Dex.toID);
      if (!allowedAbilities.includes(Dex.toID(set.ability))) {
        return `${speciesData.name} does not have that ${genName} ability.`;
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
    const validationErrors = facility === 'metronome' ? null : validateObtainable(team);
    return validationErrors?.[0] || null;
  }

  // The team as it enters battle: maximum friendship, and an Arceus holding a Plate (Gen 4+) or a
  // Genesect holding a Drive (Gen 5) battles as that item's forme, so its type, battle details and
  // sprite all agree.
  function prepareBattleTeam(team) {
    return team.map(set => {
      const prepared = { ...set, happiness: 255 };
      const species = dex.species.get(set.species);
      const forcedForme = gen >= 4 && !species.forme && ITEM_FORME_SPECIES.has(species.baseSpecies)
        ? dex.items.get(set.item || '').forcedForme : '';
      if (forcedForme && dex.species.get(forcedForme).baseSpecies === species.baseSpecies) prepared.species = forcedForme;
      return prepared;
    });
  }

  // `boostTypes`: the move types a type-boosting item may be for (default: every attack's type). Sets
  // built from scratch pass their main attack's type, so a Grass attacker never holds Metal Coat.
  function chooseRandomSetItem(species, moveNames, usedItems, { boostTypes = null } = {}) {
    const speciesData = dex.species.get(species.id);
    const requiredItems = gen >= 4 ? requiredItemsOf(speciesData) : [];
    if (requiredItems.length) return requiredItems[0];
    const moveData = moveNames.map(name => moveById.get(Dex.toID(name)) || dex.moves.get(name));
    const moveIds = new Set(moveData.map(move => move.id));
    const moveTypes = new Set(moveData.map(move => move.type.toLowerCase()));
    const physicalMoves = moveData.filter(move => move.category === 'Physical' && (move.basePower ?? move.power) > 0);
    const specialMoves = moveData.filter(move => move.category === 'Special' && (move.basePower ?? move.power) > 0);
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
      if (moveTypes.has(type) && (!boostTypes || boostTypes.includes(type))) boosters.forEach(itemId => itemIds.add(itemId));
    }
    if (physicalMoves.length === moveNames.length && physicalMoves.length >= 3) {
      itemIds.add('choiceband');
      if (gen >= 4) itemIds.add('choicescarf');
    }
    if (gen >= 4) {
      if (specialMoves.length === moveNames.length && specialMoves.length >= 3) {
        itemIds.add('choicespecs');
        itemIds.add('choicescarf');
      }
      if (physicalMoves.length + specialMoves.length >= 2) itemIds.add('lifeorb');
      const attackTypes = new Set([...physicalMoves, ...specialMoves].map(move => move.type));
      if (attackTypes.size >= 3) itemIds.add('expertbelt');
      if (species.types.includes('Poison')) itemIds.add('blacksludge');
      if (species.id === 'dialga') itemIds.add('adamantorb');
      if (species.id === 'palkia') itemIds.add('lustrousorb');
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

  // `tier`: one of opponentTiers ('all' by default); see generatedTeamPool.
  function createOpponentTeam(facility = 'tower', tier = 'all') {
    if (facility === 'metronome') return createMetronomeTeam(tier);
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const team = createOpponentTeamAttempt(facility, tier);
      if (!validateObtainable(team)) return team;
    }
    throw new Error(`Could not generate a legal ${genName} opponent team.`);
  }

  function createMetronomeTeam(tier = 'all') {
    // A Pokémon that must hold a particular item (Giratina-Origin) cannot hold the Leppa Berry.
    const pool = generatedTeamPool('metronome', tier).filter(species => !species.requiredItems);
    const level = generatedTeamLevel('metronome', tier);
    const team = [];
    while (team.length < 6) {
      if (!pool.length) throw new Error('Not enough eligible species for a Metronome team.');
      const [species] = pool.splice(Math.floor(Math.random() * pool.length), 1);
      team.push({
        name: '',
        species: species.name,
        ability: species.abilities[0],
        item: 'Leppa Berry',
        level,
        nature: pickRandom(neutralNatures),
        evs: Object.fromEntries(STAT_KEYS.map(stat => [stat, 0])),
        ivs: perfectIvs(),
        moves: ['Metronome'],
      });
    }
    return team;
  }

  function createOpponentTeamAttempt(facility = 'tower', tier = 'all') {
    const usedSpecies = new Set();
    const usedItems = new Set();
    const pool = [...generatedTeamPool(facility, tier)];
    const team = [];

    while (team.length < teamSizeFor(facility)) {
      if (!pool.length) throw new Error('Not enough eligible species have usable opponent sets.');
      const speciesIndex = Math.floor(Math.random() * pool.length);
      const [species] = pool.splice(speciesIndex, 1);
      const clauseId = gen >= 4 ? Dex.toID(dex.species.get(species.id).baseSpecies) : species.id;
      if (usedSpecies.has(clauseId)) continue;
      usedSpecies.add(clauseId);

      const level = generatedTeamLevel(facility, tier);
      const requireFourMoves = facility === 'randoms' || facility === 'draft';
      const set = createSmogonSet(species, level, requireFourMoves) ||
        createRandomBattleSet(species, usedItems, level, requireFourMoves) ||
        createGeneratedSet(species, usedItems, level);
      if (!set) continue;
      set.shiny = Boolean(set.shiny) || Math.random() < 1 / 4096;
      if (set.item) usedItems.add(Dex.toID(set.item));
      team.push(set);
    }
    return team;
  }

  function normalizeSetMoves(moveOptions, speciesId, level = levelFor('tower')) {
    if (!Array.isArray(moveOptions)) return null;
    const learnableIds = new Set(getLearnsetMoves(speciesId, level).map(move => move.id));
    const selected = [];
    const selectedIds = new Set();
    for (const moveOption of moveOptions) {
      const options = Array.isArray(moveOption) ? moveOption : [moveOption];
      // Never a repeat, and never a second move that makes the user faint (Explosion + Self-Destruct).
      const usable = options.filter(moveName =>
        typeof moveName === 'string' &&
        isLearnableMove(learnableIds, moveName) &&
        canJoinSet({ name: moveName }, selectedIds),
      );
      if (!usable.length) return null;
      const moveName = pickRandom(usable);
      selected.push(moveName);
      selectedIds.add(normalizedMoveId(moveName));
    }
    return selected.length > 0 && selected.length <= 4 ? selected : null;
  }

  // Attacks that only work in some situations, so a generated set never relies on them: Dream Eater
  // (a sleeping target), Focus Punch (not hit first), Last Resort (every other move used), Snore
  // (asleep), Spit Up (after Stockpile), Fake Out and Feint (the first turn out / a protecting foe),
  // Synchronoise (a foe sharing a type), Natural Gift and Fling (the item), Belch (a Berry eaten),
  // Uproar (locks the user in while doing little), Future Sight and Doom Desire (land two turns later).
  const SITUATIONAL_ATTACKS = new Set([
    ...BLACKLISTED_MOVES, 'focuspunch', 'lastresort', 'snore', 'spitup', 'fakeout', 'feint', 'synchronoise',
    'naturalgift', 'fling', 'belch', 'uproar', 'bide', 'futuresight', 'doomdesire',
  ]);

  function isOneTurnFillerMove(move) {
    const data = dex.moves.get(move.id);
    return !data.flags.charge && !data.flags.recharge && data.self?.volatileStatus !== 'mustrecharge' &&
      !SITUATIONAL_ATTACKS.has(data.id);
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

  // Explosion, Self-Destruct, Memento...: the user faints, so a set only ever wants one of them.
  function isSelfKoMove(move) {
    return Boolean(dex.moves.get(typeof move === 'string' ? move : move.name).selfdestruct);
  }
  // Whether a move can join a set that already has these (normalized) move ids: not a repeat, and not
  // a second move that makes the user faint.
  function canJoinSet(move, selectedIds) {
    if (selectedIds.has(normalizedMoveId(move.name))) return false;
    return !isSelfKoMove(move) || ![...selectedIds].some(isSelfKoMove);
  }

  // ---- Sets built from scratch (a Pokémon with no Smogon or random-battle set) -------------------
  // The moves, nature and EVs are chosen together so they agree: one attacking side (physical or
  // special) for the attacks, a status move that helps that kind of Pokémon, a nature that raises
  // what the set uses and lowers the attacking stat it never uses, and EVs to match.

  const ATTACK_STAT = { Physical: 'atk', Special: 'spa' };
  // Status moves worth a slot, beyond the self-boosting ones (decided by what they boost).
  const USEFUL_STATUS_MOVES = new Set([
    'toxic', 'thunderwave', 'willowisp', 'stunspore', 'glare', 'spore', 'sleeppowder', 'hypnosis', 'lovelykiss',
    'sing', 'grasswhistle', 'darkvoid', 'yawn', 'leechseed', 'painsplit', 'wish', 'rest', 'substitute', 'protect',
    'encore', 'taunt', 'haze', 'roar', 'whirlwind', 'spikes', 'toxicspikes', 'stealthrock', 'reflect',
    'lightscreen', 'healbell', 'aromatherapy',
  ]);

  function generatedStatusPriority(move) {
    const data = dex.moves.get(move.id);
    if (move.id === 'toxic') return 0;
    if (move.id === 'thunderwave') return 1;
    if (move.id === 'willowisp') return 2;
    // Rest without Sleep Talk only puts the user to sleep: the last resort among recovery moves.
    if (move.id === 'rest') return 6;
    if (data.flags.heal && data.target === 'self') return 3;
    if (['reflect', 'lightscreen'].includes(data.sideCondition)) return 4;
    return 5;
  }

  // Whether a status move suits a Pokémon that attacks on `side` ('Physical', 'Special', or null for a
  // Pokémon with almost no attacks). Self-boosting moves must raise what the set uses (Swords Dance is
  // no use to a special attacker), and never only evasion or accuracy; moves that only weaken the foe's
  // stats (Growl, Leer...) and other filler are left out.
  function statusMoveSuits(move, side) {
    const data = dex.moves.get(move.id);
    const boosts = data.target === 'self' ? (data.boosts || data.self?.boosts) : null;
    if (boosts && Object.values(boosts).some(value => value > 0)) {
      const raised = Object.keys(boosts).filter(stat => boosts[stat] > 0);
      const unusedAttack = side === 'Physical' ? 'spa' : 'atk';
      if (side && raised.includes(unusedAttack)) return false;
      if (!side && raised.some(stat => stat === 'atk' || stat === 'spa')) return false;
      return raised.some(stat => ['atk', 'spa', 'spe', 'def', 'spd'].includes(stat));
    }
    if (data.flags.heal && data.target === 'self') return true;
    return USEFUL_STATUS_MOVES.has(move.id);
  }

  // How hard an attack hits from this Pokémon: power x its attacking stat x accuracy, x1.5 for an
  // attack of its own type.
  const generatedDamageScore = (move, species) =>
    fillerDamageScore(move, species) * (species.types.includes(move.type) ? 1.5 : 1);

  // Which side the Pokémon attacks from. A Pokémon should hit with its own type when it can: if only
  // one side has a same-type attack (Hidden Power aside), that side is chosen unless the Pokémon's
  // attacking stat for it is much lower (under 80% of the other). Otherwise it is the side whose best
  // two attacks hit hardest, ties going to its higher attacking stat. Moves that make it faint do not
  // count (Explosion's power would make Gengar a physical attacker).
  function generatedAttackSide(species, attacks) {
    const usable = attacks.filter(move => !isSelfKoMove(move));
    const hasStab = category => usable.some(move => move.category === category &&
      species.types.includes(move.type) && hiddenPowerTypeOfMove(move.name) === undefined);
    const stat = category => species.baseStats[ATTACK_STAT[category]];
    const [physicalStab, specialStab] = [hasStab('Physical'), hasStab('Special')];
    if (physicalStab !== specialStab) {
      const stabSide = physicalStab ? 'Physical' : 'Special';
      const otherSide = physicalStab ? 'Special' : 'Physical';
      if (stat(stabSide) >= 0.8 * stat(otherSide)) return stabSide;
    }
    const strength = category => usable
      .filter(move => move.category === category)
      .map(move => generatedDamageScore(move, species))
      .sort((a, b) => b - a)
      .slice(0, 2)
      .reduce((total, score) => total + score, 0);
    const physical = strength('Physical');
    const special = strength('Special');
    if (physical !== special) return physical > special ? 'Physical' : 'Special';
    return species.baseStats.atk >= species.baseStats.spa ? 'Physical' : 'Special';
  }

  // Nature and EVs for a set built from scratch, from the moves it ended up with.
  //  - Attacker (two or more attacks): +Speed or +its attacking stat, -the attacking stat it does not
  //    use; 252 attacking stat / 252 Speed / 4 HP. A slow Pokémon (base Speed under 60) puts the Speed
  //    EVs into HP instead and always takes the +attack nature.
  //  - Mixed (attacks from both sides): +its main attacking stat, -Defense; the same EVs.
  //  - Support (at most one attack): 252 HP and 252 in its weaker defence, with a nature that raises
  //    that defence and lowers the attacking stat it does not use.
  function generatedNatureAndEvs(species, moves, side) {
    const attacks = moves.filter(move => fillerBasePower(move) > 0);
    const categories = new Set(attacks.map(move => move.category));
    const { baseStats } = species;
    if (attacks.length >= 2 && side) {
      const attackStat = ATTACK_STAT[side];
      const slow = baseStats.spe < 60;
      const evs = slow ? { hp: 252, [attackStat]: 252, def: 4 } : { hp: 4, [attackStat]: 252, spe: 252 };
      if (categories.size > 1) return { nature: side === 'Physical' ? 'Lonely' : 'Mild', evs };
      const natures = side === 'Physical' ? { speed: 'Jolly', power: 'Adamant' } : { speed: 'Timid', power: 'Modest' };
      return { nature: slow ? natures.power : pickRandom([natures.speed, natures.power]), evs };
    }
    const defence = baseStats.def <= baseStats.spd ? 'def' : 'spd';
    // Its one attack (if any) decides which attacking stat it can do without.
    const lowersAttack = attacks[0]?.category !== 'Physical';
    const nature = defence === 'def'
      ? (lowersAttack ? 'Bold' : 'Impish')
      : (lowersAttack ? 'Calm' : 'Careful');
    return { nature, evs: { hp: 252, [defence]: 252, [defence === 'def' ? 'spd' : 'def']: 4 } };
  }

  function createGeneratedSet(species, usedItems, level = levelFor('tower')) {
    const learnableMoves = getLearnsetMoves(species.id, level) || [];
    const availableMoves = learnableMoves.filter(isOneTurnFillerMove);
    const attacks = availableMoves.filter(move => fillerBasePower(move) > 0);
    const side = generatedAttackSide(species, attacks);
    const sideAttacks = attacks.filter(move => move.category === side);
    const offSideAttacks = attacks.filter(move => move.category !== side);
    const statusMoves = availableMoves
      .filter(move => move.category === 'Status' && statusMoveSuits(move, sideAttacks.length >= 2 ? side : null))
      .sort((a, b) => generatedStatusPriority(a) - generatedStatusPriority(b));

    const chosen = [];
    const selectedIds = new Set();
    const coveredTypes = new Set();
    // Some moves only come from breeding or events, and not every combination of them is legal (Pidgeot
    // cannot have both Brave Bird and Double-Edge; Heatran's Eruption is an event move that also fixes
    // its nature). Each move is checked with the ones already chosen, using a neutral nature, so the
    // set never needs a move combination or nature it cannot have.
    const legalityCache = new Map();
    const requiredItem = gen >= 4 ? (requiredItemsOf(dex.species.get(species.id))[0] || '') : '';
    const legalWith = move => {
      const moveNames = [...chosen, move].map(entry =>
        hiddenPowerTypeOfMove(entry.name) === undefined ? entry.name : 'Hidden Power');
      const key = moveNames.map(Dex.toID).sort().join(',');
      if (!legalityCache.has(key)) {
        legalityCache.set(key, !validateObtainable([{
          name: '', species: species.name, ability: species.abilities[0], item: requiredItem, level,
          nature: 'Serious', evs: {}, ivs: perfectIvs(), moves: moveNames,
        }]));
      }
      return legalityCache.get(key);
    };
    const fits = move => Boolean(move) && canJoinSet(move, selectedIds) && legalWith(move);
    const addMove = move => {
      if (!fits(move)) return false;
      chosen.push(move);
      selectedIds.add(normalizedMoveId(move.name));
      if (fillerBasePower(move) > 0) coveredTypes.add(move.type);
      return true;
    };
    // Strongest first; equally strong attacks (the Hidden Power types) in a random order.
    const byDamage = list => list
      .filter(move => fillerBasePower(move) > 0)
      .map(move => ({ move, tiebreak: Math.random() }))
      .sort((a, b) => generatedDamageScore(b.move, species) - generatedDamageScore(a.move, species) || a.tiebreak - b.tiebreak)
      .map(({ move }) => move);
    const isHiddenPower = move => hiddenPowerTypeOfMove(move.name) !== undefined;
    // Coverage value: how many of the types that resist everything the set already hits with (Fire,
    // Steel, Flying... against a Grass attacker) this attack hits super effectively.
    const coverageValue = move => types.filter(defending =>
      [...coveredTypes].every(attacking => typeChart[attacking][defending] < 1) &&
      typeChart[move.type][defending] > 1).length;
    // The attack that fits and covers something: it hits a type that resists the set so far super
    // effectively. Best coverage first, then the strongest. Weak attacks (under 60 power, such as
    // Mud-Slap) and attacks that only add a type nothing resists the set for (Round on a Grass
    // attacker) are not coverage: a status move comes before them.
    const newCoverage = list => {
      const ranked = byDamage(list.filter(move => !coveredTypes.has(move.type) && fillerBasePower(move) >= 60));
      return ranked
        .map((move, rank) => ({ move, rank, value: coverageValue(move) }))
        .filter(({ value }) => value > 0)
        .sort((a, b) => b.value - a.value || a.rank - b.rank)
        .map(({ move }) => move)
        .find(fits);
    };

    // 1. The main attack: its strongest same-type attack from its attacking side, keeping Hidden Power
    //    for coverage when it has another (never a move that makes it faint: Explosion is Normal-type
    //    STAB); else its strongest attack from that side.
    const reliable = sideAttacks.filter(move => !isSelfKoMove(move));
    const stab = reliable.filter(move => species.types.includes(move.type));
    const mainAttack = byDamage(stab.filter(move => !isHiddenPower(move))).find(fits) ||
      byDamage(stab).find(fits) || byDamage(reliable).find(fits);
    addMove(mainAttack);
    // 2. One status move that suits it.
    addMove(statusMoves.find(fits));
    // 3. Up to three attacks from its side, each of a new type: real coverage first, else the strongest
    //    attack of a type it does not hit with yet (60 power or more). Then status moves; then more
    //    attacks from its side (types it already hits); and only then attacks from the other side, new
    //    types first (a Pokémon with too few attacks of its own kind).
    const attackCount = () => chosen.filter(move => fillerBasePower(move) > 0).length;
    const newType = list => byDamage(list.filter(move => !coveredTypes.has(move.type) && fillerBasePower(move) >= 60)).find(fits);
    while (chosen.length < 4 && attackCount() < 3 && addMove(newCoverage(sideAttacks) || newType(sideAttacks)));
    while (chosen.length < 4 && addMove(statusMoves.find(fits)));
    while (chosen.length < 4 && addMove(byDamage(sideAttacks).find(fits)));
    while (chosen.length < 4 && addMove(newCoverage(offSideAttacks) || byDamage(offSideAttacks).find(fits)));
    // 4. A Pokémon that knows almost nothing (Magikarp, Caterpie...) takes whatever else it can learn.
    for (const move of availableMoves) {
      if (chosen.length === 4) break;
      addMove(move);
    }
    if (!chosen.length) return null;

    const moveNames = chosen.map(move => move.name);
    const { nature, evs } = generatedNatureAndEvs(species, chosen, sideAttacks.length ? side : null);
    const set = {
      name: '',
      species: species.name,
      ability: species.abilities[0],
      // A type-boosting item only for the main attack.
      item: chooseRandomSetItem(species, moveNames, usedItems, { boostTypes: mainAttack ? [mainAttack.type.toLowerCase()] : [] }),
      level,
      nature,
      evs,
      ivs: perfectIvs(),
      moves: moveNames,
    };
    if (!applyHiddenPowerToSet(set, { speciesTypes: species.types, randomizeGeneric: true })) return null;
    if (!validateObtainable([set])) return set;
    // A Pokémon only obtainable from level 100 events (Gen 4 Arceus) can only gain EVs from vitamins:
    // at most 100 in a stat, in steps of 10. The same spread, cut down to that, is tried before giving up.
    set.evs = Object.fromEntries(Object.entries(set.evs).map(([stat, value]) => [stat, Math.min(100, value - (value % 10))]));
    return validateObtainable([set]) ? null : set;
  }

  function chooseFillerMove(set, species, level) {
    const learnableMoves = getLearnsetMoves(species.id, level) || [];
    const selectedIds = new Set(set.moves.map(normalizedMoveId));
    const available = learnableMoves.filter(move => canJoinSet(move, selectedIds) && isOneTurnFillerMove(move));
    const attackCategory = species.baseStats.atk >= species.baseStats.spa ? 'Physical' : 'Special';
    const stabMoves = learnableMoves.filter(move => species.types.includes(move.type) && !isSelfKoMove(move));
    const bestStab = strongestFillerMove(
      stabMoves.filter(move => move.category === attackCategory),
      species,
    ) || strongestFillerMove(stabMoves, species);
    if (bestStab && canJoinSet(bestStab, selectedIds)) return bestStab.name;

    const statusMove = pickRandom(available.filter(move => move.category === 'Status'));
    if (statusMove) return statusMove.name;

    const spreadMove = strongestFillerMove(
      available.filter(move => ['allAdjacent', 'allAdjacentFoes'].includes(move.target)),
      species,
    );
    if (spreadMove) return spreadMove.name;

    return strongestFillerMove(available, species)?.name || null;
  }

  function fillRandomSetMoves(set, species, level = levelFor('tower')) {
    if (!Array.isArray(set.moves)) return false;
    while (set.moves.length < 4) {
      const move = chooseFillerMove(set, species, level);
      if (!move) return false;
      set.moves.push(move);
    }
    return set.moves.length === 4;
  }

  function normalizeOpponentSet(species, sourceSet, level = levelFor('tower'), requireFourMoves = false) {
    const set = {
      name: '',
      species: species.name,
      ability: chooseOption(sourceSet.ability) || species.abilities[0],
      item: chooseOption(sourceSet.item) || '',
      level,
      nature: chooseOption(sourceSet.nature) || 'Serious',
      evs: chooseOption(sourceSet.evs) || {},
      ivs: { ...perfectIvs(), ...(sourceSet.ivs || {}) },
      moves: normalizeSetMoves(sourceSet.moves, species.id, level),
    };
    if (!set.moves || !set.ivs || Array.isArray(set.ivs)) return null;
    // Sets from other generations' data could name an item or ability this generation lacks.
    if (set.item && !itemsById.has(Dex.toID(set.item))) set.item = '';
    if (!species.abilities.map(Dex.toID).includes(Dex.toID(set.ability))) set.ability = species.abilities[0];
    if (gen >= 4 && species.requiredItems && !species.requiredItems.map(Dex.toID).includes(Dex.toID(set.item))) {
      set.item = species.requiredItems[0];
    }
    if (requireFourMoves && !fillRandomSetMoves(set, species, level)) return null;
    // Resolve Hidden Power: concrete type name + IVs that actually produce it.
    if (!applyHiddenPowerToSet(set, { speciesTypes: species.types })) return null;
    if (Object.values(set.evs).some(value => !Number.isInteger(value) || value < 0 || value > MAX_STAT_EV)) return null;
    const problems = validateObtainable([set]); // includes the 510 EV limit
    if (!problems) return set;
    // Moves from a shiny-only event (Gen 4 Raikou's and Entei's Extreme Speed): the set is legal,
    // and Showdown accepts it, when the Pokémon is shiny.
    if (problems.some(problem => problem.includes('must be shiny'))) {
      set.shiny = true;
      if (!validateObtainable([set])) return set;
    }
    return null;
  }

  function getSmogonSetOptions(species) {
    const speciesSets = smogonSetsBySpecies.get(species.id);
    if (!speciesSets || typeof speciesSets !== 'object') return [];
    return Object.values(speciesSets)
      .filter(tierSets => tierSets && typeof tierSets === 'object')
      .flatMap(tierSets => Object.values(tierSets))
      .filter(set => set && typeof set === 'object' && Array.isArray(set.moves));
  }

  // A Smogon set lists options (moves, items, natures, spreads) and some combinations of them are
  // illegal (two event moves from different events, ...). Each pick tries random combinations until
  // Showdown's validator accepts one; a set with no legal combination found is not used.
  const SMOGON_SET_ATTEMPTS = 24;
  function resolveSmogonSet(species, sourceSet, level, requireFourMoves) {
    for (let attempt = 0; attempt < SMOGON_SET_ATTEMPTS; attempt += 1) {
      const set = normalizeOpponentSet(species, sourceSet, level, requireFourMoves);
      // A copy: the battle and the page may change the set they are given.
      if (set) return JSON.parse(JSON.stringify(set));
    }
    return null;
  }

  function createSmogonSet(species, level = levelFor('tower'), requireFourMoves = false) {
    const cacheKey = `${species.id}:${level}:${requireFourMoves}`;
    if (!usableSmogonSetsCache.has(cacheKey)) {
      usableSmogonSetsCache.set(cacheKey, getSmogonSetOptions(species)
        .filter(sourceSet => resolveSmogonSet(species, sourceSet, level, requireFourMoves)));
    }
    const sources = [...usableSmogonSetsCache.get(cacheKey)];
    while (sources.length) {
      const [sourceSet] = sources.splice(Math.floor(Math.random() * sources.length), 1);
      const set = resolveSmogonSet(species, sourceSet, level, requireFourMoves);
      if (set) return set;
    }
    return null;
  }

  function createRandomBattleSet(species, usedItems, level = levelFor('tower'), requireFourMoves = false) {
    const randomSpecies = randomBattleSets[species.id];
    const learnableIds = new Set(getLearnsetMoves(species.id, level).map(move => move.id));
    const options = (randomSpecies?.sets || [])
      .map(randomSet => {
        const moveNames = [...new Set((randomSet.movepool || [])
          .filter(moveId => isLearnableMove(learnableIds, moveId))
          .map(moveId => moveNameFromId(moveId))
          .filter(Boolean))];
        if (!moveNames.length) return null;
        const selectedMoves = [];
        // Only one Hidden Power type per Pokémon (its IVs can only make one).
        const distinctMoves = new Set(moveNames.map(normalizedMoveId)).size;
        while (selectedMoves.length < Math.min(4, distinctMoves)) {
          const chosenIds = new Set(selectedMoves.map(normalizedMoveId));
          const candidates = moveNames.filter(candidate => canJoinSet({ name: candidate }, chosenIds));
          if (!candidates.length) break;
          selectedMoves.push(pickRandom(candidates));
        }
        const item = chooseRandomSetItem(species, selectedMoves, usedItems);
        const ability = chooseOption(randomSet.abilities);
        const set = {
          name: '',
          species: species.name,
          ability: species.abilities.map(Dex.toID).includes(Dex.toID(ability)) ? ability : species.abilities[0],
          item,
          level,
          nature: 'Serious',
          evs: { hp: 84, atk: 84, def: 84, spa: 84, spd: 84, spe: 84 },
          ivs: perfectIvs(),
          moves: selectedMoves,
        };
        if (requireFourMoves && !fillRandomSetMoves(set, species, level)) return null;
        if (!applyHiddenPowerToSet(set, { speciesTypes: species.types, randomizeGeneric: true })) return null;
        return validateObtainable([set]) ? null : set;
      })
      .filter(Boolean);
    return options.length ? pickRandom(options) : null;
  }

  // Likely sets for a species the player has shown, for the trainer AI that only knows what was
  // revealed (ai/revealed-info.js): what a player of that facility would plausibly bring, from the
  // same sources the opponent sets use (Smogon sets, then random-battle sets, then a generated set).
  // At most `limit` sets; [] when the species is unknown to this generation's Pokédex.
  // `level`: the level the player's team plays at (the facility's by default).
  function candidateSetsFor(speciesId, facility = 'tower', limit = 8, level = levelFor(facility)) {
    const species = speciesById.get(Dex.toID(speciesId));
    if (!species) return [];
    if (facility === 'metronome') {
      return [{
        name: '', species: species.name, ability: species.abilities[0], item: 'Leppa Berry', level,
        nature: 'Serious', evs: Object.fromEntries(STAT_KEYS.map(stat => [stat, 0])), ivs: perfectIvs(), moves: ['Metronome'],
      }];
    }
    const requireFourMoves = facility === 'randoms' || facility === 'draft';
    const sets = [];
    for (const sourceSet of getSmogonSetOptions(species)) {
      if (sets.length >= limit) break;
      const set = resolveSmogonSet(species, sourceSet, level, requireFourMoves);
      if (set) sets.push(set);
    }
    for (let attempt = 0; sets.length < Math.min(limit, 3) && attempt < 3; attempt += 1) {
      const set = createRandomBattleSet(species, new Set(), level, requireFourMoves);
      if (set) sets.push(set);
    }
    if (!sets.length) {
      const set = createGeneratedSet(species, new Set(), level);
      if (set) sets.push(set);
    }
    return sets;
  }

  function speciesIdsForMove(moveId, level = levelFor('tower')) {
    const cacheKey = `${moveId}:${level}`;
    if (!speciesByMoveCache.has(cacheKey)) {
      speciesByMoveCache.set(cacheKey, speciesList
        .filter(species => getLearnsetMoves(species.id, level)?.some(move => move.id === moveId))
        .map(species => species.id));
    }
    return speciesByMoveCache.get(cacheKey);
  }

  return {
    gen,
    info,
    genName,
    dex,
    formatId: battleFormatId,
    speciesById,
    moveById,
    dexPayload: {
      gen, species: speciesList, items: teamBuilderItems, abilities, moves, natures: builderNatures, types, typeChart,
      opponentTiers,
    },
    opponentTiers,
    opponentTierOrAll,
    generatedTeamLevel,
    getLearnsetMoves,
    speciesIdsForMove,
    validateTeam,
    prepareBattleTeam,
    createOpponentTeam,
    candidateSetsFor,
    hiddenPowerMoveInfo,
  };
}
