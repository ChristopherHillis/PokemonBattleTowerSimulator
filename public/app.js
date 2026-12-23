import { playShowdownMove, playShowdownPrepare, playShowdownStatus, positionSideWalls, renderSideWalls } from './showdown-animations.js?v=0.4.9';
// Facilities, stats, Hidden Power, hazards, volatile effects and sprite names live in ONE module that the
// server also imports, so the page and the server can never disagree.
import {
  BATTLE_LEVELS, FACILITIES, FACILITY_INFO, FIELD_EFFECTS, HP_TYPE_ORDER, MAX_IV, STAGE_STATS, STATS,
  STAT_KEYS, effectId, effectName, facilityOrDefault, getHiddenPower, hiddenPowerIvsFor, isGeneratedTeamFacility,
  hiddenPowerTypeOfMove, levelFor, perfectIvs, spriteSources, statFloatLabel, statName, VOLATILE_EFFECTS, isVolatileActive, volatileChange, volatileChip, batonPassVolatiles,
  VOLATILE_IDS, moveDisplayName, MAX_STAT_EV, MAX_TOTAL_EV, BUILDER_EV_TOTAL, gen3Stat, modifiedSpeed, speedRange,
  GENERATION_INFO, generationOrDefault,
} from './battle-data.js?v=15';

const TYPE_COLORS = {
  Normal: '#a9a58f', Fire: '#f08c62', Water: '#6caee9', Electric: '#e5c650',
  Grass: '#83bd72', Ice: '#80c9d2', Fighting: '#df7968', Poison: '#b578c3',
  Ground: '#d2ad69', Flying: '#9da9e6', Psychic: '#e077a8', Bug: '#a9ba57',
  Rock: '#b9a265', Ghost: '#8879c5', Dragon: '#7965dc', Dark: '#8e8179',
  Steel: '#8da6b6',
};
const ITEM_ICON_OVERRIDES = {
  berry: '0',
  berserkgene: '0',
  blackglasses: 'blackglasses',
  bitterberry: '0',
  brightpowder: 'brightpowder',
  burntberry: '0',
  deepseascale: 'deepseascale',
  deepseatooth: 'deepseatooth',
  goldberry: '0',
  iceberry: '0',
  mail: 'air-mail', // no plain Mail icon; Air Mail is a Gen 4 Mail
  miracleberry: '0',
  mintberry: '0',
  mysteryberry: '0',
  nevermeltice: 'nevermeltice',
  pinkbow: '0',
  polkadotbow: '0',
  przcureberry: '0',
  psncureberry: '0',
  silverpowder: 'silverpowder',
  thunderstone: 'thunderstone',
  twistedspoon: 'twistedspoon',
};
const BATTLE_BACKGROUNDS = [
  'bg-aquacordetown.jpg', 'bg-aquacordetown.png', 'bg-beach.jpg', 'bg-city.jpg',
  'bg-dampcave.jpg', 'bg-darkbeach.jpg', 'bg-darkcity.jpg', 'bg-darkmeadow.jpg',
  'bg-deepsea.jpg', 'bg-desert.jpg', 'bg-earthycave.jpg', 'bg-elite4drake.jpg',
  'bg-elite4drake.png', 'bg-forest.jpg', 'bg-icecave.jpg', 'bg-leaderwallace.jpg',
  'bg-leaderwallace.png', 'bg-library.jpg', 'bg-library.png', 'bg-meadow.jpg',
  'bg-orasdesert.jpg', 'bg-orassea.jpg', 'bg-orassea.png', 'bg-skypillar.jpg',
];
let lastBattleBackground = '';
const BATTLE_THEMES = [
  'bw2-homika-dogars.ogg', 'bw2-kanto-gym-leader.ogg', 'bw2-rival.ogg',
  'bw-rival.ogg', 'bw-subway-trainer.ogg', 'bw-trainer.ogg',
  'colosseum-miror-b.ogg', 'dpp-rival.ogg', 'dpp-trainer.ogg',
  'hgss-johto-trainer.ogg', 'hgss-kanto-trainer.ogg', 'oras-rival.ogg',
  'oras-trainer.ogg', 'sm-rival.ogg', 'sm-trainer.ogg', 'spl-elite4.ogg',
  'xd-miror-b.ogg', 'xy-rival.ogg', 'xy-trainer.ogg',
];
// The default Singles team of each generation's team builder.
const SAMPLE_TEAMS = {
  3: [
  { species: 'Swampert', item: 'Leftovers', ability: 'Torrent', nature: 'Adamant', moves: ['Surf', 'Earthquake', 'Ice Beam', 'Protect'], evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 } },
  { species: 'Salamence', item: 'Choice Band', ability: 'Intimidate', nature: 'Adamant', moves: ['Dragon Claw', 'Earthquake', 'Rock Slide', 'Flamethrower'], evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 } },
  { species: 'Metagross', item: 'Lum Berry', ability: 'Clear Body', nature: 'Adamant', moves: ['Meteor Mash', 'Earthquake', 'Shadow Ball', 'Rock Slide'], evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 } },
  { species: 'Starmie', item: 'Leftovers', ability: 'Natural Cure', nature: 'Timid', moves: ['Surf', 'Ice Beam', 'Thunderbolt', 'Recover'], evs: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 } },
  { species: 'Snorlax', item: 'Leftovers', ability: 'Thick Fat', nature: 'Adamant', moves: ['Return', 'Earthquake', 'Shadow Ball', 'Rest'], evs: { hp: 252, atk: 252, def: 0, spa: 0, spd: 4, spe: 0 } },
  { species: 'Gengar', item: 'Spell Tag', ability: 'Levitate', nature: 'Timid', moves: ['Shadow Ball', 'Thunderbolt', 'Ice Punch', 'Giga Drain'], evs: { hp: 6, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 } },
  ],
  4: [
    { species: 'Garchomp', item: 'Choice Scarf', ability: 'Sand Veil', nature: 'Jolly', moves: ['Dragon Claw', 'Earthquake', 'Stone Edge', 'Fire Fang'], evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 } },
    { species: 'Metagross', item: 'Leftovers', ability: 'Clear Body', nature: 'Adamant', moves: ['Meteor Mash', 'Earthquake', 'Bullet Punch', 'Explosion'], evs: { hp: 252, atk: 252, def: 0, spa: 0, spd: 4, spe: 0 } },
    { species: 'Infernape', item: 'Life Orb', ability: 'Blaze', nature: 'Naive', moves: ['Close Combat', 'Fire Blast', 'Mach Punch', 'Grass Knot'], evs: { hp: 0, atk: 252, def: 0, spa: 4, spd: 0, spe: 252 } },
    { species: 'Rotom-Wash', item: 'Leftovers', ability: 'Levitate', nature: 'Modest', moves: ['Hydro Pump', 'Thunderbolt', 'Will-O-Wisp', 'Shadow Ball'], evs: { hp: 252, atk: 0, def: 0, spa: 252, spd: 0, spe: 4 } },
    { species: 'Togekiss', item: 'Leftovers', ability: 'Serene Grace', nature: 'Calm', moves: ['Air Slash', 'Aura Sphere', 'Thunder Wave', 'Roost'], evs: { hp: 252, atk: 0, def: 4, spa: 0, spd: 252, spe: 0 } },
    { species: 'Gyarados', item: 'Life Orb', ability: 'Intimidate', nature: 'Adamant', moves: ['Waterfall', 'Earthquake', 'Dragon Dance', 'Stone Edge'], evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 } },
  ],
  5: [
    { species: 'Tyranitar', item: 'Choice Band', ability: 'Sand Stream', nature: 'Adamant', moves: ['Stone Edge', 'Crunch', 'Pursuit', 'Superpower'], evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 } },
    { species: 'Excadrill', item: 'Leftovers', ability: 'Sand Rush', nature: 'Jolly', moves: ['Swords Dance', 'Earthquake', 'Rock Slide', 'Rapid Spin'], evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 } },
    { species: 'Ferrothorn', item: 'Leftovers', ability: 'Iron Barbs', nature: 'Relaxed', moves: ['Stealth Rock', 'Leech Seed', 'Power Whip', 'Gyro Ball'], evs: { hp: 252, atk: 0, def: 88, spa: 0, spd: 168, spe: 0 } },
    { species: 'Latios', item: 'Choice Specs', ability: 'Levitate', nature: 'Timid', moves: ['Draco Meteor', 'Surf', 'Psyshock', 'Trick'], evs: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 } },
    { species: 'Volcarona', item: 'Lum Berry', ability: 'Flame Body', nature: 'Timid', moves: ['Quiver Dance', 'Fiery Dance', 'Bug Buzz', 'Giga Drain'], evs: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 } },
    { species: 'Rotom-Wash', item: 'Leftovers', ability: 'Levitate', nature: 'Bold', moves: ['Hydro Pump', 'Volt Switch', 'Will-O-Wisp', 'Pain Split'], evs: { hp: 252, atk: 0, def: 216, spa: 0, spd: 0, spe: 40 } },
  ],
};
const sampleTeamFor = gen => SAMPLE_TEAMS[gen].map(set => ({
  ...set,
  name: '',
  level: levelFor('tower'),
  ivs: perfectIvs(),
}));

// Volume (0-100) until the player changes it in Settings; the choice is then saved in the browser.
const DEFAULT_VOLUME = 25;

function savedSfxVolume() {
  try {
    const stored = localStorage.getItem('tower-sfx-volume');
    if (stored === null) return DEFAULT_VOLUME;
    const saved = Number(stored);
    return Number.isFinite(saved) ? Math.min(100, Math.max(0, saved)) : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

function savedMusicVolume() {
  try {
    const stored = localStorage.getItem('tower-music-volume');
    if (stored === null) return DEFAULT_VOLUME;
    const saved = Number(stored);
    return Number.isFinite(saved) ? Math.min(100, Math.max(0, saved)) : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

// What the trainer AI knows about the player's team (Settings > Trainer AI), sent with each new
// battle: 'full' (the whole team, as the cartridge's tower trainers did) or 'revealed' (only what
// the player has shown in battle; the server guesses the rest).
const AI_KNOWLEDGE_KEY = 'tower-ai-knowledge';
const AI_KNOWLEDGE_OPTIONS = ['full', 'revealed'];

function savedAiKnowledge() {
  try {
    const stored = localStorage.getItem(AI_KNOWLEDGE_KEY);
    return AI_KNOWLEDGE_OPTIONS.includes(stored) ? stored : 'full';
  } catch {
    return 'full';
  }
}

// Which tier the trainer's Pokémon come from (the Pokémon tier choice beside the start button), sent
// with each new battle.
// It never limits the player's own team, except in Random Battles where both teams are generated.
// Each generation lists the tiers it has (/api/dex's opponentTiers); a saved tier the current
// generation lacks (Gen 4 has no RU) is sent as 'all'.
const OPPONENT_TIER_KEY = 'tower-opponent-tier';

function savedOpponentTier() {
  try {
    return localStorage.getItem(OPPONENT_TIER_KEY) || 'all';
  } catch {
    return 'all';
  }
}

// ---- Saves: one independent slot per generation and facility -----------------------
// Each slot holds that facility's last completed-battle checkpoint and run history. Generation 3
// keeps the keys it always used; later generations add their own prefix ('tower-g4-...').
const SAVE_VERSION = 2;
const MAX_HISTORY = 50;

const genPrefix = gen => (gen === 3 ? 'tower' : `tower-g${gen}`);
const saveKey = (facility, gen) => `${genPrefix(gen)}-save-v${SAVE_VERSION}-${facility}`;
const TEAM_COUNT = 4;
const MAX_TEAM_SIZE = 6;
const teamBankKey = (facility, gen) => `${genPrefix(gen)}-teams-v1-${facility}`;
const facilityKey = gen => `${genPrefix(gen)}-facility`;
const GENERATION_KEY = 'tower-generation';

function readStoredJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function newSave(facility, gen) {
  return { version: SAVE_VERSION, gen, facility, floor: 1, team: null, runActive: false, history: [], updatedAt: null };
}

function sanitizeSave(raw, facility, gen) {
  const save = newSave(facility, gen);
  if (!raw || typeof raw !== 'object') return save;
  const floor = Math.floor(Number(raw.floor));
  save.floor = Number.isFinite(floor) && floor >= 1 ? floor : 1;
  // A team saved before the Singles / Randoms / Metronome towers moved from level 50 to level 100
  // battles at the facility's level (anything legal at level 50 is legal at level 100).
  save.team = Array.isArray(raw.team) && raw.team.length
    ? raw.team.map(set => (set && typeof set === 'object' ? { ...set, level: levelFor(facility) } : set))
    : null;
  // Older saves wrote a checkpoint when battle started; treat that as resumable.
  save.runActive = raw.runActive === true || raw.battleInProgress === true;
  save.history = Array.isArray(raw.history) ? raw.history.slice(0, MAX_HISTORY) : [];
  save.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : null;
  return save;
}

// First run after this update: build the slot from the old per-facility keys.
function migrateLegacySave(facility, gen) {
  if (gen !== 3) return newSave(facility, gen);
  const streak = Number(localStorage.getItem(`tower-streak-${facility}`) ??
    (facility === 'tower' ? localStorage.getItem('tower-streak') : null));
  const team = readStoredJson(`tower-team-${facility}`) ??
    (facility === 'tower' ? readStoredJson('tower-team') : null);
  return sanitizeSave({
    floor: (Number.isFinite(streak) ? Math.max(0, Math.floor(streak)) : 0) + 1,
    team,
    runActive: Number.isFinite(streak) && streak > 0,
    history: readStoredJson(`tower-history-${facility}`),
  }, facility, gen);
}

function loadSave(facility, gen) {
  const stored = readStoredJson(saveKey(facility, gen));
  return stored?.version === SAVE_VERSION ? sanitizeSave(stored, facility, gen) : migrateLegacySave(facility, gen);
}

function loadTeamBank(facility, initialTeam, gen) {
  const stored = readStoredJson(teamBankKey(facility, gen));
  const hasSavedBank = [1, 2].includes(stored?.version) && Array.isArray(stored.teams);
  const teams = Array.from({ length: TEAM_COUNT }, (_, index) => {
    const savedTeam = hasSavedBank ? stored.teams[index] : null;
    const team = Array.isArray(savedTeam) ? savedTeam.slice(0, MAX_TEAM_SIZE) : initialTeam;
    return ensureTeamDefaults(clone(team));
  });
  const names = Array.from({ length: TEAM_COUNT }, (_, index) => {
    const name = Array.isArray(stored?.names) ? stored.names[index] : '';
    return typeof name === 'string' ? name.slice(0, 24) : '';
  });
  const selected = Number.isInteger(stored?.selected) && stored.selected >= 0 && stored.selected < TEAM_COUNT
    ? stored.selected
    : 0;
  return { selected, teams, names };
}

// Generation 3 unless the player last chose another; each generation remembers its own facility.
const initialGeneration = generationOrDefault(localStorage.getItem(GENERATION_KEY));
const savedFacilityFor = gen => {
  const saved = localStorage.getItem(facilityKey(gen));
  return FACILITIES.includes(saved) ? saved : 'tower';
};
const initialFacility = savedFacilityFor(initialGeneration);

const state = {
  gen: initialGeneration,
  dexByGen: new Map(),
  dex: null,
  speciesById: new Map(),
  movesById: new Map(),
  learnsets: new Map(),
  speciesByMove: new Map(),
  speciesFilterRequest: 0,
  speciesFilters: [], // [{ kind: 'type' | 'move' | 'ability', id, name }]
  speciesFilterCatalog: null,
  team: [],
  teamBank: null,
  selectedTeam: 0,
  teamTextVisible: false,
  facility: initialFacility,
  selected: 0,
  battle: null,
  currentLogSide: null,
  hpByActive: new Map(),
  save: loadSave(initialFacility, initialGeneration),
  battleFloor: null,
  sfxVolume: savedSfxVolume(),
  musicVolume: savedMusicVolume(),
  aiKnowledge: savedAiKnowledge(),
  opponentTier: savedOpponentTier(),
  battleMusic: null,
  busy: false,
  cryWarningShown: false,
};

const $ = selector => document.querySelector(selector);
const rosterList = $('#roster-list');
const toast = $('#toast');
let teamTextRefreshTimeout = null;
let teamTextRefreshRevision = 0;

// Every request names the generation it is for (a battle already knows its own).
async function api(url, options = {}, gen = state.gen) {
  const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}gen=${gen}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || `Request failed (${response.status}).`);
    error.body = result;
    throw error;
  }
  return result;
}

function refreshTeamText() {
  clearTimeout(teamTextRefreshTimeout);
  const revision = ++teamTextRefreshRevision;
  $('#team-text-status').textContent = '';
  $('#team-text-status').classList.remove('error');
  teamTextRefreshTimeout = setTimeout(async () => {
    try {
      const { text } = await api('/api/team-export', {
        method: 'POST',
        body: JSON.stringify({ team: state.team }),
      });
      if (revision !== teamTextRefreshRevision) return;
      $('#team-text').value = text;
    } catch (error) {
      if (revision !== teamTextRefreshRevision) return;
      $('#team-text-status').textContent = `Could not update team text: ${error.message}`;
      $('#team-text-status').classList.add('error');
    }
  }, 100);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function titleCase(value) {
  return value ? value.replace(/\b\w/g, letter => letter.toUpperCase()) : '';
}

function getSpecies(set) {
  return state.speciesById.get(toId(set?.species));
}

function toId(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Every URL worth trying for a Pokémon's sprite, best first (see spriteSources in battle-data.js).
const spriteUrls = (pokemon, isBack = false) => spriteSources(pokemon.species || pokemon.name, { shiny: pokemon.shiny, isBack });

function setPokemonSprite(image, pokemon, isBack = false) {
  const sources = spriteUrls(pokemon, isBack);
  image.dataset.spriteSources = JSON.stringify(sources);
  image.dataset.spriteSourceIndex = '0';
  image.dataset.spriteSpecies = toId(pokemon.species || pokemon.name);
  image.dataset.spriteNum = String(pokemon.num);
  image.dataset.spriteBack = String(isBack);
  image.dataset.spriteShiny = String(Boolean(pokemon.shiny));
  image.hidden = false;
  image.src = sources[0];
  image.onerror = () => {
    const sourceIndex = Number(image.dataset.spriteSourceIndex || 0) + 1;
    if (sourceIndex < sources.length) {
      image.dataset.spriteSourceIndex = String(sourceIndex);
      image.src = sources[sourceIndex];
      return;
    }
    image.hidden = true;
  };
}

function setPartySprite(image, pokemon) {
  const sources = spriteUrls(pokemon);
  let index = 0;
  image.src = sources[0];
  image.onerror = () => {
    index += 1;
    if (index < sources.length) image.src = sources[index];
    else image.onerror = null;
  };
}

function setSfxVolume(volume) {
  state.sfxVolume = Math.min(100, Math.max(0, Number(volume) || 0));
  $('#sfx-volume').value = String(state.sfxVolume);
  $('#sfx-volume-value').value = `${state.sfxVolume}%`;
  $('#sfx-volume-value').textContent = `${state.sfxVolume}%`;
  try {
    localStorage.setItem('tower-sfx-volume', String(state.sfxVolume));
  } catch {
    showToast('Your browser could not save the sound setting.');
  }
}

// Highlights the selected mode's description under the Trainer AI setting.
function showAiKnowledgeHelp() {
  for (const item of document.querySelectorAll('#ai-knowledge-help [data-mode]')) {
    item.classList.toggle('is-selected', item.dataset.mode === state.aiKnowledge);
  }
}

function setAiKnowledge(value) {
  state.aiKnowledge = AI_KNOWLEDGE_OPTIONS.includes(value) ? value : 'full';
  $('#ai-knowledge').value = state.aiKnowledge;
  showAiKnowledgeHelp();
  try {
    localStorage.setItem(AI_KNOWLEDGE_KEY, state.aiKnowledge);
  } catch {
    showToast('Your browser could not save the Trainer AI setting.');
  }
}

function effectiveOpponentTier() {
  return state.dex?.opponentTiers?.includes(state.opponentTier) ? state.opponentTier : 'all';
}

// Offers only the tiers the current generation has, showing the one that will be used.
function renderOpponentTierSetting() {
  const select = $('#opponent-tier');
  const available = state.dex?.opponentTiers || ['all'];
  for (const option of select.options) {
    const offered = available.includes(option.value);
    option.hidden = !offered;
    option.disabled = !offered;
  }
  select.value = effectiveOpponentTier();
}

function setOpponentTier(value) {
  state.opponentTier = value || 'all';
  renderOpponentTierSetting();
  try {
    localStorage.setItem(OPPONENT_TIER_KEY, state.opponentTier);
  } catch {
    showToast('Your browser could not save the Pokémon tier choice.');
  }
}

function setMusicVolume(volume) {
  state.musicVolume = Math.min(100, Math.max(0, Number(volume) || 0));
  $('#music-volume').value = String(state.musicVolume);
  $('#music-volume-value').value = `${state.musicVolume}%`;
  $('#music-volume-value').textContent = `${state.musicVolume}%`;
  if (state.battleMusic) state.battleMusic.volume = state.musicVolume / 100;
  try {
    localStorage.setItem('tower-music-volume', String(state.musicVolume));
  } catch {
    showToast('Your browser could not save the music setting.');
  }
}

function stopBattleMusic() {
  if (!state.battleMusic) return;
  state.battleMusic.pause();
  state.battleMusic.currentTime = 0;
  state.battleMusic = null;
}

function setBattleLoading(visible) {
  const overlay = $('#battle-loading');
  overlay.hidden = !visible;
  overlay.setAttribute('aria-busy', String(visible));
}

function prepareBattleTheme() {
  stopBattleMusic();
  const theme = BATTLE_THEMES[Math.floor(Math.random() * BATTLE_THEMES.length)];
  const audio = new Audio(`/audio/${theme}`);
  audio.loop = true;
  audio.volume = 0;
  state.battleMusic = audio;
  const reportFailure = reason => {
    if (state.battleMusic !== audio) return;
    state.battleMusic = null;
    audio.pause();
    showToast(`Could not play battle music "${theme}": ${reason}`);
  };
  audio.addEventListener('error', () => {
    const mediaError = audio.error;
    reportFailure(mediaError?.message || `media error ${mediaError?.code || 'unknown'}`);
  }, { once: true });
  audio.play().catch(error => reportFailure(error?.message || String(error)));
}

function startBattleMusic() {
  if (!state.battleMusic) return;
  state.battleMusic.currentTime = 0;
  state.battleMusic.volume = state.musicVolume / 100;
}

function showToast(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => { toast.hidden = true; }, 4200);
}

// The floor you are on. This is the only floor number: 1-based, saved per facility,
// and never used to change how strong opponents are.
function currentFloor() {
  return state.save.floor;
}

function commitSave(save = state.save) {
  save.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(saveKey(save.facility, save.gen), JSON.stringify(save));
    return true;
  } catch {
    showToast('Your browser could not save your progress. It will be lost when you leave this page.');
    return false;
  }
}

function addHistory(save, floor, team, extra = {}) {
  save.history.unshift({
    date: new Date().toISOString(),
    floor,
    team: (Array.isArray(team) ? team : []).map(mon => ({
      species: getSpecies(mon)?.name || mon.species, item: mon.item || '', moves: (mon.moves || []).slice(0, 4),
    })),
    ...extra,
  });
  save.history = save.history.slice(0, MAX_HISTORY);
}

// A checkpoint is committed only after a battle has a clear winner.
function recordBattleResult(winner, playerName, nextPlayerTeam) {
  if (!winner || (winner !== playerName && winner !== state.battle?.opponent?.name)) return null;
  const fought = state.battleFloor ?? currentFloor();
  if (winner === playerName) {
    state.save.team = isGeneratedTeamFacility(state.facility) && Array.isArray(nextPlayerTeam)
      ? nextPlayerTeam
      : state.team.map(mon => ({ ...mon, happiness: 255 }));
    state.save.floor = fought + 1;
    state.save.runActive = true;
  } else {
    state.save.team = state.team.map(mon => ({ ...mon, happiness: 255 }));
    addHistory(state.save, fought, state.team);
    state.save.floor = 1;
    state.save.runActive = false;
  }
  commitSave();
  return { fought, didWin: winner === playerName };
}

function failRun(save) {
  save.runActive = false;
  save.floor = 1;
  commitSave(save);
}

// ---- Hidden Power (Gen 3): the type is decided by the IVs, not the move ----------
// The rules (formula, preset IVs) live in battle-data.js, shared with the server.

// Keeps a set's IVs consistent with its Hidden Power move (and undoes it when the move is removed).
function syncHiddenPowerIvs(set) {
  if (!Array.isArray(set.moves)) return;
  const index = set.moves.findIndex(move => hiddenPowerTypeOfMove(move) !== undefined);
  if (index !== -1) {
    let type = hiddenPowerTypeOfMove(set.moves[index]);
    if (type === null) { // old saves / engine names: generic "Hidden Power" -> use what the IVs already give
      type = getHiddenPower(set.ivs).type;
      set.moves[index] = `Hidden Power ${type}`;
    }
    if (type && getHiddenPower(set.ivs).type !== type) set.ivs = hiddenPowerIvsFor(type);
  } else if (HP_TYPE_ORDER.some(type => {
    const preset = hiddenPowerIvsFor(type);
    return STAT_KEYS.every(stat => (set.ivs?.[stat] ?? MAX_IV) === preset[stat]);
  })) {
    set.ivs = perfectIvs();
  }
}

function hiddenPowerIvNote(set) {
  const index = (set.moves || []).findIndex(move => hiddenPowerTypeOfMove(move));
  if (index === -1) return '';
  const type = hiddenPowerTypeOfMove(set.moves[index]);
  const changed = STATS.filter(([stat]) => set.ivs?.[stat] !== MAX_IV).map(([stat, label]) => `${label} ${set.ivs[stat]}`);
  return ` · ${type.toUpperCase()} HIDDEN POWER SETS IVS: ${changed.length ? changed.join(', ') : 'ALL 31'}`;
}

function ensureTeamDefaults(team) {
  return team.map((set, index) => {
    const species = state.speciesById.get(toId(set.species)) || builderSpecies()[index];
    const evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...(set.evs || {}) };
    for (const [stat] of STATS) {
      evs[stat] = Math.min(MAX_STAT_EV, Math.max(0, Math.trunc(Number(evs[stat]) || 0)));
    }
    let remainingEvs = MAX_TOTAL_EV;
    for (const [stat] of [...STATS].reverse()) {
      evs[stat] = Math.min(evs[stat], remainingEvs);
      remainingEvs -= evs[stat];
    }
    const normalized = {
      ...set,
      species: species.name,
      name: set.name || '',
      item: set.item || '',
      ability: set.ability || species.abilities[0],
      level: BATTLE_LEVELS.includes(set.level) ? set.level : levelFor('tower'),
      // Natures the builder does not list are the other neutral ones (Hardy, Docile...): same stats as Serious.
      nature: state.dex.natures.some(nature => toId(nature.name) === toId(set.nature)) ? set.nature : 'Serious',
      shiny: Boolean(set.shiny),
      evs,
      ivs: { ...perfectIvs(), ...(set.ivs || {}) },
      moves: Array.isArray(set.moves) ? set.moves.slice(0, 4) : [],
    };
    syncHiddenPowerIvs(normalized);
    return normalized;
  });
}

function saveTeamBank() {
  if (!state.teamBank || !['tower', 'little-cup'].includes(state.facility)) return;
  state.teamBank.teams[state.selectedTeam] = clone(state.team);
  state.teamBank.selected = state.selectedTeam;
  try {
    localStorage.setItem(teamBankKey(state.facility, state.gen), JSON.stringify({
      version: 2,
      selected: state.teamBank.selected,
      teams: state.teamBank.teams,
      names: state.teamBank.names,
    }));
  } catch {
    showToast('Your browser could not save your teams. Changes may be lost when you leave this page.');
  }
  refreshTeamText();
}

// Swaps a team member with its neighbour (delta -1: up, +1: down). The first Pokémon leads.
// The editor keeps showing the Pokémon it showed, wherever that one moves.
function moveTeamMember(index, delta) {
  const target = index + delta;
  if (target < 0 || target >= state.team.length) return;
  [state.team[index], state.team[target]] = [state.team[target], state.team[index]];
  if (state.selected === index) state.selected = target;
  else if (state.selected === target) state.selected = index;
  renderRoster(); // also saves the team
  // Keep the keyboard on the same arrow of the moved Pokémon, or the other arrow at either end.
  const arrows = rosterList.querySelectorAll('.roster-entry')[target]?.querySelectorAll('.roster-move');
  const arrow = arrows?.[delta < 0 ? 0 : 1];
  (arrow && !arrow.disabled ? arrow : arrows?.[delta < 0 ? 1 : 0])?.focus();
}

function renderRoster() {
  rosterList.replaceChildren();
  if (!state.team.length) {
    const empty = document.createElement('div');
    empty.className = 'roster-empty';
    empty.textContent = 'This team is empty. Add a Pokémon to get started.';
    rosterList.append(empty);
  }
  state.team.forEach((set, index) => {
    const species = getSpecies(set);
    const entry = document.createElement('div');
    entry.className = 'roster-entry';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `roster-card${index === state.selected ? ' selected' : ''}`;
    button.setAttribute('aria-pressed', String(index === state.selected));

    const avatar = document.createElement('span');
    avatar.className = 'roster-avatar';
    const image = document.createElement('img');
    setPartySprite(image, { ...species, shiny: set.shiny });
    image.alt = '';
    avatar.append(image);

    const meta = document.createElement('span');
    meta.className = 'roster-meta';
    const title = document.createElement('span');
    title.className = 'roster-title';
    title.textContent = set.name.trim() || species.name;
    const subtitle = document.createElement('span');
    subtitle.className = 'roster-subtitle';
    const types = document.createElement('span');
    types.className = 'roster-types';
    types.append(...species.types.map(makeTypeChip));
    // The held item: a small icon on the lower right of the Pokémon's circle, as in the games'
    // party screen. No icon when it holds nothing.
    if (set.item) {
      const item = state.dex.items.find(entry => entry.name === set.item || entry.id === toId(set.item)) ||
        { id: toId(set.item), name: set.item };
      const heldItem = document.createElement('img');
      heldItem.className = 'roster-item-icon';
      heldItem.alt = `holding ${item.name}`;
      heldItem.title = item.name;
      setItemIcon(heldItem, item);
      avatar.append(heldItem);
    }
    subtitle.append(types);
    meta.append(title, subtitle);

    const slot = document.createElement('span');
    slot.className = 'roster-slot';
    slot.textContent = String(index + 1).padStart(2, '0');
    button.append(avatar, meta, slot);
    button.addEventListener('click', () => {
      state.selected = index;
      renderRoster();
      renderEditor().catch(error => showToast(error.message));
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'roster-remove';
    remove.setAttribute('aria-label', `Remove ${title.textContent} from team`);
    remove.textContent = '×';
    remove.addEventListener('click', () => {
      state.team.splice(index, 1);
      if (state.selected >= state.team.length) state.selected = Math.max(0, state.team.length - 1);
      else if (index < state.selected) state.selected -= 1;
      saveTeamBank();
      renderRoster();
      renderEditor().catch(error => showToast(error.message));
    });
    const order = document.createElement('span');
    order.className = 'roster-order';
    for (const [delta, symbol, label] of [[-1, '▲', 'up'], [1, '▼', 'down']]) {
      const move = document.createElement('button');
      move.type = 'button';
      move.className = 'roster-move';
      move.textContent = symbol;
      move.title = delta < 0 && index === 1 ? 'Make lead' : `Move ${label}`;
      move.setAttribute('aria-label', `Move ${title.textContent} ${label}`);
      move.disabled = delta < 0 ? index === 0 : index === state.team.length - 1;
      move.addEventListener('click', () => moveTeamMember(index, delta));
      order.append(move);
    }
    entry.append(button, order, remove);
    rosterList.append(entry);
  });
  $('#team-count').innerHTML = `${String(state.team.length).padStart(2, '0')} <b>/ 06</b>`;
  $('#team-number').textContent = String(state.selectedTeam + 1);
  $('#team-name-input').value = state.teamBank?.names?.[state.selectedTeam] || '';
  document.querySelectorAll('.team-select-button').forEach(button => {
    const active = Number(button.dataset.teamIndex) === state.selectedTeam;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $('#add-pokemon').disabled = state.team.length >= MAX_TEAM_SIZE;
  $('#add-pokemon').hidden = state.team.length >= MAX_TEAM_SIZE;
  $('#start-battle').disabled = state.busy || (!isGeneratedTeamFacility(state.facility) && state.team.length === 0);
  saveTeamBank();
}

function setTeamTextVisible(visible) {
  state.teamTextVisible = visible;
  $('#team-text-view').hidden = !visible;
  const toggle = $('#team-view-toggle');
  toggle.textContent = visible ? 'HIDE' : 'IMPORT/EXPORT TEAM';
  toggle.setAttribute('aria-expanded', String(visible));
}

function option(value, label, selected) {
  const element = document.createElement('option');
  element.value = value;
  element.textContent = label;
  element.selected = value === selected;
  return element;
}

// The moves Showdown's validator accepts for this species at this level (5 for Little Cup).
async function loadLearnset(species, level = levelFor('tower')) {
  const gen = state.gen;
  const cacheKey = `${gen}:${species.id}:${level}`;
  if (state.learnsets.has(cacheKey)) return state.learnsets.get(cacheKey);
  const result = await api(
    `/api/learnset?species=${encodeURIComponent(species.id)}&level=${level}`, {}, gen,
  );
  state.learnsets.set(cacheKey, result.moves);
  return result.moves;
}

// The Pokémon the team builder offers: not Arceus' Plate formes or battle-only formes, which the
// battle shows but nobody picks.
function builderSpecies() {
  return state.dex.species.filter(species => !species.builderHidden);
}

// ---- Species search (Showdown teambuilder style) ----------------------------------------------
// One search box: text matches Pokémon by name or number, and also offers "Type", "Move" and
// "Ability" filters. Picked filters become removable chips; a Pokémon must match all of them.
const SPECIES_FILTER_KINDS = { type: 'TYPE', move: 'MOVE', ability: 'ABILITY' };
const speciesFilterKey = filter => `${filter.kind}:${filter.id}`;
const moveLearnersKey = moveId => `${state.gen}:${moveId}:${state.facility === 'little-cup'}`;

function speciesFilterCatalog() {
  if (state.speciesFilterCatalog) return state.speciesFilterCatalog;
  const named = names => [...new Set(names)].sort((a, b) => a.localeCompare(b)).map(name => ({ id: toId(name), name }));
  state.speciesFilterCatalog = {
    type: named(state.dex.species.flatMap(species => species.types)),
    move: state.dex.moves.filter(move => move.id !== 'hiddenpower').map(move => ({ id: move.id, name: move.name, type: move.type })),
    ability: named(state.dex.species.flatMap(species => species.abilities || [])),
  };
  return state.speciesFilterCatalog;
}

function speciesFilterSuggestions(query) {
  const text = toId(query);
  if (!text) return [];
  const active = new Set(state.speciesFilters.map(speciesFilterKey));
  const catalog = speciesFilterCatalog();
  const limits = { type: 3, move: 6, ability: 4 };
  return Object.keys(SPECIES_FILTER_KINDS).flatMap(kind => catalog[kind]
    .filter(entry => toId(entry.name).includes(text) && !active.has(`${kind}:${entry.id}`))
    .sort((a, b) => Number(!toId(a.name).startsWith(text)) - Number(!toId(b.name).startsWith(text)) ||
      Number(toId(a.name) !== text) - Number(toId(b.name) !== text))
    .slice(0, limits[kind])
    .map(entry => ({ kind, ...entry })));
}

function addSpeciesFilter(filter) {
  if (state.speciesFilters.some(active => speciesFilterKey(active) === speciesFilterKey(filter))) return;
  state.speciesFilters.push(filter);
  $('#species-search').value = '';
  refreshSpeciesOptions().catch(error => showToast(error.message));
}

function removeSpeciesFilter(index) {
  state.speciesFilters.splice(index, 1);
  refreshSpeciesOptions().catch(error => showToast(error.message));
}

function resetSpeciesSearch() {
  state.speciesFilters = [];
  $('#species-search').value = '';
}

function renderSpeciesFilterChips() {
  const container = $('#species-filter-chips');
  container.hidden = !state.speciesFilters.length;
  container.replaceChildren(...state.speciesFilters.map((filter, index) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `species-filter-chip filter-${filter.kind}`;
    chip.title = `Remove the ${filter.kind} filter`;
    chip.setAttribute('aria-label', `Remove filter ${SPECIES_FILTER_KINDS[filter.kind]} ${filter.name}`);
    const kind = document.createElement('span');
    kind.className = 'species-filter-kind';
    kind.textContent = SPECIES_FILTER_KINDS[filter.kind];
    const name = document.createElement('span');
    name.textContent = filter.name;
    const color = filter.kind === 'type' ? TYPE_COLORS[filter.name] : filter.kind === 'move' ? TYPE_COLORS[filter.type] : '';
    if (color) name.style.color = color;
    const close = document.createElement('span');
    close.className = 'species-filter-remove';
    close.textContent = '×';
    chip.append(kind, name, close);
    chip.addEventListener('click', () => { removeSpeciesFilter(index); $('#species-search').focus(); });
    return chip;
  }));
}

function makeSpeciesFilterSuggestion(filter) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'species-filter-suggestion';
  button.dataset.name = filter.name;
  button.setAttribute('role', 'option');
  button.setAttribute('aria-selected', 'false');
  const kind = document.createElement('span');
  kind.className = 'species-filter-kind';
  kind.textContent = SPECIES_FILTER_KINDS[filter.kind];
  const name = filter.kind === 'type' ? makeTypeChip(filter.name) : document.createElement('span');
  if (filter.kind !== 'type') {
    name.className = 'species-filter-name';
    name.textContent = filter.name;
  }
  const hint = document.createElement('span');
  hint.className = 'species-filter-hint';
  hint.textContent = filter.kind === 'move' && filter.type ? `${filter.type.toUpperCase()} · ADD FILTER` : 'ADD FILTER';
  button.append(kind, name, hint);
  button.addEventListener('click', () => { addSpeciesFilter(filter); $('#species-search').focus(); });
  return button;
}

function handleSpeciesSearchKey(event) {
  const input = event.currentTarget;
  if (event.key === 'Backspace' && !input.value && state.speciesFilters.length) {
    event.preventDefault();
    removeSpeciesFilter(state.speciesFilters.length - 1);
  } else if (event.key === 'Enter') {
    // Enter takes the best match: a filter named exactly what was typed, then a Pokémon whose name
    // starts with it, then the first offered filter, then the first Pokémon.
    const text = toId(input.value);
    const options = $('#species-options');
    const suggestions = [...options.querySelectorAll('.species-filter-suggestion')];
    const pokemon = [...options.querySelectorAll('.species-option')];
    const best = suggestions.find(button => toId(button.dataset.name) === text) ||
      (text && pokemon.find(button => toId(button.dataset.name).startsWith(text))) ||
      suggestions[0] || pokemon[0];
    if (best) { event.preventDefault(); best.click(); }
  } else if (event.key === 'Escape' && (input.value || state.speciesFilters.length)) {
    event.preventDefault();
    resetSpeciesSearch();
    renderSpeciesOptions();
  }
}

function populateSpeciesPicker() {
  state.speciesFilterCatalog = null;
  const statSelect = $('#species-sort-stat');
  statSelect.replaceChildren(option('name', 'Sort: Name', 'name'));
  statSelect.append(...STATS.map(([stat, label]) => option(stat, `Sort: ${label}`, 'name')));

  const directionSelect = $('#species-sort-direction');
  directionSelect.replaceChildren(
    option('asc', 'Ascending', 'asc'),
    option('desc', 'Descending', 'asc'),
  );
}

async function refreshSpeciesOptions() {
  const requestId = ++state.speciesFilterRequest;
  const level = levelFor(state.facility);
  const missing = state.speciesFilters
    .filter(filter => filter.kind === 'move' && !state.speciesByMove.has(moveLearnersKey(filter.id)));
  if (missing.length) {
    renderSpeciesFilterChips();
    $('#species-results-note').textContent = 'Finding Pokémon that can learn this move…';
    try {
      await Promise.all(missing.map(async filter => {
        const result = await api(
          `/api/species-filter?move=${encodeURIComponent(filter.id)}&level=${level}`,
        );
        state.speciesByMove.set(moveLearnersKey(filter.id), new Set(result.speciesIds));
      }));
    } catch (error) {
      if (requestId !== state.speciesFilterRequest) return;
      showToast(error.message);
      // Drop the move filters that could not load, so the list does not wait on them forever.
      state.speciesFilters = state.speciesFilters
        .filter(filter => filter.kind !== 'move' || state.speciesByMove.has(moveLearnersKey(filter.id)));
    }
  }
  if (requestId === state.speciesFilterRequest) renderSpeciesOptions();
}

// Decided server-side (Showdown's Little Cup rule plus the allowed exceptions).
function isLittleCupEligible(species) {
  return Boolean(species?.littleCup);
}

function renderSpeciesOptions() {
  const query = $('#species-search').value.trim().toLowerCase();
  const sortStat = $('#species-sort-stat').value;
  const direction = $('#species-sort-direction').value === 'desc' ? -1 : 1;
  // A move filter whose learners are not loaded yet (e.g. after switching facility) loads first.
  if (state.speciesFilters.some(filter => filter.kind === 'move' && !state.speciesByMove.has(moveLearnersKey(filter.id)))) {
    refreshSpeciesOptions().catch(error => showToast(error.message));
    return;
  }
  const filterTests = state.speciesFilters.map(filter => {
    if (filter.kind === 'type') return species => species.types.includes(filter.name);
    if (filter.kind === 'ability') return species => (species.abilities || []).includes(filter.name);
    const learners = state.speciesByMove.get(moveLearnersKey(filter.id));
    return species => learners.has(species.id);
  });
  const queryId = toId(query);
  const speciesOptions = builderSpecies().filter(species => {
    if (state.facility === 'little-cup' && !isLittleCupEligible(species)) return false;
    const matchesSearch = !query ||
      species.name.toLowerCase().includes(query) ||
      (queryId && toId(species.name).includes(queryId)) ||
      String(species.num).includes(query.replace(/^#/, ''));
    return matchesSearch && filterTests.every(test => test(species));
  });
  speciesOptions.sort((a, b) => {
    const comparison = sortStat === 'name'
      ? a.name.localeCompare(b.name)
      : a.baseStats[sortStat] - b.baseStats[sortStat];
    return comparison * direction || a.name.localeCompare(b.name);
  });

  renderSpeciesFilterChips();
  const container = $('#species-options');
  container.replaceChildren(...speciesFilterSuggestions(query).map(makeSpeciesFilterSuggestion));
  const selectedSpecies = getSpecies(state.team[state.selected]);
  for (const species of speciesOptions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `species-option${species.id === selectedSpecies?.id ? ' selected' : ''}`;
    button.dataset.name = species.name;
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(species.id === selectedSpecies?.id));
    const image = document.createElement('img');
    image.className = 'species-option-sprite';
    setPartySprite(image, species);
    image.alt = '';
    image.loading = 'lazy';

    const identity = document.createElement('span');
    identity.className = 'species-option-identity';
    const name = document.createElement('span');
    name.className = 'species-option-name';
    name.textContent = `#${String(species.num).padStart(3, '0')} ${species.name}`;
    const typeChips = document.createElement('span');
    typeChips.className = 'species-option-types';
    typeChips.append(...species.types.map(makeTypeChip));
    identity.append(name, typeChips);

    const stats = document.createElement('span');
    stats.className = 'species-option-stats';
    for (const [stat, label] of STATS) {
      const value = document.createElement('span');
      value.textContent = `${label.replace('SP.ATK', 'SPA').replace('SP.DEF', 'SPD')} ${species.baseStats[stat]}`;
      stats.append(value);
    }
    button.append(image, identity, stats);
    button.addEventListener('click', () => selectSpecies(species));
    container.append(button);
  }
  if (!speciesOptions.length) {
    const empty = document.createElement('div');
    empty.className = 'species-options-empty';
    empty.textContent = container.children.length
      ? 'No Pokémon names match. Pick a filter above to search by it.'
      : 'No Pokémon match this search and these filters.';
    container.append(empty);
  }
  const filterNote = state.speciesFilters.length
    ? ` · ${state.speciesFilters.map(filter => `${filter.kind} ${filter.name}`).join(' + ')}`
    : '';
  $('#species-results-note').textContent = `${speciesOptions.length} Pokémon${filterNote} · sorted by ${sortStat === 'name' ? 'name' : STATS.find(([stat]) => stat === sortStat)?.[1]} ${direction === 1 ? 'ascending' : 'descending'}`;
}

function makeTypeChip(type, { battle = false } = {}) {
  const chip = document.createElement('span');
  chip.className = `type-chip${battle ? ' battle-type-chip' : ''}`;
  if (battle) {
    // The battle header: the type's first letter on the type's colour (W = Water, F = Fire...).
    chip.textContent = type.charAt(0).toUpperCase();
    chip.title = type;
    chip.style.backgroundColor = TYPE_COLORS[type] || '#d6e0e5';
    return chip;
  }
  chip.textContent = type.toUpperCase();
  const color = TYPE_COLORS[type] || '#d6e0e5';
  chip.style.borderColor = `${color}b3`;
  chip.style.color = color;
  return chip;
}

function selectSpecies(species) {
  const set = state.team[state.selected];
  if (!set) {
    addPokemon(species).catch(error => showToast(error.message));
    return;
  }
  if (set.species === species.name) return;
  set.species = species.name;
  set.ability = species.abilities[0];
  set.moves = [];
  saveTeamBank();
  const button = $('#start-battle');
  button.disabled = true;
  $('#species-search').value = '';
  renderEditor().then(() => { button.disabled = false; }).catch(error => {
    button.disabled = false;
    showToast(error.message);
  });
}

async function renderEditor() {
  const set = state.team[state.selected];
  if (!set) {
    $('#editor-content').hidden = true;
    $('#editor-empty').hidden = false;
    renderRoster();
    return;
  }
  $('#editor-content').hidden = false;
  $('#editor-empty').hidden = true;
  const species = getSpecies(set);
  const battleLevel = levelFor(state.facility);
  const learnset = await loadLearnset(species, battleLevel);
  if (state.team[state.selected] !== set) return;

  renderSpeciesOptions();
  const itemSelect = $('#item-select');
  itemSelect.replaceChildren(
    option('', 'No held item', toId(set.item)),
    ...state.dex.items.map(item => option(item.id, item.name, toId(set.item))),
  );
  renderItemPicker(itemSelect.value);
  const abilitySelect = $('#ability-select');
  abilitySelect.replaceChildren(...species.abilities.map(ability => option(ability, ability, set.ability)));
  if (!species.abilities.includes(set.ability)) set.ability = species.abilities[0];
  updateItemDetail(itemSelect.value);
  updateAbilityDetail(abilitySelect.value);
  const natureSelect = $('#nature-select');
  natureSelect.replaceChildren(...state.dex.natures.map(nature => option(
    toId(nature.name),
    formatNature(nature),
    toId(set.nature),
  )));

  $('#nickname-input').value = set.name;
  $('#editor-level').textContent = String(battleLevel);
  document.querySelectorAll('.calculated-stats-heading').forEach(heading => { heading.textContent = `LV. ${battleLevel}`; });
  $('#shiny-toggle').checked = set.shiny;
  setPokemonSprite($('#editor-sprite'), { ...species, shiny: set.shiny });
  $('#editor-number').textContent = `#${String(species.num).padStart(3, '0')}`;
  const chips = $('#type-chips');
  chips.replaceChildren(...species.types.map(makeTypeChip));
  renderBaseStats(species);
  renderMoves(learnset, set);
  renderEvs(set);
  renderCalculatedStats(set, species);
  renderRoster();
}

async function createDefaultTeamSet(species) {
  const level = levelFor(state.facility);
  const learnset = await loadLearnset(species, level);
  return {
    species: species.name,
    name: '',
    item: '',
    ability: species.abilities[0],
    level,
    nature: 'Serious',
    evs: {},
    ivs: perfectIvs(),
    moves: learnset.slice(0, 4).map(move => move.name),
  };
}

async function addPokemon(species = null) {
  if (state.team.length >= MAX_TEAM_SIZE) return;
  const availableSpecies = builderSpecies().filter(candidate =>
    (state.facility !== 'little-cup' || isLittleCupEligible(candidate)) &&
    !state.team.some(mon => toId(mon.species) === candidate.id));
  const selectedSpecies = species || availableSpecies[0];
  if (!selectedSpecies) {
    showToast('No more eligible Pokémon are available to add to this team.');
    return;
  }
  const set = await createDefaultTeamSet(selectedSpecies);
  state.team.push(set);
  state.selected = state.team.length - 1;
  saveTeamBank();
  renderRoster();
  await renderEditor();
}

async function selectTeam(index) {
  if (index === state.selectedTeam || !state.teamBank) return;
  saveTeamBank();
  state.selectedTeam = index;
  state.team = ensureTeamDefaults(clone(state.teamBank.teams[index]));
  state.selected = Math.min(state.selected, Math.max(0, state.team.length - 1));
  $('#species-search').value = '';
  renderRoster();
  await renderEditor();
}

function formatNature(nature) {
  if (!nature.plus || !nature.minus) return `${nature.name} (neutral)`;
  return `${nature.name} (+${statName(nature.plus)} -${statName(nature.minus)})`;
}

function updateItemDetail(itemId) {
  const item = state.dex.items.find(entry => entry.id === itemId);
  const container = $('#item-detail');
  container.replaceChildren();
  const iconWrap = document.createElement('span');
  iconWrap.className = 'choice-icon item-icon-wrap';
  const fallback = document.createElement('span');
  fallback.className = 'item-icon-fallback';
  fallback.setAttribute('aria-hidden', 'true');
  fallback.textContent = '◆';
  const image = document.createElement('img');
  image.className = 'item-icon';
  image.alt = '';
  if (item) {
    setItemIcon(image, item);
    image.onload = () => { fallback.hidden = true; };
  } else {
    image.hidden = true;
  }
  iconWrap.append(fallback, image);
  const text = document.createElement('span');
  text.className = 'choice-description';
  text.textContent = item?.shortDesc || item?.desc || 'No held item.';
  container.append(iconWrap, text);
}

function itemIconPaths(item) {
  const slug = item.name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return [...new Set([ITEM_ICON_OVERRIDES[item.id] || slug, item.id, '0'])].map(name => `/itemicons/${name}.png`);
}

function setItemIcon(image, item) {
  const paths = itemIconPaths(item);
  let nextPath = 0;
  image.onerror = () => {
    if (nextPath < paths.length) image.src = paths[nextPath++];
    else image.hidden = true;
  };
  image.src = paths[nextPath++];
}

function renderItemPicker(selectedId, filter = '') {
  const selectedItem = state.dex.items.find(item => item.id === selectedId);
  const current = $('#item-select-current');
  current.replaceChildren();
  if (selectedItem) {
    const image = document.createElement('img');
    image.className = 'item-picker-icon';
    image.alt = '';
    setItemIcon(image, selectedItem);
    current.append(image);
  }
  const label = document.createElement('span');
  label.className = 'item-picker-label';
  label.textContent = selectedItem?.name || 'No held item';
  current.append(label);
  $('#item-select-trigger').setAttribute('aria-label', `Held item: ${label.textContent}`);

  const search = toId(filter);
  const options = $('#item-select-options');
  const selectedValue = $('#item-select').value;
  const itemOptions = [{ id: '', name: 'No held item' }, ...state.dex.items]
    .filter(item => !search || toId(item.name).includes(search));
  options.replaceChildren(...itemOptions.map(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'item-select-option';
    button.dataset.itemId = item.id;
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(item.id === selectedValue));
    if (item.id) {
      const image = document.createElement('img');
      image.className = 'item-picker-icon';
      image.alt = '';
      setItemIcon(image, item);
      button.append(image);
    } else {
      const emptyIcon = document.createElement('span');
      emptyIcon.className = 'item-picker-icon item-picker-empty-icon';
      emptyIcon.setAttribute('aria-hidden', 'true');
      emptyIcon.textContent = '—';
      button.append(emptyIcon);
    }
    const optionLabel = document.createElement('span');
    optionLabel.textContent = item.name;
    button.append(optionLabel);
    return button;
  }));
}

function updateAbilityDetail(abilityName) {
  const ability = state.dex.abilities.find(entry => entry.name === abilityName);
  const container = $('#ability-detail');
  container.replaceChildren();
  const icon = document.createElement('span');
  icon.className = 'choice-icon ability-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = '✦';
  const text = document.createElement('span');
  text.className = 'choice-description';
  text.textContent = ability?.shortDesc || ability?.desc || 'No ability description available.';
  container.append(icon, text);
}

function renderBaseStats(species) {
  const container = $('#base-stats');
  container.replaceChildren();
  const total = Object.values(species.baseStats).reduce((sum, value) => sum + value, 0);
  $('#base-stat-total').textContent = `TOTAL ${total}`;
  for (const [stat, label] of STATS) {
    const row = document.createElement('div');
    row.className = 'base-stat-row';
    const name = document.createElement('span');
    name.className = 'base-stat-name';
    name.textContent = label;
    const barTrack = document.createElement('span');
    barTrack.className = 'base-stat-track';
    const bar = document.createElement('span');
    bar.className = 'base-stat-bar';
    bar.style.width = `${Math.max(3, (species.baseStats[stat] / 255) * 100)}%`;
    barTrack.append(bar);
    const value = document.createElement('span');
    value.className = 'base-stat-value';
    value.textContent = species.baseStats[stat];
    row.append(name, barTrack, value);
    container.append(row);
  }
}

function renderMoves(learnset, set) {
  const moveList = $('#move-list');
  moveList.replaceChildren();
  syncHiddenPowerIvs(set); // turns an old generic "Hidden Power" into a typed one before matching the learnset
  const selectedMoves = [];
  for (const moveName of set.moves) {
    const move = learnset.find(entry => entry.id === toId(moveName));
    if (move && !selectedMoves.includes(move.name)) selectedMoves.push(move.name);
  }
  while (selectedMoves.length < 4) {
    const fallback = learnset.find(move => !selectedMoves.includes(move.name));
    if (!fallback) break;
    selectedMoves.push(fallback.name);
  }
  set.moves = selectedMoves.slice(0, 4);
  syncHiddenPowerIvs(set); // picking "Hidden Power Fire" rewrites the IVs to the Fire spread
  const battleLevel = levelFor(state.facility);
  const learnsetLabel = `LEVEL ${battleLevel} LEARNSET`;
  $('#learnset-note').textContent = `UP TO 4 · ${learnsetLabel}${hiddenPowerIvNote(set)}`;

  for (let index = 0; index < 4; index += 1) {
    const moveName = set.moves[index] || '';
    const row = document.createElement('label');
    row.className = 'move-row';
    const slot = document.createElement('span');
    slot.className = 'move-slot';
    slot.textContent = `0${index + 1}`;
    const selectedElsewhere = new Set(set.moves.filter((name, slot) => slot !== index));
    const availableMoves = learnset.filter(move => !selectedElsewhere.has(move.name));
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = `select-control move-picker-trigger${moveName ? '' : ' is-empty'}`;
    trigger.setAttribute('aria-label', `Move slot ${index + 1}${moveName ? `: ${moveName}` : ''}`);
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.textContent = moveName || (availableMoves.length ? 'Choose a move' : 'No additional moves');
    trigger.disabled = !moveName && !availableMoves.length;
    trigger.addEventListener('click', () => openMovePicker(trigger, {
      moves: availableMoves,
      selectedId: toId(moveName),
      onSelect: selected => {
        const updatedMoves = set.moves.slice();
        updatedMoves[index] = selected.name;
        set.moves = updatedMoves;
        renderMoves(learnset, set);
        renderCalculatedStats(set, getSpecies(set)); // IVs may have changed
        renderRoster();
        $('#move-list').querySelectorAll('.move-picker-trigger')[index]?.focus();
      },
    }));
    const info = document.createElement('span');
    info.className = 'move-type';
    const move = state.movesById.get(toId(moveName));
    if (move) {
      info.append(createCategoryIcon(move.category));
      const type = document.createElement('span');
      type.textContent = move.type.toUpperCase();
      info.append(type);
    }
    if (move) info.style.color = TYPE_COLORS[move.type] || '';
    row.append(slot, trigger, info);
    moveList.append(row);
  }
}

// ---- Searchable move picker (team builder) --------------------------------------------------
// One shared popover: a search box (matches name, type and category), type and category filters,
// and a list of moves with their type, category, power, accuracy and PP. Arrow keys move through
// the list, Enter picks, Escape closes.
const movePicker = { element: null, trigger: null, moves: [], selectedId: '', onSelect: null, activeIndex: 0, results: [] };
const MOVE_CATEGORIES = ['Physical', 'Special', 'Status'];

function buildMovePicker() {
  const picker = document.createElement('div');
  picker.className = 'move-picker';
  picker.hidden = true;
  picker.innerHTML = `
    <div class="move-picker-controls">
      <input class="text-control move-picker-search" type="search" placeholder="Search moves, types, categories" aria-label="Search moves" autocomplete="off" spellcheck="false">
      <select class="select-control move-picker-type" aria-label="Filter by type"></select>
      <div class="move-picker-categories" role="group" aria-label="Filter by category"></div>
    </div>
    <div class="move-picker-head" aria-hidden="true"><span>MOVE</span><span>TYPE</span><span>CAT</span><span>POW</span><span>ACC</span><span>PP</span></div>
    <div class="move-picker-list" role="listbox" aria-label="Moves"></div>
    <div class="move-picker-footer"></div>`;
  const categories = picker.querySelector('.move-picker-categories');
  for (const category of ['All', ...MOVE_CATEGORIES]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'move-picker-category';
    button.dataset.category = category === 'All' ? '' : category;
    button.textContent = category.toUpperCase();
    button.addEventListener('click', () => {
      categories.querySelectorAll('button').forEach(other => other.classList.toggle('is-active', other === button));
      renderMovePickerList(true);
    });
    categories.append(button);
  }
  picker.querySelector('.move-picker-search').addEventListener('input', () => renderMovePickerList(true));
  picker.querySelector('.move-picker-type').addEventListener('change', () => renderMovePickerList(true));
  picker.addEventListener('keydown', handleMovePickerKey);
  // Keep focus inside the picker when a row is pressed (so the search box keeps typing).
  picker.querySelector('.move-picker-list').addEventListener('mousedown', event => event.preventDefault());
  document.addEventListener('mousedown', event => {
    if (!picker.hidden && !picker.contains(event.target) && event.target !== movePicker.trigger) closeMovePicker(false);
  });
  window.addEventListener('resize', () => closeMovePicker(false));
  document.addEventListener('scroll', event => {
    if (!picker.hidden && !picker.contains(event.target)) positionMovePicker();
  }, true);
  document.body.append(picker);
  return picker;
}

function openMovePicker(trigger, { moves, selectedId, onSelect }) {
  if (movePicker.trigger === trigger && !movePicker.element?.hidden) { closeMovePicker(true); return; }
  const picker = movePicker.element || (movePicker.element = buildMovePicker());
  closeMovePicker(false);
  Object.assign(movePicker, { trigger, moves, selectedId, onSelect });
  const typeSelect = picker.querySelector('.move-picker-type');
  const types = [...new Set(moves.map(move => move.type))].sort();
  typeSelect.replaceChildren(option('', 'All types', ''), ...types.map(type => option(type, type, '')));
  picker.querySelectorAll('.move-picker-category').forEach(button => button.classList.toggle('is-active', !button.dataset.category));
  const search = picker.querySelector('.move-picker-search');
  search.value = '';
  picker.hidden = false;
  trigger.setAttribute('aria-expanded', 'true');
  renderMovePickerList(false);
  positionMovePicker();
  search.focus();
}

function closeMovePicker(restoreFocus) {
  const { element, trigger } = movePicker;
  if (!element || element.hidden) return;
  element.hidden = true;
  trigger?.setAttribute('aria-expanded', 'false');
  if (restoreFocus && trigger?.isConnected) trigger.focus();
  movePicker.trigger = null;
}

function positionMovePicker() {
  const { element, trigger } = movePicker;
  if (!element || element.hidden) return;
  if (!trigger?.isConnected) { closeMovePicker(false); return; }
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(440, window.innerWidth - 16);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  const below = window.innerHeight - rect.bottom - 8;
  const above = rect.top - 8;
  const openAbove = below < 260 && above > below;
  const maxHeight = Math.max(180, Math.min(420, openAbove ? above : below));
  Object.assign(element.style, {
    left: `${left}px`,
    width: `${width}px`,
    maxHeight: `${maxHeight}px`,
    top: openAbove ? '' : `${rect.bottom + 4}px`,
    bottom: openAbove ? `${window.innerHeight - rect.top + 4}px` : '',
  });
}

function movePickerMatches(move, words) {
  const haystack = `${move.name} ${move.type} ${move.category}`.toLowerCase();
  const compact = toId(move.name);
  return words.every(word => haystack.includes(word) || compact.includes(toId(word)));
}

function renderMovePickerList(resetActive) {
  const picker = movePicker.element;
  const words = picker.querySelector('.move-picker-search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const type = picker.querySelector('.move-picker-type').value;
  const category = picker.querySelector('.move-picker-category.is-active')?.dataset.category || '';
  const results = movePicker.moves.filter(move =>
    (!type || move.type === type) && (!category || move.category === category) && movePickerMatches(move, words));
  // Names that start with the search come first.
  if (words.length) {
    const first = toId(words[0]);
    results.sort((a, b) => Number(!toId(a.name).startsWith(first)) - Number(!toId(b.name).startsWith(first)));
  }
  const entries = results;
  movePicker.results = entries;
  const selectedIndex = entries.findIndex(move => move.id === movePicker.selectedId);
  movePicker.activeIndex = resetActive ? 0 : Math.max(0, selectedIndex);

  const list = picker.querySelector('.move-picker-list');
  list.replaceChildren(...entries.map((move, index) => {
    const row = document.createElement('div');
    row.className = 'move-picker-row';
    row.id = `move-picker-option-${index}`;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(move.id === movePicker.selectedId));
    const name = document.createElement('span');
    name.className = 'move-picker-name';
    name.textContent = move.name;
    const type = document.createElement('span');
    type.className = 'move-picker-type-tag';
    type.textContent = move.type.toUpperCase();
    type.style.color = TYPE_COLORS[move.type] || '';
    type.style.borderColor = TYPE_COLORS[move.type] || '';
    const cells = [move.power || '—', move.accuracy === true ? '—' : `${move.accuracy}`, move.pp];
    row.append(name, type, createCategoryIcon(move.category), ...cells.map(value => {
      const cell = document.createElement('span');
      cell.className = 'move-picker-num';
      cell.textContent = value;
      return cell;
    }));
    row.title = move.shortDesc || move.desc || '';
    row.addEventListener('click', () => pickMove(index));
    row.addEventListener('mousemove', () => { if (movePicker.activeIndex !== index) setMovePickerActive(index, false); });
    return row;
  }));
  if (!entries.length) {
    const empty = document.createElement('div');
    empty.className = 'move-picker-empty';
    empty.textContent = 'No moves match.';
    list.append(empty);
  }
  picker.querySelector('.move-picker-footer').textContent =
    `${results.length} OF ${movePicker.moves.length} MOVES · ↑↓ TO BROWSE · ENTER TO PICK · ESC TO CLOSE`;
  setMovePickerActive(movePicker.activeIndex, true);
}

function setMovePickerActive(index, scroll) {
  const picker = movePicker.element;
  const rows = picker.querySelectorAll('.move-picker-row');
  if (!rows.length) { picker.querySelector('.move-picker-search').removeAttribute('aria-activedescendant'); return; }
  movePicker.activeIndex = Math.max(0, Math.min(rows.length - 1, index));
  rows.forEach((row, rowIndex) => row.classList.toggle('is-active', rowIndex === movePicker.activeIndex));
  const active = rows[movePicker.activeIndex];
  picker.querySelector('.move-picker-search').setAttribute('aria-activedescendant', active.id);
  if (scroll) active.scrollIntoView({ block: 'nearest' });
}

function pickMove(index) {
  if (index < 0 || index >= movePicker.results.length) return;
  const move = movePicker.results[index];
  const { onSelect } = movePicker;
  closeMovePicker(false);
  onSelect?.(move);
}

function handleMovePickerKey(event) {
  const pageStep = 8;
  const steps = { ArrowDown: 1, ArrowUp: -1, PageDown: pageStep, PageUp: -pageStep };
  if (event.key in steps) {
    event.preventDefault();
    setMovePickerActive(movePicker.activeIndex + steps[event.key], true);
  } else if (event.key === 'Enter' && !['BUTTON', 'SELECT'].includes(event.target.tagName)) {
    event.preventDefault();
    pickMove(movePicker.activeIndex);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeMovePicker(true);
  } else if (event.key === 'Tab') {
    // Tab moves between search, type and category controls; leaving the picker closes it.
    requestAnimationFrame(() => { if (!movePicker.element.contains(document.activeElement)) closeMovePicker(false); });
  }
}

// The most EVs `stat` can take with the other stats as they are (255 each, 508 in total in the builder).
function maxEvFor(set, stat) {
  const otherTotal = Object.entries(set.evs)
    .filter(([otherStat]) => otherStat !== stat)
    .reduce((total, [, value]) => total + Number(value || 0), 0);
  return Math.min(MAX_STAT_EV, Math.max(0, BUILDER_EV_TOTAL - otherTotal));
}

// Each stat is one row: a slider (drag to either end for 0 or the most it can take), an exact
// number box, and the resulting stat. The slider track past what the 508 total allows is dimmed.
function renderEvs(set) {
  const evList = $('#ev-list');
  evList.replaceChildren();
  const rows = STATS.map(([stat, label]) => {
    const row = document.createElement('div');
    row.className = 'ev-row';
    row.dataset.stat = stat;
    const caption = document.createElement('label');
    caption.className = 'ev-label';
    caption.htmlFor = `ev-${stat}`;
    caption.textContent = label;
    const slider = document.createElement('input');
    slider.className = 'ev-slider';
    slider.type = 'range';
    slider.min = '0';
    slider.max = String(MAX_STAT_EV);
    slider.step = '4'; // 4 EVs = 1 stat point
    slider.setAttribute('aria-label', `${label} EVs`);
    const input = document.createElement('input');
    input.id = `ev-${stat}`;
    input.className = 'ev-input';
    input.type = 'number';
    input.min = '0';
    input.max = String(MAX_STAT_EV);
    input.step = '1';
    const final = document.createElement('span');
    final.className = 'ev-final';
    const apply = requested => {
      const value = Number.isFinite(requested) ? Math.min(maxEvFor(set, stat), Math.max(0, Math.trunc(requested))) : 0;
      set.evs[stat] = value;
      syncEvRows(set);
      renderEvTotal(set);
      renderCalculatedStats(set, getSpecies(set));
    };
    slider.addEventListener('input', () => apply(Number(slider.value)));
    input.addEventListener('input', () => apply(Number(input.value)));
    // Leaving an empty box shows the 0 it stands for.
    input.addEventListener('blur', () => { input.value = String(set.evs[stat] || 0); });
    row.append(caption, slider, input, final);
    return row;
  });
  evList.append(...rows);
  syncEvRows(set);
  renderEvTotal(set);
}

function syncEvRows(set) {
  for (const row of $('#ev-list').querySelectorAll('.ev-row')) {
    const stat = row.dataset.stat;
    const value = Number(set.evs[stat] || 0);
    const slider = row.querySelector('.ev-slider');
    const input = row.querySelector('.ev-input');
    slider.value = String(value);
    if (document.activeElement !== input || input.value !== '') input.value = String(value);
    row.style.setProperty('--ev-fill', `${(value / MAX_STAT_EV) * 100}%`);
    row.style.setProperty('--ev-cap', `${(maxEvFor(set, stat) / MAX_STAT_EV) * 100}%`);
    row.classList.toggle('is-maxed', value > 0 && value >= maxEvFor(set, stat));
  }
}

function renderEvTotal(set) {
  const total = Object.values(set.evs).reduce((sum, value) => sum + Number(value || 0), 0);
  const element = $('#ev-total');
  element.textContent = `${total} / ${BUILDER_EV_TOTAL} EVS`;
  element.classList.toggle('over-limit', total > MAX_TOTAL_EV);
}

function calculateLevelStats(set, species, level = levelFor('tower')) {
  const nature = state.dex.natures.find(entry => toId(entry.name) === toId(set.nature));
  return Object.fromEntries(STATS.map(([stat]) => {
    const base = species.baseStats[stat];
    const iv = Number(set.ivs[stat] ?? MAX_IV);
    const ev = Number(set.evs[stat] || 0);
    if (species.id === 'shedinja' && stat === 'hp') return [stat, 1];
    if (stat === 'hp') return [stat, Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + level + 10];
    const natureMultiplier = nature?.plus === stat ? 1.1 : nature?.minus === stat ? 0.9 : 1;
    return [stat, gen3Stat(base, level, { iv, ev, nature: natureMultiplier })];
  }));
}

// The battle-level stat at the end of each EV row; ▲/▼ mark the stats the nature raises or lowers.
function renderCalculatedStats(set, species) {
  if (!species) return;
  const level = levelFor(state.facility);
  const values = calculateLevelStats(set, species, level);
  const nature = state.dex.natures.find(entry => toId(entry.name) === toId(set.nature));
  for (const row of $('#ev-list').querySelectorAll('.ev-row')) {
    const stat = row.dataset.stat;
    const final = row.querySelector('.ev-final');
    if (!final) continue;
    const effect = nature?.plus === stat && nature?.minus !== stat ? 'plus' : nature?.minus === stat && nature?.plus !== stat ? 'minus' : '';
    final.textContent = String(values[stat]);
    final.className = `ev-final${effect ? ` nature-${effect}` : ''}`;
    final.title = `Level ${level} ${STATS.find(([key]) => key === stat)?.[1] || stat}${effect === 'plus' ? ' (raised 10% by nature)' : effect === 'minus' ? ' (lowered 10% by nature)' : ''}`;
  }
}

function closeItemPicker(returnFocus = false) {
  $('#item-select-menu').hidden = true;
  $('#item-select-trigger').setAttribute('aria-expanded', 'false');
  if (returnFocus) $('#item-select-trigger').focus();
}

function openItemPicker() {
  const search = $('#item-search');
  $('#item-select-menu').hidden = false;
  $('#item-select-trigger').setAttribute('aria-expanded', 'true');
  search.value = '';
  renderItemPicker($('#item-select').value);
  search.focus();
}

function bindItemPickerEvents() {
  const picker = $('#item-picker');
  const trigger = $('#item-select-trigger');
  const search = $('#item-search');
  const options = $('#item-select-options');
  const select = $('#item-select');

  trigger.addEventListener('click', () => {
    if ($('#item-select-menu').hidden) openItemPicker();
    else closeItemPicker();
  });
  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openItemPicker();
    }
  });
  search.addEventListener('input', () => renderItemPicker(select.value, search.value));
  search.addEventListener('keydown', event => {
    const optionButtons = options.querySelectorAll('.item-select-option');
    if (event.key === 'ArrowDown' && optionButtons.length) {
      event.preventDefault();
      optionButtons[0].focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeItemPicker(true);
    } else if (event.key === 'Enter' && optionButtons.length) {
      event.preventDefault();
      optionButtons[0].click();
    }
  });
  options.addEventListener('click', event => {
    const optionButton = event.target.closest('.item-select-option');
    if (!optionButton) return;
    select.value = optionButton.dataset.itemId;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  options.addEventListener('keydown', event => {
    const optionButtons = [...options.querySelectorAll('.item-select-option')];
    const currentIndex = optionButtons.indexOf(event.target.closest('.item-select-option'));
    if (event.key === 'Escape') {
      event.preventDefault();
      closeItemPicker(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      optionButtons[(currentIndex + direction + optionButtons.length) % optionButtons.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      optionButtons[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      optionButtons[optionButtons.length - 1]?.focus();
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!event.composedPath().includes(picker)) closeItemPicker();
  });
}


function bindEditorEvents() {
  bindItemPickerEvents();
  $('#editor-content').addEventListener('input', saveTeamBank);
  $('#editor-content').addEventListener('change', saveTeamBank);
  $('#add-pokemon').addEventListener('click', () => {
    addPokemon().catch(error => showToast(error.message));
  });
  document.querySelectorAll('.team-select-button').forEach(button => button.addEventListener('click', () => {
    selectTeam(Number(button.dataset.teamIndex)).catch(error => showToast(error.message));
  }));
  $('#team-view-toggle').addEventListener('click', () => setTeamTextVisible(!state.teamTextVisible));
  $('#team-text').addEventListener('input', () => {
    clearTimeout(teamTextRefreshTimeout);
    teamTextRefreshRevision += 1;
  });
  $('#save-team-text').addEventListener('click', async event => {
    const button = event.currentTarget;
    const status = $('#team-text-status');
    button.disabled = true;
    status.textContent = '';
    status.classList.remove('error');
    try {
      const { team } = await api('/api/team-import', {
        method: 'POST',
        body: JSON.stringify({ text: $('#team-text').value, facility: state.facility }),
      });
      state.team = ensureTeamDefaults(team);
      state.selected = 0;
      saveTeamBank();
      renderRoster();
      await renderEditor();
      status.textContent = `Saved ${team.length} Pokémon to Team ${state.selectedTeam + 1}.`;
    } catch (error) {
      status.textContent = error.message;
      status.classList.add('error');
    } finally {
      button.disabled = false;
    }
  });
  $('#team-name-input').addEventListener('input', event => {
    if (!state.teamBank) return;
    const value = event.target.value.slice(0, 24);
    if (event.target.value !== value) event.target.value = value;
    state.teamBank.names[state.selectedTeam] = value;
    saveTeamBank();
  });
  $('#species-search').addEventListener('input', renderSpeciesOptions);
  $('#species-search').addEventListener('keydown', handleSpeciesSearchKey);
  $('#species-sort-stat').addEventListener('change', renderSpeciesOptions);
  $('#species-sort-direction').addEventListener('change', renderSpeciesOptions);
  $('#nickname-input').addEventListener('input', event => {
    state.team[state.selected].name = event.target.value.slice(0, 18);
    renderRoster();
  });
  $('#item-select').addEventListener('change', event => {
    const item = state.dex.items.find(entry => entry.id === event.target.value);
    state.team[state.selected].item = item?.name || '';
    renderItemPicker(event.target.value);
    closeItemPicker(true);
    updateItemDetail(event.target.value);
    renderRoster();
  });
  $('#ability-select').addEventListener('change', event => {
    state.team[state.selected].ability = event.target.value;
    updateAbilityDetail(event.target.value);
  });
  $('#nature-select').addEventListener('change', event => {
    state.team[state.selected].nature = event.target.value;
    renderCalculatedStats(state.team[state.selected], getSpecies(state.team[state.selected]));
  });
  $('#shiny-toggle').addEventListener('change', event => {
    const set = state.team[state.selected];
    set.shiny = event.target.checked;
    setPokemonSprite($('#editor-sprite'), { ...getSpecies(set), shiny: set.shiny });
    renderRoster();
  });
  $('#sample-team').addEventListener('click', async () => {
    try {
      state.team = ensureTeamDefaults(await defaultTeamFor(state.facility));
      state.selected = 0;
      resetSpeciesSearch();
      $('#species-sort-stat').value = 'name';
      $('#species-sort-direction').value = 'asc';
      renderRoster();
      await renderEditor();
    } catch (error) {
      showToast(error.message);
    }
  });
}

function formatName(pokemon) {
  return pokemon.name && pokemon.name !== pokemon.species ? pokemon.name : pokemon.species;
}

function activePokemon(side, { includeFallback = true } = {}) {
  const active = side.team.find(pokemon => pokemon.active);
  if (active) return active;
  if (side.actions?.kind === 'switch') return side.team.find(pokemon => pokemon.fainted) || null;
  if (!includeFallback) return null;
  return side.team.find(pokemon => !pokemon.fainted) || side.team[0] || null;
}

function setHealthBar(element, pokemon) {
  const percent = pokemon.maxhp ? Math.max(0, Math.min(100, (pokemon.hp / pokemon.maxhp) * 100)) : 0;
  element.style.width = `${percent}%`;
  element.classList.toggle('medium', percent <= 50 && percent > 20);
  element.classList.toggle('low', percent <= 20);
}

function positionBattleHud(prefix) {
  const side = $(`#${prefix}-sprite`).closest('.battle-side');
  const sprite = $(`#${prefix}-sprite`);
  const hud = side.querySelector('.battle-mon-info');
  if (sprite.hidden || !hud) return;

  const sideRect = side.getBoundingClientRect();
  const spriteRect = sprite.getBoundingClientRect();
  if (!sideRect.width || !spriteRect.width || !spriteRect.height) return;
  const sideStyle = getComputedStyle(side);
  const borderLeft = Number.parseFloat(sideStyle.borderLeftWidth) || 0;
  const borderRight = Number.parseFloat(sideStyle.borderRightWidth) || 0;
  const borderTop = Number.parseFloat(sideStyle.borderTopWidth) || 0;
  const paddingLeft = Number.parseFloat(sideStyle.paddingLeft) || 0;
  const paddingRight = Number.parseFloat(sideStyle.paddingRight) || 0;
  const paddingTop = Number.parseFloat(sideStyle.paddingTop) || 0;
  const contentLeft = sideRect.left + borderLeft + paddingLeft;
  const contentTop = sideRect.top + borderTop + paddingTop;
  const contentWidth = sideRect.width - borderLeft - borderRight - paddingLeft - paddingRight;
  const contentCenter = contentLeft + contentWidth / 2;
  const spriteCenter = spriteRect.left + spriteRect.width / 2;
  const hudTop = spriteRect.top - contentTop - hud.offsetHeight - 8;
  const horizontalShift = spriteCenter - contentCenter;
  const horizontalTransform = horizontalShift < 0
    ? `calc(-50% - ${Math.abs(horizontalShift)}px)`
    : `calc(-50% + ${horizontalShift}px)`;

  hud.style.left = '50%';
  hud.style.right = 'auto';
  hud.style.top = `${prefix === 'opponent' ? Math.max(8, hudTop) : hudTop}px`;
  hud.style.transform = `translateX(${horizontalTransform})`;
}

// The battle window must leave room for the hazard row under the Pokémon's feet. If the window (or the live
// feed covering its lower edge) does not, the window grows taller instead of hiding the hazards.
const HAZARD_ROOM_MARGIN_PX = 8;
// The hazard row (Spikes, Toxic Spikes, Sticky Web) sits this much above the sprite's feet.
const HAZARD_ROW_LIFT_PX = 22;
const BATTLE_WINDOW_MAX_GROWTH_PX = 120;

// The lowest screen y that is really part of the battle window: the arena's bottom edge, or the top of the
// live feed panel if that panel overlaps the arena.
function battleWindowBottom() {
  const arena = $('#arena');
  const arenaRect = arena.getBoundingClientRect();
  let feed = $('#battle-log');
  while (feed.parentElement && !feed.parentElement.contains(arena)) feed = feed.parentElement;
  const feedTop = feed.getBoundingClientRect().top;
  return feedTop > arenaRect.top && feedTop < arenaRect.bottom ? feedTop : arenaRect.bottom;
}

function resetBattleWindow() {
  const arena = $('#arena');
  arena.style.minHeight = '';
  delete arena.dataset.extraHeight;
}

// Makes the arena `px` taller (up to a limit). Returns a function that undoes it, or null if it can't grow.
function growBattleWindow(px) {
  const arena = $('#arena');
  const grown = Number(arena.dataset.extraHeight) || 0;
  const add = Math.min(Math.ceil(px), BATTLE_WINDOW_MAX_GROWTH_PX - grown);
  if (add < 1) return null;
  const previousMinHeight = arena.style.minHeight;
  arena.style.minHeight = `${Math.round(arena.getBoundingClientRect().height + add)}px`;
  arena.dataset.extraHeight = String(grown + add);
  return () => {
    arena.style.minHeight = previousMinHeight;
    arena.dataset.extraHeight = String(grown);
  };
}

function positionBattleFieldVisuals(prefix) {
  const side = $(`#${prefix}-sprite`).closest('.battle-side');
  const sprite = $(`#${prefix}-sprite`);
  const hazards = $(`#${prefix}-hazards`);
  if (!side || !sprite || sprite.hidden || !hazards || hazards.hidden) return;

  let sideRect = side.getBoundingClientRect();
  let spriteRect = sprite.getBoundingClientRect();
  if (!sideRect.width || !sideRect.height || !spriteRect.width || !spriteRect.height) return;
  const width = Math.max(0, Math.min(170, sideRect.width - 8));
  const height = hazards.offsetHeight || 42;
  const enemyLayerOffset = prefix === 'opponent' ? 26 : 0;
  const shortfall = () => {
    spriteRect = sprite.getBoundingClientRect();
    return spriteRect.bottom + enemyLayerOffset - HAZARD_ROW_LIFT_PX + height / 2 + HAZARD_ROOM_MARGIN_PX - battleWindowBottom();
  };
  const missing = shortfall();
  if (missing > 0) {
    const undo = growBattleWindow(missing);
    // Only keep the extra height if it actually made room (some layouts move the sprite down with it).
    if (undo && shortfall() >= missing - 1) undo();
    else if (undo) {
      positionBattleHud('player');
      positionBattleHud('opponent');
    }
    sideRect = side.getBoundingClientRect();
    spriteRect = sprite.getBoundingClientRect();
  }
  const centerX = spriteRect.left + spriteRect.width / 2 - sideRect.left;
  const left = Math.max(width / 2 + 4, Math.min(sideRect.width - width / 2 - 4, centerX));
  const maxTop = Math.max(0, battleWindowBottom() - sideRect.top - height - HAZARD_ROOM_MARGIN_PX);
  const top = Math.max(0, Math.min(maxTop,
    spriteRect.bottom - sideRect.top - height / 2 + enemyLayerOffset - HAZARD_ROW_LIFT_PX));
  hazards.style.width = `${width}px`;
  hazards.style.left = `${left}px`;
  hazards.style.top = `${top}px`;
  // Stealth Rock's rocks float around the middle of the Pokémon, not at its feet: how far the
  // sprite's centre is from the row's centre.
  const spriteMiddle = spriteRect.top + spriteRect.height / 2 - sideRect.top;
  hazards.style.setProperty('--sprite-middle-offset', `${Math.round(spriteMiddle - (top + height / 2))}px`);
}
function positionFieldScreenBadge(prefix) {
  const header = $('.arena-top');
  const sprite = $(`#${prefix}-sprite`);
  const group = $(`#${prefix}-screen-status`);
  if (!header || !sprite || !group || group.hidden) return;

  const headerRect = header.getBoundingClientRect();
  const spriteRect = sprite.getBoundingClientRect();
  if (!headerRect.width || !spriteRect.width) return;
  const groupWidth = group.getBoundingClientRect().width;
  const desired = spriteRect.left + spriteRect.width / 2 - headerRect.left;
  const nameRight = header.firstElementChild.getBoundingClientRect().right - headerRect.left;
  const turnLeft = $('.turn-badge').getBoundingClientRect().left - headerRect.left;
  const safeMin = nameRight + groupWidth / 2 + 7;
  const safeMax = turnLeft - groupWidth / 2 - 7;
  const fallback = prefix === 'player' ? headerRect.width * 0.3 : headerRect.width * 0.7;
  const center = safeMin <= safeMax
    ? Math.max(safeMin, Math.min(safeMax, desired))
    : Math.max(groupWidth / 2 + 3, Math.min(headerRect.width - groupWidth / 2 - 3, fallback));
  group.style.left = `${center}px`;
}

function positionBattleFieldVisualsAll() {
  for (const prefix of ['player', 'opponent']) {
    positionBattleFieldVisuals(prefix);
    positionFieldScreenBadge(prefix);
    positionVolatileVisuals(prefix);
  }
  positionSideWalls();
}

function renderSide(side, pokemon, prefix) {
  const nameElement = $(`#${prefix}-active-name`);
  const health = $(`#${prefix}-health`);
  const hp = $(`#${prefix}-hp`);
  const status = $(`#${prefix}-status`);
  const sprite = $(`#${prefix}-sprite`);
  const info = sprite.closest('.battle-side').querySelector('.battle-mon-info');
  const shadow = $(`#${prefix}-shadow`);
  if (!pokemon) {
    resetBattleSpriteMotion(sprite);
    info.hidden = true;
    nameElement.textContent = '';
    hp.textContent = '';
    status.textContent = '';
    status.className = 'battle-status';
    status.title = '';
    health.style.width = '0%';
    health.classList.remove('medium', 'low');
    renderBattleTypes(null, prefix);
    $(`#${prefix}-effects`).replaceChildren();
    setHoverPokemon(null, prefix);
    sprite.classList.remove('fainting', 'recalling', 'pokemon-entering');
    sprite.hidden = true;
    sprite.removeAttribute('src');
    sprite.removeAttribute('alt');
    sprite.onerror = null;
    sprite.dataset.spriteSpecies = '';
    shadow.hidden = true;
    shadow.classList.remove('fainting-shadow');
    clearBattleVolatileVisuals(prefix);
    return;
  }
  info.hidden = false;
  shadow.hidden = false;
  resetBattleSpriteMotion(sprite);
  // The player's own disguised Zoroark appears on the field as the Pokémon it copies (name, sprite,
  // types), as in Showdown; the hover card, party and moves stay its own.
  const shown = pokemon.illusion ? { ...pokemon, ...pokemon.illusion } : pokemon;
  nameElement.textContent = formatName(shown);
  hp.textContent = `${hpPercent(pokemon.hp, pokemon.maxhp)}%`;
  status.textContent = pokemon.status ? battleStatusCode(pokemon.status) : '—';
  status.className = `battle-status${pokemon.status ? ` status-${pokemon.status}` : ''}`;
  status.title = pokemon.status ? statusName(pokemon.status) : '';
  renderBattleTypes(shown, prefix);
  renderBattleEffects(pokemon, $(`#${prefix}-effects`));
  setHoverPokemon(pokemon, prefix);
  setHealthBar(health, pokemon);
  const isPlayer = prefix === 'player';
  sprite.classList.remove('fainting', 'recalling', 'pokemon-entering');
  $(`#${prefix}-shadow`).classList.remove('fainting-shadow');
  setPokemonSprite(sprite, shown, isPlayer);
  sprite.hidden = Boolean(pokemon.fainted);
  sprite.alt = shown.species;
  renderBattleVolatileVisuals(pokemon, prefix);
  positionBattleHud(prefix);
  positionBattleFieldVisuals(prefix);
  positionFieldScreenBadge(prefix);
}

function renderBattleTypes(pokemon, prefix) {
  const container = $(`#${prefix}-types`);
  const types = Array.isArray(pokemon?.types) ? pokemon.types : [];
  container.replaceChildren(...types.map(type => makeTypeChip(type, { battle: true })));
  // The chips only show letters, so the full type names are given to screen readers here.
  const owner = prefix === 'player' ? 'Your' : "Opponent's";
  container.setAttribute('aria-label', `${owner} current types${types.length ? `: ${types.join(' / ')}` : ''}`);
}

function setRandomBattleBackground() {
  const choices = BATTLE_BACKGROUNDS.filter(background => background !== lastBattleBackground);
  const background = choices[Math.floor(Math.random() * choices.length)];
  $('#arena').style.setProperty('--arena-background', `url("/backgrounds/${background}")`);
  lastBattleBackground = background;
}

function resetBattleSpriteMotion(sprite) {
  sprite.dataset.animationEpoch = String((Number(sprite.dataset.animationEpoch) || 0) + 1);
  for (const animation of sprite.getAnimations()) animation.cancel();
  sprite.style.transform = '';
  sprite.style.opacity = '';
}

function clearBattleMoveEffects() {
  $('#move-effect-layer').replaceChildren();
}

function resetBattleAnimationState() {
  for (const prefix of ['player', 'opponent']) {
    const sprite = $(`#${prefix}-sprite`);
    sprite.classList.remove('fainting', 'recalling', 'pokemon-entering');
    $(`#${prefix}-shadow`).classList.remove('fainting-shadow');
    resetBattleSpriteMotion(sprite);
    sprite.closest('.battle-side').querySelectorAll('.pokeball-throw').forEach(ball => ball.remove());
    positionBattleHud(prefix);
  }
  clearBattleMoveEffects();
}

let battleHudResizeFrame = 0;
window.addEventListener('resize', () => {
  if (!state.battle) return;
  cancelAnimationFrame(battleHudResizeFrame);
  battleHudResizeFrame = requestAnimationFrame(() => {
    resetBattleWindow(); // the natural height changed with the screen; grow again only if hazards still need it
    positionBattleHud('player');
    positionBattleHud('opponent');
    positionBattleFieldVisualsAll();
  });
});

// Remembers the Pokémon each side of the arena is showing right now; the hover card reads it.
function setHoverPokemon(pokemon, prefix) {
  hoverPokemon[prefix] = pokemon;
  if (hoverCard.key === `active:${prefix}`) refreshHoverCard();
}

function renderFieldState(field = {}) {
  const arena = $('#arena');
  const weather = String(field.weather || '').toLowerCase();
  // Cloud Nine / Air Lock: the weather is still up (and counting down) but has no effect.
  const suppressedBy = weather
    ? [field.weatherSuppressors?.player, field.weatherSuppressors?.opponent].filter(Boolean)
    : [];
  const durationLabel = turns => Number.isFinite(turns) && turns > 0
    ? ` · ${turns} ${turns === 1 ? 'turn' : 'turns'}`
    : '';
  const weatherNames = {
    raindance: 'Rain',
    sunnyday: 'Harsh sunlight',
    sandstorm: 'Sandstorm',
    hail: 'Hail',
  };
  renderShowdownFieldVisuals(suppressedBy.length ? '' : weather, Boolean(field.trickRoom), Boolean(field.gravity));

  const badges = [];
  if (weatherNames[weather]) {
    const turns = durationLabel(field.weatherTurns);
    const suppressed = suppressedBy.length > 0;
    badges.push({
      label: `${weatherNames[weather]}${turns}`,
      className: `field-badge field-weather weather-${weather}${suppressed ? ' weather-suppressed' : ''}`,
      title: suppressed
        ? `${weatherNames[weather]}${turns} · no effect while ${[...new Set(suppressedBy)].join(' / ')} is in play`
        : `${weatherNames[weather]}${turns}`,
    });
  }
  if (field.trickRoom) {
    const turns = durationLabel(field.trickRoomTurns);
    badges.push({ label: `Trick Room${turns}`, className: 'field-badge field-trick-room', title: `Turn order is reversed by Trick Room${turns}.` });
  }
  if (field.gravity) {
    const turns = durationLabel(field.gravityTurns);
    badges.push({ label: `Gravity${turns}`, className: 'field-badge field-gravity', title: `Gravity grounds every Pokémon and raises accuracy${turns}.` });
  }
  if (field.magicRoom) {
    const turns = durationLabel(field.magicRoomTurns);
    badges.push({ label: `Magic Room${turns}`, className: 'field-badge field-magic-room', title: `Held items have no effect${turns}.` });
  }
  if (field.wonderRoom) {
    const turns = durationLabel(field.wonderRoomTurns);
    badges.push({ label: `Wonder Room${turns}`, className: 'field-badge field-wonder-room', title: `Defense and Sp. Def are swapped${turns}.` });
  }
  const playerHazards = field.hazards?.player || [];
  const opponentHazards = field.hazards?.opponent || [];
  const status = $('#field-status');
  status.replaceChildren(...badges.map(badge => {
    const element = document.createElement('span');
    element.className = badge.className;
    element.textContent = badge.label;
    element.title = badge.title;
    return element;
  }));
  for (const [side, label] of [['player', 'Your'], ['opponent', "The opponent's"]]) {
    const container = $(`#${side}-screen-status`);
    const screens = field.screens?.[side] || [];
    const signature = screens.map(screen => `${screen.id}:${screen.turns ?? ''}`).join(',');
    if (container.dataset.screens !== signature) {
      container.dataset.screens = signature;
      container.replaceChildren(...screens.map(screen => {
        const turns = durationLabel(screen.turns);
        const element = document.createElement('span');
        element.className = `field-badge field-screen field-screen-${screen.id} field-screen-${side}`;
        element.textContent = `${screen.name}${turns}`;
        element.title = `${label} ${screen.name} is active${turns}.`;
        return element;
      }));
    }
    container.hidden = !screens.length;
    // Showdown draws Reflect / Light Screen / Safeguard / Mist as a wall in front of that side.
    renderSideWalls(side, screens.map(screen => screen.id));
  }
  renderHazards(opponentHazards, $('#opponent-hazards'));
  renderHazards(playerHazards, $('#player-hazards'));
}

function renderShowdownFieldVisuals(weather, trickRoom, gravity = false) {
  const layer = $('#field-visual-layer');
  const weatherSources = {
    raindance: 'weather-gen6-raindance',
    sunnyday: 'weather-gen6-sunnyday',
    sandstorm: 'weather-gen6-sandstorm',
    hail: 'weather-gen6-hail',
  };
  const activeWeather = weatherSources[weather] || '';
  const next = `${activeWeather}|${trickRoom ? 'trickroom' : ''}|${gravity ? 'gravity' : ''}`;
  if (layer.dataset.visual === next) return;
  layer.dataset.visual = next;
  layer.replaceChildren();
  const staticWeatherAssets = {
    raindance: 'weather-raindance.jpg',
    sunnyday: 'weather-sunnyday.jpg',
    sandstorm: 'weather-sandstorm.png',
    hail: 'weather-hail.png',
  };
  if (activeWeather && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const video = document.createElement('video');
    video.className = 'showdown-weather-video';
    video.autoplay = true;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('aria-hidden', 'true');
    const webm = document.createElement('source');
    webm.src = `/vendor/showdown/fx/${activeWeather}.webm`;
    webm.type = 'video/webm';
    const mp4 = document.createElement('source');
    mp4.src = `/vendor/showdown/fx/${activeWeather}.mp4`;
    mp4.type = 'video/mp4';
    video.append(webm, mp4);
    layer.append(video);
    video.play().catch(() => { });
  } else if (activeWeather) {
    const image = document.createElement('img');
    image.className = 'showdown-field-image';
    image.src = `/vendor/showdown/fx/${staticWeatherAssets[weather]}`;
    image.alt = '';
    layer.append(image);
  }
  if (trickRoom) {
    const image = document.createElement('img');
    image.className = 'showdown-field-image showdown-trick-room';
    image.src = '/vendor/showdown/fx/weather-trickroom.png';
    image.alt = '';
    layer.append(image);
  }
  if (gravity) {
    const image = document.createElement('img');
    image.className = 'showdown-field-image showdown-gravity';
    image.src = '/vendor/showdown/fx/weather-gravity.png';
    image.alt = '';
    layer.append(image);
  }
}

function renderHazards(hazards, container) {
  const signature = hazards.map(hazard => `${hazard.id}:${hazard.layers}`).join(',');
  if (container.dataset.hazards === signature) return;
  container.dataset.hazards = signature;
  container.replaceChildren();
  container.hidden = !hazards.length;
  // Showdown's far side (the opponent) mirrors x offsets (side.leftof).
  const mirror = container.id === 'opponent-hazards' ? -1 : 1;
  for (const hazard of hazards) {
    const effect = FIELD_EFFECTS[hazard.id];
    const images = effect?.images?.(hazard.layers) ?? [];
    // A laid-out hazard (Stealth Rock's scattered rocks) is drawn as one positioned cluster.
    const cluster = effect?.layout ? document.createElement('span') : null;
    if (cluster) {
      cluster.className = `hazard-cluster hazard-cluster-${hazard.id}`;
      cluster.title = hazard.name;
      container.append(cluster);
    }
    images.forEach((asset, index) => {
      const image = document.createElement('img');
      image.className = `showdown-hazard hazard-${hazard.id}`;
      image.src = `/vendor/showdown/fx/${asset}`;
      image.alt = '';
      image.title = `${hazard.name}${hazard.layers > 1 ? ` · ${hazard.layers} layers` : ''}`;
      image.style.setProperty('--hazard-index', String(index));
      image.setAttribute('aria-hidden', 'true');
      const spot = effect?.layout?.[index];
      if (cluster && spot) {
        image.style.left = `calc(50% + ${mirror * spot.x - spot.width / 2}px)`;
        image.style.bottom = `${48 + spot.y - spot.height / 2}px`; // 48: the cluster's top rock line
        image.style.width = `${spot.width}px`;
        image.style.height = `${spot.height}px`;
        cluster.append(image);
      } else {
        container.append(image);
      }
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        image.animate([
          { opacity: 0, transform: 'translateY(8px) scale(.65)' },
          { opacity: getComputedStyle(image).opacity, transform: 'translateY(0) scale(1)' },
        ], { duration: 280, easing: 'ease-out' });
      }
    });
  }
}

function triggerMoveVisual(line, transitioning = false, userCandidates = []) {
  const parts = line.split('|');
  // As in Showdown's animateMove: a move with no target plays no animation.
  if (parts.includes('[notarget]')) return 0;
  const userSide = parts[2]?.startsWith('p1') ? 'player' : 'opponent';
  const defaultTargetSide = userSide === 'player' ? 'opponent' : 'player';
  const targetSlot = parts[4]?.match(/^p([12])/i)?.[1];
  const targetSide = targetSlot ? (targetSlot === '1' ? 'player' : 'opponent') : defaultTargetSide;
  const animationMoveId = toId(parts.find(part => part.startsWith('[anim] '))?.slice(7) || parts[3]);
  const move = state.movesById.get(animationMoveId) || state.movesById.get(toId(parts[3]));
  if (!move) return 0;
  const target = ['self', 'allySide'].includes(move.target) ? userSide : targetSide;
  // The log only says "Hidden Power"; the Pokémon's own Hidden Power type picks the animation.
  let animationId = animationMoveId;
  if (animationMoveId === 'hiddenpower') {
    const hiddenPower = userCandidates.map(mon => mon?.moves?.find(entry => entry.id === 'hiddenpower')).find(entry => entry?.type);
    const typedId = hiddenPower ? `hiddenpower${toId(hiddenPower.type)}` : '';
    if (typedId && window.BattleMoveAnims?.[typedId]) animationId = typedId;
  }
  // Returns how long the animation lasts (ms) so the log can wait for it to finish.
  return playShowdownMove(animationId, userSide, target, {
    missed: parts.includes('[miss]') && target !== userSide,
    keepAttackerHome: animationMoveId === 'extremespeed' ||
      (transitioning && ['meteormash', 'doubleedge', 'flail'].includes(animationMoveId)),
  }) || 0;
}

function triggerMovePreparation(line, side, stack = 0) {
  const parts = line.split('|');
  const moveName = parts[3]?.replace(/^move:\s*/i, '');
  const move = state.movesById.get(toId(moveName));
  const focus = toId(moveName) === 'focuspunch';
  showFloatingBattleText(side, focus ? 'FOCUSING!' : 'CHARGING!', focus ? 'float-focus' : 'float-charge', stack);
  if (!move) return;
  playShowdownPrepare(toId(moveName), side, side === 'player' ? 'opponent' : 'player');
}

function showFloatingHpChange(side, percent, isHealing, stack = 0) {
  if (!percent) return;
  const sprite = $(`#${side}-sprite`);
  if (sprite.hidden) return;
  const spriteRect = sprite.getBoundingClientRect();
  const arenaRect = $('#arena').getBoundingClientRect();
  const layer = $('#battle-float-layer');
  const floating = document.createElement('span');
  floating.className = `battle-float-text ${isHealing ? 'float-healing' : 'float-damage'}`;
  floating.textContent = `${isHealing ? '+' : '-'}${percent}%`;
  floating.style.left = `${spriteRect.left - arenaRect.left + spriteRect.width / 2}px`;
  floating.style.top = `${spriteRect.top - arenaRect.top + spriteRect.height * 0.3 - (stack % 3) * 18}px`;
  layer.append(floating);
  setTimeout(() => floating.remove(), 1100);
}

function showFloatingBattleText(side, text, className, stack = 0) {
  const sprite = $(`#${side}-sprite`);
  if (sprite.hidden) return;
  const spriteRect = sprite.getBoundingClientRect();
  const arenaRect = $('#arena').getBoundingClientRect();
  const floating = document.createElement('span');
  floating.className = `battle-float-text ${className}`;
  floating.textContent = text;
  floating.style.left = `${spriteRect.left - arenaRect.left + spriteRect.width / 2}px`;
  floating.style.top = `${spriteRect.top - arenaRect.top + spriteRect.height * 0.3 - (stack % 3) * 18}px`;
  $('#battle-float-layer').append(floating);
  setTimeout(() => floating.remove(), 1100);
}

function renderBattleEffects(pokemon, container) {
  container.replaceChildren();
  for (const [stat, value] of Object.entries(pokemon.boosts || {})) {
    if (!value) continue;
    const stage = document.createElement('span');
    stage.className = `effect-chip effect-stage ${value > 0 ? 'stage-up' : 'stage-down'}`;
    stage.textContent = `${statName(stat)} ${value > 0 ? '+' : ''}${value}`;
    stage.title = `${statName(stat)} ${value > 0 ? 'raised' : 'lowered'} ${Math.abs(value)} ${Math.abs(value) === 1 ? 'stage' : 'stages'}`;
    container.append(stage);
  }
  // One label per active volatile, as Showdown's statbar shows it (VOLATILE_EFFECTS in battle-data.js).
  for (const id of VOLATILE_IDS) {
    const chip = volatileChip(id, pokemon.volatiles?.[id]);
    if (!chip) continue;
    const element = document.createElement('span');
    element.className = `effect-chip effect-volatile effect-${chip.tone}`;
    element.textContent = chip.label;
    element.title = chip.title;
    container.append(element);
  }
}

// ---- Volatile visuals: the little pictures that go with an effect (seed orbs, the Substitute doll) ----
// Styles for the pieces below live here, next to the code that builds them.
const BATTLE_EFFECT_CSS = `
.substitute-doll { position: absolute; z-index: 5; pointer-events: none; transform: translateX(-50%); transition: opacity .25s ease, translate .25s ease; }
.substitute-doll img { display: block; height: 100%; width: auto; image-rendering: pixelated; }
.substitute-doll.entering img { animation: substitute-drop .5s ease-out both; }
.substitute-doll.leaving img { animation: substitute-lift .5s ease-in both; }
.substitute-doll.hit img { animation: substitute-hit .28s ease-in-out; }
.battle-volatile-layer.sub-aside .substitute-doll { opacity: .5; translate: var(--sub-aside-shift, -50px) 0; }
#player-sprite.has-substitute, #opponent-sprite.has-substitute { opacity: .3; }
@keyframes substitute-drop { from { opacity: 0; transform: translateY(-50px); } to { opacity: 1; transform: none; } }
@keyframes substitute-lift { from { opacity: 1; transform: none; } to { opacity: 0; transform: translateY(-50px); } }
@keyframes substitute-hit { 0%, 100% { transform: none; } 25% { transform: translateX(-4px) rotate(-3deg); } 75% { transform: translateX(4px) rotate(3deg); } }
@media (prefers-reduced-motion: reduce) { .substitute-doll img { animation: none !important; } }
`;
function injectStyles(id, css) {
  if (document.getElementById(id)) return;
  const style = document.createElement('style');
  style.id = id;
  style.textContent = css;
  document.head.append(style);
}
injectStyles('battle-effect-styles', BATTLE_EFFECT_CSS);

// Used when the substitute sprite is not in /sprites/gen5, so there is always a doll to show.
const SUBSTITUTE_FALLBACK_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 48"><g stroke="#5b4a3a" stroke-width="2" fill="#e8c98a" stroke-linejoin="round">' +
  '<ellipse cx="7" cy="32" rx="4" ry="6"/><ellipse cx="33" cy="32" rx="4" ry="6"/><rect x="9" y="26" width="22" height="16" rx="7"/>' +
  '<ellipse cx="20" cy="16" rx="13" ry="12"/></g><circle cx="15" cy="15" r="2" fill="#2b2118"/><circle cx="25" cy="15" r="2" fill="#2b2118"/>' +
  '<path d="M16 21q4 3 8 0" stroke="#2b2118" stroke-width="1.5" fill="none"/></svg>',
)}`;
const SEED_ORB_OFFSETS = [[-25, -26], [28, -18], [7, 17]];

function getVolatileLayer(side, prefix) {
  let layer = side.querySelector('.battle-volatile-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'battle-volatile-layer';
    layer.setAttribute('aria-hidden', 'true');
    side.append(layer);
  }
  layer.style.setProperty('--sub-aside-shift', prefix === 'player' ? '-50px' : '50px');
  return layer;
}

// How each named visual in VOLATILE_EFFECTS appears and disappears. Positions are set by positionVolatileVisuals.
const VOLATILE_VISUALS = {
  seeds: {
    add(layer) {
      SEED_ORB_OFFSETS.forEach(([dx, dy], index) => {
        const orb = document.createElement('img');
        orb.className = 'leech-seed-orb';
        orb.src = '/vendor/showdown/fx/energyball.png';
        orb.alt = '';
        orb.dataset.dx = String(dx);
        orb.dataset.dy = String(dy);
        orb.style.setProperty('--orb-index', String(index));
        layer.append(orb);
      });
    },
    remove(layer) {
      layer.querySelectorAll('.leech-seed-orb').forEach(orb => orb.remove());
    },
  },
  substitute: {
    add(layer, prefix, { animate }) {
      const doll = document.createElement('div');
      doll.className = `substitute-doll${animate ? ' entering' : ''}`;
      const image = document.createElement('img');
      image.alt = '';
      image.src = `/sprites/gen5/${prefix === 'player' ? 'gen5ani-back' : 'gen5ani'}/substitute.gif`;
      image.onerror = () => { image.onerror = null; image.src = SUBSTITUTE_FALLBACK_SRC; };
      doll.append(image);
      layer.append(doll);
    },
    remove(layer, prefix, { animate }) {
      const doll = layer.querySelector('.substitute-doll:not(.leaving)');
      if (!doll) return;
      if (!animate) { doll.remove(); return; }
      doll.classList.remove('entering', 'hit');
      doll.classList.add('leaving');
      setTimeout(() => doll.remove(), 550);
    },
  },
};

// Brings a side's visuals in line with its Pokémon's volatile effects. Only what changed is added or
// removed, so the final end-of-turn render never replays an animation that already played.
function renderBattleVolatileVisuals(pokemon, prefix, { animate = false } = {}) {
  const sprite = $(`#${prefix}-sprite`);
  const side = sprite.closest('.battle-side');
  const layer = getVolatileLayer(side, prefix);
  const active = sprite.hidden ? [] : VOLATILE_IDS.filter(id => VOLATILE_EFFECTS[id].visual && isVolatileActive(pokemon?.volatiles?.[id]));
  const previous = (layer.dataset.visuals || '').split(',').filter(Boolean);
  for (const id of previous) {
    if (!active.includes(id)) VOLATILE_VISUALS[VOLATILE_EFFECTS[id].visual]?.remove(layer, prefix, { animate });
  }
  for (const id of active) {
    if (!previous.includes(id)) VOLATILE_VISUALS[VOLATILE_EFFECTS[id].visual]?.add(layer, prefix, { animate });
  }
  layer.dataset.visuals = active.join(',');
  if (!active.includes('substitute')) layer.classList.remove('sub-aside');
  sprite.classList.toggle('has-substitute', active.includes('substitute') && !layer.classList.contains('sub-aside'));
  positionVolatileVisuals(prefix);
}

function positionVolatileVisuals(prefix) {
  const sprite = $(`#${prefix}-sprite`);
  const side = sprite.closest('.battle-side');
  const layer = side?.querySelector('.battle-volatile-layer');
  if (!layer || sprite.hidden) return;
  const sideRect = side.getBoundingClientRect();
  const spriteRect = sprite.getBoundingClientRect();
  if (!spriteRect.width || !spriteRect.height) return;
  const centerX = spriteRect.left + spriteRect.width / 2 - sideRect.left;
  const centerY = spriteRect.top + spriteRect.height / 2 - sideRect.top;
  layer.querySelectorAll('.leech-seed-orb').forEach(orb => {
    orb.style.left = `${centerX + Number(orb.dataset.dx) - 9}px`;
    orb.style.top = `${centerY + Number(orb.dataset.dy) - 9}px`;
  });
  const doll = layer.querySelector('.substitute-doll');
  if (doll) {
    const height = Math.max(44, Math.min(84, spriteRect.height * 0.5));
    doll.style.height = `${height}px`;
    doll.style.left = `${centerX}px`;
    doll.style.top = `${spriteRect.bottom - sideRect.top - height + 6}px`;
  }
}

function clearBattleVolatileVisuals(prefix) {
  const sprite = $(`#${prefix}-sprite`);
  const layer = sprite.closest('.battle-side')?.querySelector('.battle-volatile-layer');
  if (layer) {
    layer.replaceChildren();
    layer.dataset.visuals = '';
    layer.classList.remove('sub-aside');
  }
  sprite.classList.remove('has-substitute');
}

// A Pokémon behind a Substitute steps out to use a move (the doll slides aside) and goes back after.
function setSubstituteAside(prefix, aside) {
  const sprite = $(`#${prefix}-sprite`);
  const layer = sprite.closest('.battle-side')?.querySelector('.battle-volatile-layer');
  if (!layer || !(layer.dataset.visuals || '').split(',').includes('substitute')) return;
  layer.classList.toggle('sub-aside', aside);
  sprite.classList.toggle('has-substitute', !aside);
}

function pulseSubstitute(prefix) {
  const doll = $(`#${prefix}-sprite`).closest('.battle-side')?.querySelector('.substitute-doll:not(.leaving)');
  if (!doll) return;
  doll.classList.remove('entering', 'hit');
  void doll.offsetWidth; // restart the animation if it is hit twice in a row
  doll.classList.add('hit');
  setTimeout(() => doll.classList.remove('hit'), 300);
}

function statusName(status) {
  return ({
    brn: 'BURN', frz: 'FROZEN', par: 'PARALYSIS',
    psn: 'POISON', slp: 'SLEEP', tox: 'TOXIC',
  })[status] || titleCase(status).toUpperCase();
}

function battleStatusCode(status) {
  return ({
    brn: 'BRN', frz: 'FRZ', par: 'PAR', psn: 'PSN',
    slp: 'SLP', tox: 'TOX',
  })[status] || statusName(status);
}

// ---- Hover card: ONE tooltip for the Pokémon in the arena and for the team icons -----------
// It lives on <body> with position: fixed, so no panel, overflow clip or the live feed can cover it.
// The player's team icons and the arena Pokémon show the same card: stats, item, ability and moves.
const HOVER_CARD_CSS = `
#hover-card { position: fixed; left: 0; top: 0; z-index: 10000; min-width: 190px; max-width: min(300px, calc(100vw - 16px));
  max-height: calc(100vh - 16px); overflow-x: hidden; overflow-y: auto; padding: 10px 12px; border: 1px solid rgba(255, 255, 255, .22); border-radius: 8px;
  background: rgba(12, 16, 26, .97); color: #eef2f7; font: 12px/1.4 system-ui, sans-serif; box-shadow: 0 8px 24px rgba(0, 0, 0, .5);
  pointer-events: none; }
#hover-card[hidden] { display: none; }
#hover-card .hc-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
#hover-card .hc-name { font-size: 13px; font-weight: 700; }
#hover-card .hc-title { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 7px; min-width: 0; }
#hover-card .hc-types { display: inline-flex; gap: 3px; }
#hover-card .hc-item { display: flex; align-items: center; gap: 6px; }
#hover-card .hc-item-icon { width: 24px; height: 24px; object-fit: contain; image-rendering: pixelated; }
#hover-card .hc-types .type-chip { padding: 1px 4px; font-size: 8px; line-height: 1.3; letter-spacing: .04em; }
#hover-card .hc-meta { font-size: 11px; opacity: .75; white-space: nowrap; }
#hover-card .hc-section { margin-top: 8px; padding-top: 6px; border-top: 1px solid rgba(255, 255, 255, .12); }
#hover-card .hc-label { display: block; margin-bottom: 3px; font-size: 10px; letter-spacing: .08em; opacity: .6; }
#hover-card .hc-row { display: flex; justify-content: space-between; gap: 16px; }
#hover-card .hc-row small { margin-left: 6px; font-weight: 400; opacity: .85; }
#hover-card .hc-ability-name { font-weight: 600; }
#hover-card .hc-ability-desc { line-height: 1.35; }
#hover-card .hc-stat-grid { display: grid; grid-template-columns: auto repeat(3, minmax(34px, auto)); column-gap: 10px; row-gap: 1px;
  font-variant-numeric: tabular-nums; }
#hover-card .hc-stat-grid > :not(:first-child):not(.hc-stat-name) { text-align: right; }
#hover-card .hc-stat-head { font-size: 9px; letter-spacing: .06em; opacity: .5; text-transform: uppercase; }
#hover-card .hc-stat-name { white-space: nowrap; }
#hover-card .hc-stat-base, #hover-card .hc-stat-ev { opacity: .7; }
#hover-card .hc-stat-ev.none { opacity: .35; }
#hover-card .hc-stat-now small { margin-left: 3px; font-size: 10px; }
#hover-card .hc-nature { margin-left: 3px; font-size: 8px; font-style: normal; vertical-align: 1px; }
#hover-card .hc-nature.plus { color: var(--acid, #b6f23d); }
#hover-card .hc-nature.minus { color: var(--coral, #ff6b5e); }
#hover-card .hc-base-strip { display: grid; grid-template-columns: repeat(6, 1fr); gap: 2px; font-variant-numeric: tabular-nums; text-align: center; }
#hover-card .hc-base-cell { display: flex; flex-direction: column; line-height: 1.2; }
#hover-card .hc-base-cell small { font-size: 9px; opacity: .55; }
#hover-card .stage-up b, #hover-card b.stage-up { color: var(--acid, #b6f23d); }
#hover-card .stage-down b, #hover-card b.stage-down { color: var(--coral, #ff6b5e); }
#hover-card .hc-pp { font-variant-numeric: tabular-nums; opacity: .75; }
#hover-card .hc-move-empty { opacity: .55; }
#hover-card .hc-empty { opacity: .65; }
#hover-card .hc-note { margin-top: 2px; font-size: 10px; opacity: .6; }
`;
injectStyles('hover-card-styles', HOVER_CARD_CSS);

const hoverPokemon = { player: null, opponent: null }; // what each side of the arena shows right now
const hoverCard = { key: null, zone: null, targets: null }; // the card that is open, if any
const revealedOpponentAbilities = new Map();

function makeEl(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function hoverSection(label) {
  const section = makeEl('div', 'hc-section');
  section.append(makeEl('span', 'hc-label', label));
  return section;
}

// What the card says. The player's own Pokémon get stats, item, ability and moves with PP; the opponent's
// only what has been revealed (HP, possible abilities, and moves it has used).
function pokemonHoverContent(pokemon, { opponent = false } = {}) {
  const content = document.createDocumentFragment();
  const ratio = hpPercent(pokemon.hp, pokemon.maxhp);
  const condition = pokemon.fainted ? 'Fainted' : opponent ? `${ratio}% HP` : `${pokemon.hp}/${pokemon.maxhp} HP`;
  const head = makeEl('div', 'hc-head');
  // The name with the Pokémon's full current typing beside it (a type change shows too).
  const title = makeEl('span', 'hc-title');
  title.append(makeEl('span', 'hc-name', pokemon.species));
  const types = Array.isArray(pokemon.types) ? pokemon.types : [];
  if (types.length) {
    const typeChips = makeEl('span', 'hc-types');
    typeChips.append(...types.map(type => makeTypeChip(type)));
    title.append(typeChips);
  }
  head.append(
    title,
    makeEl('span', 'hc-meta', [condition, pokemon.status ? statusName(pokemon.status) : ''].filter(Boolean).join(' · ')),
  );
  content.append(head);
  if (!opponent) {
    const stats = playerStatsSection(pokemon);
    const item = hoverSection('ITEM');
    const itemRow = makeEl('div', 'hc-item');
    if (pokemon.item) {
      const known = state.dex.items.find(entry => entry.name === pokemon.item || entry.id === toId(pokemon.item)) ||
        { id: toId(pokemon.item), name: pokemon.item };
      const icon = document.createElement('img');
      icon.className = 'hc-item-icon';
      icon.alt = '';
      setItemIcon(icon, known);
      itemRow.append(icon, makeEl('span', '', known.name));
    } else {
      itemRow.append(makeEl('span', 'hc-empty', 'None'));
    }
    item.append(itemRow);
    content.append(stats, item);
    if (pokemon.illusion) {
      const disguise = hoverSection('ILLUSION');
      disguise.append(makeEl('div', 'hc-row', `Appears as ${pokemon.illusion.name || pokemon.illusion.species} until it takes a hit`));
      content.append(disguise);
    }
  }
  const abilities = pokemonAbilitySection(pokemon, opponent);
  if (abilities) content.append(abilities);
  const moves = hoverSection(opponent ? 'REVEALED MOVES' : 'MOVES');
  const list = Array.isArray(pokemon.moves) ? pokemon.moves : [];
  if (!list.length) moves.append(makeEl('div', 'hc-empty', opponent ? 'No moves revealed yet' : 'Move details unavailable'));
  // PP left beside each move, for the opponent's revealed moves too (the server sends them once used).
  for (const move of list) {
    const hasPp = Number.isFinite(move.pp) && Number.isFinite(move.maxpp);
    const row = makeEl('div', `hc-row hc-move${hasPp && move.pp === 0 ? ' hc-move-empty' : ''}`);
    row.append(makeEl('span', '', moveDisplayName(move)));
    if (hasPp) row.append(makeEl('span', 'hc-pp', `${move.pp}/${move.maxpp} PP`));
    moves.append(row);
  }
  // Showdown's hint: one Pokémon cannot know more than four moves.
  if (opponent && list.length > 4) moves.append(makeEl('div', 'hc-empty', '(More than 4 moves is usually a sign of Illusion Zoroark/Zorua.)'));
  content.append(moves);
  if (opponent) {
    const baseStats = opponentBaseStatsSection(pokemon);
    if (baseStats) content.append(baseStats);
    const speed = opponentSpeedSection(pokemon);
    if (speed) content.append(speed);
  }
  return content;
}

// The player's own Pokémon: one row per stat with its base stat, EVs and current value (with any
// stage). The nature's raised and lowered stats are marked ▲ / ▼ beside the stat name.
function playerStatsSection(pokemon) {
  const section = hoverSection('STATS');
  const baseStats = getSpecies(pokemon)?.baseStats || {};
  const nature = state.dex.natures.find(entry => toId(entry.name) === toId(pokemon.nature));
  const grid = makeEl('div', 'hc-stat-grid');
  grid.append(makeEl('span', 'hc-stat-head', ''), makeEl('span', 'hc-stat-head', 'Base'),
    makeEl('span', 'hc-stat-head', 'EV'), makeEl('span', 'hc-stat-head', 'Now'));
  for (const [stat, label] of STATS) {
    const stage = pokemon.boosts?.[stat] || 0;
    const natureMark = nature?.plus === stat ? 'plus' : nature?.minus === stat ? 'minus' : '';
    const name = makeEl('span', 'hc-stat-name', label.replace('SP.ATK', 'SPA').replace('SP.DEF', 'SPD').replace('SPEED', 'SPE'));
    if (natureMark) {
      const mark = makeEl('i', `hc-nature ${natureMark}`, natureMark === 'plus' ? '▲' : '▼');
      mark.title = `${nature.name} nature: ${natureMark === 'plus' ? '+10%' : '−10%'}`;
      name.append(mark);
    }
    const now = makeEl('b', `hc-stat-now${stage > 0 ? ' stage-up' : stage < 0 ? ' stage-down' : ''}`, String(pokemon.stats?.[stat] ?? '—'));
    if (stage) now.append(makeEl('small', '', `${stage > 0 ? '+' : ''}${stage}`));
    const ev = Number(pokemon.evs?.[stat]) || 0;
    grid.append(name, makeEl('span', 'hc-stat-base', String(baseStats[stat] ?? '—')),
      makeEl('span', `hc-stat-ev${ev ? '' : ' none'}`, String(ev)), now);
  }
  section.append(grid);
  return section;
}

// The opponent's base stats on one line (its EVs and nature are not known).
function opponentBaseStatsSection(pokemon) {
  const baseStats = getSpecies(pokemon)?.baseStats;
  if (!baseStats) return null;
  const section = hoverSection('BASE STATS');
  const strip = makeEl('div', 'hc-base-strip');
  for (const [stat] of STATS) {
    const cell = makeEl('span', 'hc-base-cell');
    cell.append(makeEl('small', '', ({ hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' })[stat]), makeEl('b', '', String(baseStats[stat] ?? '—')));
    strip.append(cell);
  }
  section.append(strip);
  return section;
}

function pokemonAbilitySection(pokemon, opponent) {
  const speciesAbilities = [...new Set(getSpecies(pokemon)?.abilities || [])];
  const revealed = opponent ? revealedOpponentAbilities.get(pokemon.slot) : null;
  const nativeReveal = revealed?.confirmed ? revealed.id : '';
  const guaranteedAbility = opponent
    ? nativeReveal || (speciesAbilities.length === 1 ? speciesAbilities[0] : '')
    : toId(pokemon.ability);
  const section = hoverSection(opponent
    ? guaranteedAbility ? 'CONFIRMED ABILITY' : 'POSSIBLE ABILITIES'
    : 'ABILITY');
  if (guaranteedAbility) {
    const ability = state.dex.abilities.find(entry => entry.id === guaranteedAbility);
    section.append(makeEl('div', 'hc-ability-name', ability?.name || titleCase(guaranteedAbility)));
    if (ability?.shortDesc || ability?.desc) {
      section.append(makeEl('div', 'hc-note hc-ability-desc', ability.shortDesc || ability.desc));
    }
    return section;
  }

  const possibleNames = speciesAbilities.map(id => (
    state.dex.abilities.find(entry => entry.id === id)?.name || titleCase(id)
  ));
  section.append(makeEl('div', possibleNames.length ? '' : 'hc-empty',
    possibleNames.join(' · ') || `No Generation ${GENERATION_INFO[state.gen].roman} abilities available`));
  if (revealed) {
    const ability = state.dex.abilities.find(entry => entry.id === revealed.id);
    section.append(makeEl('div', 'hc-note', `Revealed in battle: ${ability?.name || titleCase(revealed.id)}`));
  }
  return section;
}

// The enemy's Speed is hidden, so show what it could be: from a Speed-lowering nature with no EVs up to a
// Speed-raising nature with the most EVs. When it has stat stages or is paralyzed, show that effect too.
function opponentSpeedSection(pokemon) {
  const baseSpeed = getSpecies(pokemon)?.baseStats?.spe;
  if (!Number.isFinite(baseSpeed)) return null;
  const range = speedRange(baseSpeed, pokemon.level);
  const section = hoverSection('SPEED');
  const possible = makeEl('div', 'hc-row');
  possible.append(makeEl('span', '', 'Possible'), makeEl('b', '', `${range.min} – ${range.max}`));
  section.append(possible, makeEl('div', 'hc-note', '−Speed nature, no EVs  →  +Speed nature, max EVs'));
  const stage = pokemon.boosts?.spe || 0;
  const paralyzed = pokemon.status === 'par';
  if (stage || paralyzed) {
    const now = makeEl('div', 'hc-row');
    const reasons = [stage ? `${stage > 0 ? '+' : ''}${stage}` : '', paralyzed ? 'PAR' : ''].filter(Boolean).join(' · ');
    now.append(
      makeEl('span', '', `Right now (${reasons})`),
      makeEl('b', '', `${modifiedSpeed(range.min, { stage, paralyzed })} – ${modifiedSpeed(range.max, { stage, paralyzed })}`),
    );
    section.append(now);
  }
  return section;
}

function hoverCardElement() {
  let card = document.getElementById('hover-card');
  if (!card) {
    card = makeEl('div');
    card.id = 'hover-card';
    card.setAttribute('role', 'tooltip');
    card.hidden = true;
    document.body.append(card);
  }
  return card;
}

const pointInRect = (event, rect) =>
  event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;

// Above the anchor if it fits, otherwise below; always inside the window.
function placeHoverCard(card, anchorRect) {
  const margin = 8;
  card.style.left = '0px';
  card.style.top = '0px';
  const size = card.getBoundingClientRect();
  const above = anchorRect.top - size.height - margin;
  const top = above >= margin ? above : Math.min(window.innerHeight - size.height - margin, anchorRect.bottom + margin);
  const centered = anchorRect.left + anchorRect.width / 2 - size.width / 2;
  card.style.left = `${Math.round(Math.max(margin, Math.min(window.innerWidth - size.width - margin, centered)))}px`;
  card.style.top = `${Math.round(Math.max(margin, top))}px`;
}

function showHoverCard(target, zone, targets) {
  const card = hoverCardElement();
  card.replaceChildren(target.build());
  card.hidden = false;
  Object.assign(hoverCard, { key: target.key, zone, targets });
  placeHoverCard(card, target.anchor.getBoundingClientRect());
}

function hideHoverCard() {
  if (!hoverCard.key) return;
  hoverCardElement().hidden = true;
  Object.assign(hoverCard, { key: null, zone: null, targets: null });
}

function suspendHoverCardsUntilNextHover() {
  hoverCardsSuppressedUntilHover = true;
  document.body.classList.add('hover-cards-suppressed');
  cancelPendingTouchHover();
  hideHoverCard();
}

function resumeHoverCards() {
  hoverCardsSuppressedUntilHover = false;
  document.body.classList.remove('hover-cards-suppressed');
}

// Rebuilds the open card from current data (after the team re-renders or a stat changes mid-hover).
function refreshHoverCard() {
  if (!hoverCard.key) return;
  const target = hoverCard.targets?.().find(candidate => candidate.key === hoverCard.key);
  if (!target) hideHoverCard();
  else showHoverCard(target, hoverCard.zone, hoverCard.targets);
}

const hoverZones = []; // every place that can show a card: { zone, targets }
let pendingTouchHover = null;
let suppressedTouchClick = null;
let hoverCardsSuppressedUntilHover = false;

// Registers a place that shows the card: each target is { element, anchor, key, build }. Keyboard focus is handled
// here; the pointer is handled once for the whole page (trackHoverPointer).
function bindHoverZone(zone, targets) {
  hoverZones.push({ zone, targets });
  zone.addEventListener('focusin', event => {
    const target = targets().find(candidate => candidate.element.contains(event.target));
    if (target) {
      resumeHoverCards();
      showHoverCard(target, zone, targets);
    }
  });
  zone.addEventListener('focusout', () => { if (hoverCard.zone === zone) hideHoverCard(); });
}

// Finds the target under the pointer by its on-screen rectangle. It does not matter which element receives
// the event, so an overlay, pointer-events: none or a disabled button cannot stop a card from showing.
function trackHoverPointer(event) {
  if (event.pointerType === 'touch') return;
  if (document.querySelector('dialog[open]')) { // a dialog is covering the battle
    hideHoverCard();
    return;
  }
  if (hoverCardsSuppressedUntilHover) {
    if (!hoverTargetAtPoint(event.clientX, event.clientY)) return;
    resumeHoverCards();
  }
  for (const { zone, targets } of hoverZones) {
    const target = targets().find(candidate => pointInRect(event, candidate.element.getBoundingClientRect()));
    if (!target) continue;
    if (hoverCard.zone !== zone || hoverCard.key !== target.key) showHoverCard(target, zone, targets);
    return;
  }
  hideHoverCard();
}

function hoverTargetAtPoint(clientX, clientY) {
  for (const { zone, targets } of hoverZones) {
    const target = targets().find(candidate =>
      pointInRect({ clientX, clientY }, candidate.element.getBoundingClientRect()));
    if (target) return { zone, targets, target };
  }
  return null;
}

function cancelPendingTouchHover({ hide = false } = {}) {
  if (!pendingTouchHover) return;
  clearTimeout(pendingTouchHover.timer);
  pendingTouchHover = null;
  if (hide) hideHoverCard();
}

function beginTouchHover(event) {
  if (event.pointerType !== 'touch' || event.button !== 0 || document.querySelector('dialog[open]')) return;
  const found = hoverTargetAtPoint(event.clientX, event.clientY);
  if (!found) return;
  cancelPendingTouchHover();
  const press = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    triggered: false,
    timer: setTimeout(() => {
      if (pendingTouchHover !== press) return;
      const current = hoverTargetAtPoint(press.x, press.y);
      if (!current) return;
      press.triggered = true;
      resumeHoverCards();
      showHoverCard(current.target, current.zone, current.targets);
    }, 500),
  };
  pendingTouchHover = press;
}

function moveTouchHover(event) {
  const press = pendingTouchHover;
  if (!press || event.pointerId !== press.pointerId) return;
  if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12) {
    cancelPendingTouchHover({ hide: press.triggered });
  }
}

function endTouchHover(event) {
  const press = pendingTouchHover;
  if (!press || event.pointerId !== press.pointerId) return;
  clearTimeout(press.timer);
  pendingTouchHover = null;
  if (press.triggered) {
    suppressedTouchClick = { x: press.x, y: press.y, expiresAt: Date.now() + 1000 };
  } else if (hoverCard.key) {
    hideHoverCard();
  }
}

function preventBattleCallout(event) {
  if ($('#battle-screen').hidden || !hoverTargetAtPoint(event.clientX, event.clientY)) return;
  event.preventDefault();
}

function suppressLongPressClick(event) {
  const press = suppressedTouchClick;
  if (!press) return;
  if (Date.now() > press.expiresAt) {
    suppressedTouchClick = null;
    return;
  }
  if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 24) return;
  suppressedTouchClick = null;
  event.preventDefault();
  event.stopImmediatePropagation();
}

function bindHoverCards() {
  for (const [zoneId, side] of [['party-list', 'player'], ['opponent-party-list', 'opponent']]) {
    const zone = $(`#${zoneId}`);
    bindHoverZone(zone, () => [...zone.querySelectorAll('.party-dot')]
      .filter(dot => dot.hoverBuild)
      .map(dot => ({ element: dot, anchor: dot, key: `${side}:${dot.dataset.slot}`, build: dot.hoverBuild })));
  }
  for (const prefix of ['player', 'opponent']) {
    const sprite = $(`#${prefix}-sprite`);
    const arenaSide = sprite.closest('.battle-side');
    bindHoverZone(arenaSide, () => {
      if (!hoverPokemon[prefix] || sprite.hidden) return [];
      const build = () => pokemonHoverContent(hoverPokemon[prefix], { opponent: prefix === 'opponent' });
      return [sprite, arenaSide.querySelector('.battle-mon-info')].filter(Boolean)
        .map(element => ({ element, anchor: sprite, key: `active:${prefix}`, build }));
    });
  }
  document.addEventListener('pointermove', trackHoverPointer);
  document.addEventListener('pointerdown', beginTouchHover, { passive: true });
  document.addEventListener('pointermove', moveTouchHover, { passive: true });
  document.addEventListener('pointerup', endTouchHover, { passive: true });
  document.addEventListener('pointercancel', event => {
    if (pendingTouchHover?.pointerId === event.pointerId) cancelPendingTouchHover({ hide: true });
  }, { passive: true });
  document.addEventListener('click', suppressLongPressClick, true);
  document.addEventListener('contextmenu', preventBattleCallout);
  document.documentElement.addEventListener('pointerleave', hideHoverCard); // the pointer left the page
  document.addEventListener('keydown', event => { if (event.key === 'Escape') hideHoverCard(); });
  // Page scroll only: the live feed scrolls by itself as lines arrive and must not close the card.
  for (const type of ['scroll', 'resize', 'blur']) window.addEventListener(type, hideHoverCard);
}

function renderParty(team, target, isOpponent = false) {
  target.replaceChildren();
  // Keep party controls anchored to original team slots across every battle
  // update; active order changes must never reorder the displayed party.
  [...team].sort((a, b) => a.slot - b.slot).forEach(pokemon => {
    if (!pokemon.revealed) {
      const dot = document.createElement('span');
      dot.className = 'party-dot unrevealed';
      dot.setAttribute('aria-label', `Opponent Pokémon ${pokemon.slot + 1}, not yet revealed`);
      dot.textContent = '?';
      target.append(dot);
      return;
    }
    const dot = document.createElement(isOpponent ? 'span' : 'button');
    dot.dataset.slot = String(pokemon.slot);
    const isActive = Boolean(pokemon.active);
    const forcedSwitch = state.battle?.player.actions.kind === 'switch';
    // Only what the server says is legal right now: a benched, healthy Pokémon is still not switchable
    // while the active one is trapped, or while the battle waits on the trainer.
    const canSwitch = !isOpponent && !isActive && !pokemon.fainted && !state.battle?.ended &&
      legalSwitchSlots(state.battle?.player.actions).has(pokemon.slot);
    dot.className = `party-dot${pokemon.fainted ? ' fainted' : ''}${pokemon.status ? ` party-status-${pokemon.status}` : ''}${isActive ? ' party-active' : ''}${canSwitch ? ' party-switchable' : ''}`;
    if (!isOpponent) {
      dot.type = 'button';
      dot.disabled = !canSwitch || state.busy;
      dot.setAttribute('aria-pressed', String(isActive));
      // A disabled button may not receive pointer events in every browser; let the team row see them instead.
      dot.style.pointerEvents = dot.disabled ? 'none' : '';
      dot.addEventListener('click', () => {
        suspendHoverCardsUntilNextHover();
        submitChoice(`switch ${pokemon.slot + 1}`);
      });
    }
    if (isOpponent) {
      dot.setAttribute('aria-label', `${pokemon.species} · ${pokemon.fainted ? 'Fainted' : `${pokemon.hp}/${pokemon.maxhp} HP`}${pokemon.status ? ` · ${statusName(pokemon.status)}` : ''}`);
    } else {
      const stateLabel = pokemon.fainted ? 'Fainted' : pokemon.status ? statusName(pokemon.status) : 'Ready';
      dot.setAttribute('aria-label', `${canSwitch ? 'Switch to' : forcedSwitch ? 'Send out' : 'Your'} ${pokemon.species}${pokemon.status || pokemon.fainted ? `, ${stateLabel.toLowerCase()}` : ''}`);
    }
    const image = document.createElement('img');
    setPartySprite(image, pokemon);
    image.alt = '';
    dot.append(image);
    if (pokemon.status) {
      const condition = document.createElement('span');
      condition.className = 'party-condition';
      condition.textContent = statusName(pokemon.status).slice(0, 3);
      dot.append(condition);
    }
    const hpTrack = document.createElement('span');
    hpTrack.className = 'party-hp-track';
    const hpFill = document.createElement('span');
    hpFill.className = 'party-hp-fill';
    const hpRatio = pokemon.maxhp > 0 ? Math.max(0, Math.min(1, pokemon.hp / pokemon.maxhp)) : 0;
    hpFill.style.width = `${hpRatio * 100}%`;
    hpFill.classList.toggle('hp-low', hpRatio <= 0.2);
    hpFill.classList.toggle('hp-mid', hpRatio > 0.2 && hpRatio <= 0.5);
    hpTrack.append(hpFill);
    dot.append(hpTrack);
    dot.hoverBuild = () => pokemonHoverContent(pokemon, { opponent: isOpponent });
    target.append(dot);
  });
  if (!isOpponent) {
    const alive = team.filter(pokemon => !pokemon.fainted).length;
    $('#party-alive').textContent = `${alive} / 6`;
  } else {
    const alive = team.filter(pokemon => !pokemon.fainted).length;
    $('#opponent-party-alive').textContent = `${alive} / 6`;
  }
  refreshHoverCard();
}

function getBattleLine(raw, hpChangePercent = null) {
  const parts = raw.split('|');
  const command = parts[1];
  const actor = value => String(value || '').replace(/^p[12][a-z]?:\s*/, '');
  const sideActor = value => {
    const side = String(value || '').match(/^p([12])[a-z]?:/i)?.[1];
    const name = actor(value);
    return side === '1' ? `Your ${name}` : side === '2' ? `The opposing ${name}` : name;
  };
  const source = parts.find(part => part.startsWith('[from]'));
  const sourceName = source ? effectName(source) : '';
  const visibleSourceName = ({
    brn: 'burn', psn: 'poison', tox: 'poison', sandstorm: 'the sandstorm',
    hail: 'the hail',
  })[sourceName] || sourceName;
  const statusText = ({
    brn: 'burned', frz: 'frozen', par: 'paralyzed', psn: 'poisoned',
    slp: 'put to sleep', tox: 'badly poisoned',
  })[parts[3]] || parts[3];
  const event = (text, className = 'log-system', typeChips = null) => ({ text, className, typeChips });
  // Log text for a volatile effect (VOLATILE_EFFECTS): the row volatileChange maps this line to, or the one it names.
  const ofActor = actor(parts.find(part => part.startsWith('[of]'))?.slice(5).trim());
  const volatileText = key => VOLATILE_EFFECTS[volatileChange(command, parts)?.id || effectId(parts[3])]?.[key];
  switch (command) {
    case 'turn':
      return event(`Turn ${parts[2]}`, 'log-turn');
    case 'move':
      return event(`${sideActor(parts[2])} used ${parts[3]}!`, '');
    case 'switch': {
      const side = String(parts[2] || '').match(/^p([12])[a-z]?:/i)?.[1];
      const trainer = state.battle?.opponent?.name || 'The opponent';
      return event(side === '2' ? `${trainer} sent out ${actor(parts[2])}!` : `Go! ${actor(parts[2])}!`);
    }
    case 'replace':
      return null; // Illusion breaking: Showdown only shows the "-end Illusion" line below

    case 'drag':
      return event(`${actor(parts[2])} was dragged out!`);
    case '-damage': {
      const target = sideActor(parts[2]);
      const amount = hpChangePercent === null ? '' : ` (${hpChangePercent}%)`;
      if (visibleSourceName) return event(`${target} was hurt by ${visibleSourceName}${amount}!`, 'log-damage');
      return event(`${target} took damage${amount}!`, 'log-damage');
    }
    case '-heal': {
      const target = sideActor(parts[2]);
      const amount = hpChangePercent === null ? '' : ` (${hpChangePercent}%)`;
      return event(sourceName
        ? `${target} restored HP using ${sourceName}${amount}!`
        : `${target} restored HP${amount}!`, 'log-heal');
    }
    case 'faint':
      return event(`${actor(parts[2])} fainted!`, 'log-damage');
    case 'miss':
    case '-miss':
      return event(`${sideActor(parts[2])}'s attack missed!`, 'log-miss');
    case '-status':
      if (parts[3] === 'slp') return event(`${actor(parts[2])} fell asleep!`);
      if (parts[3] === 'frz') return event(`${actor(parts[2])} was frozen solid!`);
      return event(`${actor(parts[2])} was ${statusText}!`);
    case '-curestatus':
      if (parts.some(part => /^\[from\]\s*ability:\s*natural ?cure$/i.test(part))) {
        return event(`${actor(parts[2])}'s Natural Cure cured its ${statusName(parts[3]).toLowerCase()}!`, 'log-heal');
      }
      return event(`${actor(parts[2])} was cured of ${statusName(parts[3]).toLowerCase()}!`, 'log-heal');
    case '-cureteam':
      return event(`${actor(parts[2])}'s team was cured of its status conditions!`, 'log-heal');
    case '-boost': {
      const amount = Number(parts[4]);
      const how = !Number.isFinite(amount) || amount === 1 ? 'rose' : amount <= 0 ? "won't go any higher" : amount === 2 ? 'rose sharply' : 'rose drastically';
      return event(`${actor(parts[2])}'s ${statName(parts[3])} ${how}!`, 'log-boost-up');
    }
    case '-unboost': {
      const amount = Number(parts[4]);
      const how = !Number.isFinite(amount) || amount === 1 ? 'fell' : amount <= 0 ? "won't go any lower" : amount === 2 ? 'harshly fell' : 'severely fell';
      return event(`${actor(parts[2])}'s ${statName(parts[3])} ${how}!`, 'log-boost-down');
    }
    case '-setboost':
      return event(`${actor(parts[2])}'s ${statName(parts[3])} changed!`);
    case '-clearboost':
    case '-clearpositiveboost':
    case '-clearnegativeboost':
      return event(`${actor(parts[2])}'s stat changes were cleared!`);
    case '-clearallboost':
      return event('All stat changes were cleared!');
    case '-invertboost':
      return event(`${actor(parts[2])}'s stat changes were inverted!`);
    case '-swapboost':
      return event(`${actor(parts[2])} swapped stat changes!`);
    case '-copyboost':
      return event(`${actor(parts[2])} copied ${actor(parts[3])}'s stat changes!`);
    case '-weather':
      if (parts.includes('[upkeep]')) return null;
      return event(({
        none: 'The weather cleared.',
        RainDance: 'It started to rain!',
        SunnyDay: 'The sunlight turned harsh!',
        Sandstorm: 'A sandstorm kicked up!',
        Hail: 'It started to hail!',
      })[parts[2]] || `${titleCase(parts[2])} began!`);
    case '-item':
      return event(`${actor(parts[2])} obtained ${parts[3]}!`);
    case '-enditem':
      if (/^\[from\]\s*move:\s*knock ?off$/i.test(source || '')) {
        return event(`${ofActor || 'The opponent'} knocked off ${actor(parts[2])}'s ${parts[3]}!`);
      }
      return event(`${actor(parts[2])}'s ${parts[3]} was used up!`);
    case '-ability':
      return event(`${actor(parts[2])}'s ${parts[3]} activated!`);
    case '-activate': {
      if (parts.includes('[silent]')) return null;
      const effect = effectName(parts[3]);
      const from = actor(parts.find(part => part.startsWith('[of]'))?.slice(5));
      const known = volatileText('activate')?.(actor(parts[2]), parts, ofActor);
      if (known) return event(known);
      return event(`${from || actor(parts[2])}${from ? "'s" : ''} ${effect} activated!`);
    }
    case '-start': {
      if (effectId(parts[3]) === 'typechange') {
        const types = String(parts[4] || '').split('/').filter(Boolean);
        if (types.length) return event(`${actor(parts[2])} changed type to:`, 'log-system', types);
        return event(`${actor(parts[2])} changed type!`);
      }
      if (parts.includes('[silent]')) return null;
      const start = volatileText('start');
      return event(start ? start(actor(parts[2]), parts, ofActor) : `${actor(parts[2])}: ${effectName(parts[3])} started!`);
    }
    case '-end': {
      if (parts.includes('[silent]')) return null;
      if (effectId(parts[3]) === 'illusion') return event(`${actor(parts[2])}'s illusion wore off!`);
      const end = volatileText('end');
      return event(end ? end(actor(parts[2]), parts, ofActor) : `${actor(parts[2])}: ${effectName(parts[3])} ended!`);
    }
    case '-fieldactivate':
      if (effectId(parts[2]) === 'perishsong') return event('All Pokémon that heard the song will faint in three turns!');
      return null;
    case '-sidestart':
    case '-fieldstart':
      return event(`${effectName(parts[3] || parts[2] || 'An effect')} took effect!`);
    case '-sideend':
    case '-fieldend':
      return event(`${effectName(parts[3] || parts[2] || 'An effect')} wore off!`);
    case '-prepare':
      return event(`${actor(parts[2])} is preparing ${parts[3]}!`);
    case '-singleturn':
    case '-singlemove': {
      if (parts.includes('[silent]')) return null;
      const start = volatileText('start');
      return start ? event(start(actor(parts[2]), parts, ofActor)) : null;
    }
    case '-block':
      return event(`${actor(parts[2])} blocked the effect!`);
    case '-hitcount':
      return event(`Hit ${parts[3] || parts[2]} times!`);
    case '-ohko':
      return event("It's a one-hit KO!", 'log-damage');
    case '-transform':
      return event(parts[3] ? `${actor(parts[2])} transformed into ${actor(parts[3])}!` : `${actor(parts[2])} transformed!`);
    case '-immune':
      return event(`${actor(parts[2])} is immune!`);
    case '-fail':
      return event(`${actor(parts[2])}'s move failed!`);
    case 'cant': {
      const target = actor(parts[2]);
      const reason = parts[3];
      if (reason === 'recharge') return event(`${target} must recharge!`);
      if (reason === 'slp') return event(`${target} is fast asleep.`);
      if (reason === 'frz') return event(`${target} is frozen solid!`);
      if (reason === 'par') return event(`${target} is paralyzed! It can't move!`);
      if (reason === 'flinch') return event(`${target} flinched!`);
      if (reason === 'confusion') return event(`${target} is confused!`);
      if (reason === 'nopp') return event(`${target} has no PP left for ${parts[4] || 'that move'}!`);
      if (effectId(reason) === 'truant') return event(`${target} is loafing around!`);
      const volatileCant = VOLATILE_EFFECTS[effectId(reason)]?.cant;
      if (volatileCant) return event(volatileCant(target, parts[4]));
      return event(`${target} can't move!`);
    }
    case '-crit':
      return event('A critical hit!', 'log-damage');
    case '-supereffective':
      return event("It's super effective!", 'log-damage');
    case '-resisted':
      return event("It's not very effective...", 'log-system');
    case '-hint':
      return event(parts.slice(2).join('|'));
    case '-message':
      return event(parts.slice(2).join('|'));
    case 'win':
      return event(`${parts[2]} won the battle!`, 'log-turn');
    case 'tie':
      return event('The battle ended in a draw.', 'log-turn');
    case 'start':
      return event('The battle begins!', 'log-turn');
    case 'message':
      return event(parts.slice(2).join('|'));
    default:
      return null;
  }
}

function parseHpCondition(condition) {
  const match = String(condition || '').match(/^(\d+)(?:\/(\d+))?/);
  if (!match) return null;
  return {
    hp: Number(match[1]),
    maxhp: match[2] ? Number(match[2]) : null,
  };
}

function activeHpSnapshot(battle) {
  const snapshot = new Map();
  for (const [sideId, side] of [['p1a', battle?.player], ['p2a', battle?.opponent]]) {
    const pokemon = side?.team.find(entry => entry.active);
    if (pokemon) snapshot.set(sideId, { hp: pokemon.hp, maxhp: pokemon.maxhp });
  }
  return snapshot;
}

// The HP percentage shown for a Pokémon: rounded, but never 0% while it still has HP (a Pokémon
// that hangs on with Focus Sash / Focus Band / Endure at 1 HP shows 1%).
function hpPercent(hp, maxhp) {
  if (!maxhp || hp <= 0) return 0;
  return Math.max(1, Math.min(100, Math.round((hp / maxhp) * 100)));
}

function updateActiveHp(prefix, hp, maxhp) {
  const health = $(`#${prefix}-health`);
  const percentLabel = $(`#${prefix}-hp`);
  if (!health || !percentLabel || !maxhp) return;
  setHealthBar(health, { hp, maxhp });
  percentLabel.textContent = `${hpPercent(hp, maxhp)}%`;
}

async function playPokemonCry(pokemon, sidePrefix = null) {
  if (state.sfxVolume <= 0) return;
  if (pokemon?.illusion) pokemon = { ...pokemon, ...pokemon.illusion }; // a disguised Zoroark cries as its disguise
  const number = Number(pokemon?.num);
  if (!Number.isInteger(number) || number <= 0) return;
  const expectedSpecies = toId(pokemon.species);
  if (sidePrefix && toId($(`#${sidePrefix}-sprite`).dataset.spriteSpecies) !== expectedSpecies) return;
  const audio = new Audio(`/audio/cries/${number}.ogg`);
  audio.volume = state.sfxVolume / 100;
  try {
    await audio.play();
  } catch (error) {
    if (state.cryWarningShown) return;
    state.cryWarningShown = true;
    showToast(`Could not play this Pokémon's cry: ${error.message}`);
  }
}

function wait(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function updateHudStatus(prefix, pokemon, status) {
  if (pokemon) pokemon.status = status || '';
  const statusElement = $(`#${prefix}-status`);
  statusElement.textContent = status ? battleStatusCode(status) : '—';
  statusElement.className = `battle-status${status ? ` status-${status}` : ''}`;
  statusElement.title = status ? statusName(status) : '';
  const slot = pokemon?.slot;
  if (slot === undefined) return;
  const partyId = prefix === 'player' ? 'party-list' : 'opponent-party-list';
  const dot = document.querySelector(`#${partyId} .party-dot[data-slot="${slot}"]`);
  if (!dot) return;
  dot.classList.remove('party-status-brn', 'party-status-frz', 'party-status-par', 'party-status-psn', 'party-status-slp', 'party-status-tox');
  dot.querySelector('.party-condition')?.remove();
  if (status) {
    dot.classList.add(`party-status-${status}`);
    const condition = document.createElement('span');
    condition.className = 'party-condition';
    condition.textContent = statusName(status).slice(0, 3);
    dot.append(condition);
  }
}

// value: false to remove the effect, otherwise true or its detail (see VOLATILE_EFFECTS).
function updateHudVolatile(prefix, pokemon, volatile, value) {
  if (!pokemon) return;
  pokemon.volatiles ||= {};
  pokemon.volatiles[volatile] = value;
  renderBattleEffects(pokemon, $(`#${prefix}-effects`));
  if (VOLATILE_EFFECTS[volatile]?.visual) renderBattleVolatileVisuals(pokemon, prefix, { animate: true });
}

// ---- Visual battle state ------------------------------------------------------------
// The server returns a whole turn's log at once, but it must be SHOWN one event at a time, the
// way Showdown does. These helpers keep an event-by-event copy of the visible Pokémon and field
// (stat stages, status, switch-in state, weather, hazards, screens) so each effect appears at the
// moment the log says it happens. The server's end-of-turn snapshot is only drawn after the log
// has finished playing, and it is always the final authority.
// How long the log waits after a move line: at least this long, or the move's own animation plus a beat.
const MOVE_MIN_WAIT_MS = 720;
// A Pokémon that flinched, was fully paralyzed, is frozen or is asleep: its animation plays, then the
// battle holds so the player sees it happen before the next action (about a second in all).
const CANT_MOVE_PROCS = new Set(['flinch', 'par', 'frz', 'slp']);
// Float text when a status condition lands, and the shortest pause for it.
const STATUS_FLOATS = { brn: 'BURNED!', psn: 'POISONED!', tox: 'BADLY POISONED!', par: 'PARALYZED!', slp: 'FELL ASLEEP!', frz: 'FROZEN!' };
const STATUS_MIN_MS = 900;
const CANT_MOVE_HOLD_MS = 350;
const CANT_MOVE_MIN_MS = 1000;
// Showdown's own status animations are faint (a 20%-opacity spark, a 1px shake), so a tinted flash
// and shake on the sprite makes the proc unmistakable. Only filter and translate are animated: the
// sprite keeps its drop shadow, and Showdown's transform-based animations are left alone.
const SPRITE_SHADOW = 'drop-shadow(0 9px 8px rgba(0,0,0,.4))';
const CANT_MOVE_FLASHES = {
  par: {
    duration: 900,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0' },
      { filter: `${SPRITE_SHADOW} brightness(1.7) sepia(1) saturate(4) hue-rotate(5deg) drop-shadow(0 0 10px #ffe34d)`, translate: '-4px 0', offset: 0.1 },
      { filter: SPRITE_SHADOW, translate: '4px 0', offset: 0.22 },
      { filter: `${SPRITE_SHADOW} brightness(1.7) sepia(1) saturate(4) hue-rotate(5deg) drop-shadow(0 0 10px #ffe34d)`, translate: '-4px 0', offset: 0.34 },
      { filter: SPRITE_SHADOW, translate: '3px 0', offset: 0.46 },
      { filter: `${SPRITE_SHADOW} brightness(1.5) sepia(1) saturate(3) hue-rotate(5deg) drop-shadow(0 0 8px #ffe34d)`, translate: '-2px 0', offset: 0.6 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
  frz: {
    duration: 1000,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0' },
      { filter: `${SPRITE_SHADOW} grayscale(.5) brightness(1.25) sepia(.4) hue-rotate(160deg) saturate(2.4) drop-shadow(0 0 9px #9fe8ff)`, translate: '-2px 0', offset: 0.15 },
      { filter: `${SPRITE_SHADOW} grayscale(.5) brightness(1.25) sepia(.4) hue-rotate(160deg) saturate(2.4) drop-shadow(0 0 9px #9fe8ff)`, translate: '2px 0', offset: 0.25 },
      { filter: `${SPRITE_SHADOW} grayscale(.5) brightness(1.25) sepia(.4) hue-rotate(160deg) saturate(2.4) drop-shadow(0 0 9px #9fe8ff)`, translate: '0 0', offset: 0.35 },
      { filter: `${SPRITE_SHADOW} grayscale(.5) brightness(1.25) sepia(.4) hue-rotate(160deg) saturate(2.4) drop-shadow(0 0 9px #9fe8ff)`, translate: '0 0', offset: 0.75 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
  slp: {
    duration: 1000,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0' },
      { filter: `${SPRITE_SHADOW} brightness(.7) saturate(.6) drop-shadow(0 0 8px #a9b6ff)`, translate: '0 3px', offset: 0.3 },
      { filter: `${SPRITE_SHADOW} brightness(.7) saturate(.6) drop-shadow(0 0 8px #a9b6ff)`, translate: '0 0', offset: 0.55 },
      { filter: `${SPRITE_SHADOW} brightness(.75) saturate(.65) drop-shadow(0 0 6px #a9b6ff)`, translate: '0 3px', offset: 0.8 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
  // Confusion: the "is confused!" check sways the Pokémon side to side under a pink tint, the way
  // paralysis, freeze and sleep get their own flash. Hitting itself adds a white jolt.
  confusion: {
    duration: 1000,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0' },
      { filter: `${SPRITE_SHADOW} sepia(.5) saturate(2.6) hue-rotate(270deg) drop-shadow(0 0 9px #f39bff)`, translate: '-6px 0', offset: 0.15 },
      { filter: `${SPRITE_SHADOW} sepia(.5) saturate(2.6) hue-rotate(270deg) drop-shadow(0 0 9px #f39bff)`, translate: '6px 0', offset: 0.35 },
      { filter: `${SPRITE_SHADOW} sepia(.5) saturate(2.6) hue-rotate(270deg) drop-shadow(0 0 9px #f39bff)`, translate: '-5px 0', offset: 0.55 },
      { filter: `${SPRITE_SHADOW} sepia(.4) saturate(2) hue-rotate(270deg) drop-shadow(0 0 6px #f39bff)`, translate: '4px 0', offset: 0.75 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
  confusedselfhit: {
    duration: 600,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0' },
      { filter: `${SPRITE_SHADOW} brightness(1.9) drop-shadow(0 0 8px rgba(255,255,255,.9))`, translate: 'var(--flinch-back) 2px', offset: 0.2 },
      { filter: SPRITE_SHADOW, translate: '0 0', offset: 0.45 },
      { filter: `${SPRITE_SHADOW} brightness(1.5)`, translate: 'calc(var(--flinch-back) / 2) 0', offset: 0.6 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
  flinch: {
    duration: 650,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0' },
      { filter: `${SPRITE_SHADOW} brightness(1.9) drop-shadow(0 0 6px rgba(255,255,255,.9))`, translate: 'var(--flinch-back) -4px', offset: 0.18 },
      { filter: SPRITE_SHADOW, translate: 'calc(var(--flinch-back) / -3) 0', offset: 0.45 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
  // Burn and poison: when the status lands and each time it hurts at the end of the turn.
  brn: {
    duration: 800,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0' },
      { filter: `${SPRITE_SHADOW} sepia(.8) saturate(4) hue-rotate(-25deg) brightness(1.2) drop-shadow(0 0 10px #ff7a3d)`, translate: '0 -2px', offset: 0.2 },
      { filter: SPRITE_SHADOW, translate: '0 0', offset: 0.42 },
      { filter: `${SPRITE_SHADOW} sepia(.7) saturate(3.5) hue-rotate(-25deg) brightness(1.15) drop-shadow(0 0 8px #ff7a3d)`, translate: '0 -1px', offset: 0.62 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
  psn: {
    duration: 800,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0' },
      { filter: `${SPRITE_SHADOW} sepia(.6) saturate(3) hue-rotate(230deg) brightness(.95) drop-shadow(0 0 9px #c66bff)`, translate: '-2px 1px', offset: 0.22 },
      { filter: SPRITE_SHADOW, translate: '2px 0', offset: 0.44 },
      { filter: `${SPRITE_SHADOW} sepia(.5) saturate(2.6) hue-rotate(230deg) drop-shadow(0 0 7px #c66bff)`, translate: '-1px 1px', offset: 0.64 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
  // Eating a berry: a little hop and a green glow as it takes effect.
  eat: {
    duration: 900,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0', offset: 0 },
      { filter: SPRITE_SHADOW, translate: '0 0', offset: 0.45 },
      { filter: `${SPRITE_SHADOW} brightness(1.25) drop-shadow(0 0 10px #a6ff7a)`, translate: '0 -6px', offset: 0.6 },
      { filter: `${SPRITE_SHADOW} brightness(1.15) drop-shadow(0 0 8px #a6ff7a)`, translate: '0 0', offset: 0.75 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
  // Natural Cure: as the Pokémon is recalled, a soft green-white shimmer washes its status away.
  naturalcure: {
    duration: 900,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0' },
      { filter: `${SPRITE_SHADOW} brightness(1.5) saturate(.6) drop-shadow(0 0 12px #c8ffd8)`, translate: '0 -4px', offset: 0.3 },
      { filter: `${SPRITE_SHADOW} brightness(1.2) drop-shadow(0 0 8px #7dffa8)`, translate: '0 0', offset: 0.6 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
  // Using up any other item (Focus Sash, Power Herb, a Gem...): a bright pulse as it triggers.
  useitem: {
    duration: 800,
    frames: [
      { filter: SPRITE_SHADOW, offset: 0 },
      { filter: SPRITE_SHADOW, offset: 0.4 },
      { filter: `${SPRITE_SHADOW} brightness(1.6) drop-shadow(0 0 12px #ffe7a0)`, offset: 0.55 },
      { filter: SPRITE_SHADOW },
    ],
  },
  // Infatuation: the check before acting bobs the Pokémon under a pink glow.
  attract: {
    duration: 1000,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0' },
      { filter: `${SPRITE_SHADOW} sepia(.4) saturate(2.4) hue-rotate(300deg) brightness(1.15) drop-shadow(0 0 10px #ff8ccf)`, translate: '0 -5px', offset: 0.2 },
      { filter: `${SPRITE_SHADOW} sepia(.4) saturate(2.4) hue-rotate(300deg) brightness(1.15) drop-shadow(0 0 10px #ff8ccf)`, translate: '0 0', offset: 0.4 },
      { filter: `${SPRITE_SHADOW} sepia(.35) saturate(2) hue-rotate(300deg) drop-shadow(0 0 8px #ff8ccf)`, translate: '0 -4px', offset: 0.6 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
  // Curse's damage at the end of each turn: a dark shudder.
  cursed: {
    duration: 800,
    frames: [
      { filter: SPRITE_SHADOW, translate: '0 0' },
      { filter: `${SPRITE_SHADOW} brightness(.55) saturate(.6) drop-shadow(0 0 10px #7b3fb8)`, translate: '-3px 0', offset: 0.2 },
      { filter: `${SPRITE_SHADOW} brightness(.6) saturate(.6) drop-shadow(0 0 9px #7b3fb8)`, translate: '3px 0', offset: 0.4 },
      { filter: `${SPRITE_SHADOW} brightness(.7) drop-shadow(0 0 6px #7b3fb8)`, translate: '-2px 0', offset: 0.6 },
      { filter: SPRITE_SHADOW, translate: '0 0' },
    ],
  },
};
CANT_MOVE_FLASHES.tox = CANT_MOVE_FLASHES.psn;

// ---- Item consumption --------------------------------------------------------------------------
// When a held item is used up, its icon appears over the Pokémon with its name and the battle holds
// until it has played, as for status conditions and confusion:
//   eat: a berry hops up, then drops into the Pokémon (Sitrus, Lum, pinch berries...).
//   use: any other item bursts (Focus Sash, Power Herb, White Herb, Gems, Air Balloon...).
// Items taken by another Pokémon's move (Knock Off, Thief, Trick, Bug Bite...) are not consumption.
const ITEM_POP_MS = { eat: 950, use: 850, lose: 800 };
const ITEM_HOLD_MS = 250;

function itemFromName(name) {
  const id = toId(name);
  return state.dex?.items?.find(item => item.id === id) || { id, name: String(name || '') };
}

function showItemPop(side, itemName, mode) {
  const sprite = $(`#${side}-sprite`);
  if (!sprite || sprite.hidden || !itemName) return 0;
  const spriteRect = sprite.getBoundingClientRect();
  const arenaRect = $('#arena').getBoundingClientRect();
  const pop = document.createElement('span');
  pop.className = `item-pop item-pop-${mode} item-pop-${side}`;
  const icon = document.createElement('img');
  icon.alt = '';
  setItemIcon(icon, itemFromName(itemName));
  pop.append(icon);
  pop.style.left = `${spriteRect.left - arenaRect.left + spriteRect.width / 2}px`;
  pop.style.top = `${spriteRect.top - arenaRect.top + spriteRect.height * 0.15}px`;
  const duration = ITEM_POP_MS[mode];
  pop.style.setProperty('--item-pop-ms', `${duration}ms`);
  $('#battle-float-layer').append(pop);
  setTimeout(() => pop.remove(), duration + 60);
  return duration;
}

// 'eat' or 'use' when a "-enditem" line is the holder consuming its item; null when another
// Pokémon's move took it, or the line is silent.
function itemConsumption(parts) {
  if (parts.includes('[silent]')) return null;
  const from = parts.find(part => part.startsWith('[from]')) || '';
  if (/stealeat|knock ?off|thief|covet|trick|switcheroo|fling|bug ?bite|pluck|incinerate/i.test(from)) return null;
  return parts.includes('[eat]') ? 'eat' : 'use';
}

function playCantMoveFlash(side, status) {
  const sprite = document.querySelector(`#${side}-sprite`);
  const flash = CANT_MOVE_FLASHES[status];
  if (!sprite || !flash || typeof sprite.animate !== 'function') return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The player's Pokémon recoils left, the opponent's right (away from the other side).
  sprite.style.setProperty('--flinch-back', side === 'player' ? '-14px' : '14px');
  const frames = reduced ? flash.frames.map(frame => ({ ...frame, translate: '0 0' })) : flash.frames;
  sprite.animate(frames, { duration: flash.duration, easing: 'ease-out' });
}
const MOVE_ANIMATION_PADDING_MS = 120;
const MOVE_ANIMATION_MAX_WAIT_MS = 3500;
const STAGE_COMMANDS = new Set([
  '-boost', '-unboost', '-setboost', '-clearboost', '-clearpositiveboost', '-clearnegativeboost',
  '-clearallboost', '-invertboost', '-swapboost', '-copyboost',
]);

function emptyBattleField() {
  return {
    weather: '', weatherTurns: null, weatherSuppressors: { player: null, opponent: null }, trickRoom: false, trickRoomTurns: null, gravity: false, gravityTurns: null, magicRoom: false, magicRoomTurns: null, wonderRoom: false, wonderRoomTurns: null,
    hazards: { player: [], opponent: [] }, screens: { player: [], opponent: [] },
  };
}

// An independent copy that playback can change without touching the server snapshot.
function visualCopy(pokemon) {
  if (!pokemon) return null;
  return { ...pokemon, boosts: { ...(pokemon.boosts || {}) }, volatiles: { ...(pokemon.volatiles || {}) } };
}

// 'p1a: Foo' / 'p2: Trainer' -> 'player' | 'opponent'
function sideOfIdent(ident) {
  const side = String(ident || '').match(/^p([12])/i)?.[1];
  return side === '1' ? 'player' : side === '2' ? 'opponent' : null;
}

function clampStage(value) {
  return Math.max(-6, Math.min(6, value));
}

function stageFloatLabel(stat, delta) {
  const arrows = (delta > 0 ? '\u25B2' : '\u25BC').repeat(Math.min(3, Math.abs(delta)));
  return `${statFloatLabel(stat)} ${arrows}`;
}

// Applies one stat-stage log line to the visible Pokémon.
// Returns which sides changed and which floating labels to show.
function applyStageLine(command, parts, visibleActive) {
  const result = { touched: new Set(), floats: [] };
  const pokemonOf = ident => {
    const side = sideOfIdent(ident);
    return side ? { side, pokemon: visibleActive.get(side) } : { side: null, pokemon: null };
  };
  const statsOf = value => {
    const listed = value ? String(value).split(',').map(toId).filter(stat => STAGE_STATS.includes(stat)) : [];
    return listed.length ? listed : STAGE_STATS;
  };
  const tidy = pokemon => {
    for (const stat of Object.keys(pokemon.boosts)) if (!pokemon.boosts[stat]) delete pokemon.boosts[stat];
  };
  switch (command) {
    case '-boost':
    case '-unboost':
    case '-setboost': {
      const { side, pokemon } = pokemonOf(parts[2]);
      const stat = toId(parts[3]);
      const amount = Number(parts[4]);
      if (!pokemon || !STAGE_STATS.includes(stat) || !Number.isFinite(amount)) break;
      const before = pokemon.boosts[stat] || 0;
      const requested = command === '-setboost' ? amount - before : (command === '-boost' ? amount : -amount);
      pokemon.boosts[stat] = clampStage(command === '-setboost' ? amount : before + requested);
      tidy(pokemon);
      result.touched.add(side);
      if (requested) result.floats.push({ side, stat, delta: requested });
      break;
    }
    case '-clearboost':
    case '-clearpositiveboost':
    case '-clearnegativeboost': {
      const { side, pokemon } = pokemonOf(parts[2]);
      if (!pokemon) break;
      for (const stat of Object.keys(pokemon.boosts)) {
        const value = pokemon.boosts[stat];
        if (command === '-clearboost' || (command === '-clearpositiveboost' ? value > 0 : value < 0)) delete pokemon.boosts[stat];
      }
      result.touched.add(side);
      break;
    }
    case '-clearallboost':
      for (const [side, pokemon] of visibleActive) {
        if (!pokemon) continue;
        pokemon.boosts = {};
        result.touched.add(side);
      }
      break;
    case '-invertboost': {
      const { side, pokemon } = pokemonOf(parts[2]);
      if (!pokemon) break;
      for (const stat of Object.keys(pokemon.boosts)) pokemon.boosts[stat] = -pokemon.boosts[stat];
      result.touched.add(side);
      break;
    }
    case '-swapboost': {
      const first = pokemonOf(parts[2]);
      const second = pokemonOf(parts[3]);
      if (!first.pokemon || !second.pokemon) break;
      for (const stat of statsOf(parts[4])) {
        const a = first.pokemon.boosts[stat] || 0;
        first.pokemon.boosts[stat] = second.pokemon.boosts[stat] || 0;
        second.pokemon.boosts[stat] = a;
      }
      tidy(first.pokemon); tidy(second.pokemon);
      result.touched.add(first.side); result.touched.add(second.side);
      break;
    }
    case '-copyboost': { // parts[2] copies parts[3]'s stat changes
      const receiver = pokemonOf(parts[2]);
      const source = pokemonOf(parts[3]);
      if (!receiver.pokemon || !source.pokemon) break;
      for (const stat of statsOf(parts[4])) receiver.pokemon.boosts[stat] = source.pokemon.boosts[stat] || 0;
      tidy(receiver.pokemon);
      result.touched.add(receiver.side);
      break;
    }
    default:
      break;
  }
  return result;
}

// Sets which ability (Cloud Nine, Air Lock) on this side's active Pokémon cancels the weather, and redraws
// the weather if that changes whether it is cancelled.
function setWeatherSuppressor(field, side, abilityName) {
  field.weatherSuppressors ||= { player: null, opponent: null };
  if ((field.weatherSuppressors[side] || null) === (abilityName || null)) return;
  field.weatherSuppressors[side] = abilityName || null;
  if (field.weather) renderFieldState(field);
}

// Applies one weather / hazard / screen log line to the visible field. Returns true if it changed.
function applyFieldLine(command, parts, field) {
  const effect = effectId(parts[3] || parts[2]);
  field.hazards ||= { player: [], opponent: [] };
  field.screens ||= { player: [], opponent: [] };
  // Gastro Acid ends the active Pokémon's ability, Cloud Nine / Air Lock included.
  if (command === '-endability') {
    const side = sideOfIdent(parts[2]);
    if (!side || !field.weatherSuppressors?.[side]) return false;
    field.weatherSuppressors[side] = null;
    return true;
  }
  if (command === '-weather') {
    if (parts.includes('[upkeep]')) return false;
    field.weather = parts[2] === 'none' ? '' : toId(parts[2]);
    field.weatherTurns = null;
    return true;
  }
  if (command === '-fieldstart' || command === '-fieldend') {
    if (effect === 'gravity') {
      field.gravity = command === '-fieldstart';
      field.gravityTurns = null;
      return true;
    }
    if (effect === 'magicroom' || effect === 'wonderroom') {
      const key = effect === 'magicroom' ? 'magicRoom' : 'wonderRoom';
      field[key] = command === '-fieldstart';
      field[`${key}Turns`] = null;
      return true;
    }
    if (effect !== 'trickroom') return false;
    field.trickRoom = command === '-fieldstart';
    field.trickRoomTurns = null;
    return true;
  }
  if (command !== '-sidestart' && command !== '-sideend') return false;
  const side = sideOfIdent(parts[2]);
  if (!side) return false;
  const starting = command === '-sidestart';
  const info = FIELD_EFFECTS[effect];
  if (info?.kind === 'hazard') {
    const list = field.hazards[side] || [];
    const existing = list.find(hazard => hazard.id === effect);
    if (starting) {
      if (existing) existing.layers = Math.min(info.maxLayers, existing.layers + 1);
      else list.push({ id: effect, name: info.name, layers: 1 });
      field.hazards[side] = list;
    } else {
      field.hazards[side] = list.filter(hazard => hazard.id !== effect);
    }
    return true;
  }
  if (info?.kind === 'screen') {
    const list = field.screens[side] || [];
    if (starting) {
      if (!list.some(screen => screen.id === effect)) list.push({ id: effect, name: info.name, turns: null });
      field.screens[side] = list;
    } else {
      field.screens[side] = list.filter(screen => screen.id !== effect);
    }
    return true;
  }
  return false;
}

// Castform changing forme, Ditto transforming...: swap the sprite when the log says so.
function applyFormeVisual(command, parts, prefix, visibleActive) {
  const visual = visibleActive.get(prefix);
  if (!visual) return;
  if (command === '-transform') {
    const source = visibleActive.get(sideOfIdent(parts[3]));
    if (!source) return;
    visual.species = source.species;
    visual.num = source.num;
  } else {
    const species = String(parts[3] || '').split(',')[0].trim();
    if (!species) return;
    visual.species = species;
  }
  setPokemonSprite($(`#${prefix}-sprite`), visual, prefix === 'player');
  setHoverPokemon(visual, prefix);
}

function abilityFromProtocol(command, parts) {
  if (parts.includes('[silent]')) return null;
  if (command === '-ability') {
    const name = String(parts[3] || '').replace(/^ability:\s*/i, '').trim();
    if (!name) return null;
    const externallyChanged = parts.slice(4).some(part => /^\[from\]\s*(?:move|ability):/i.test(part));
    return { name, nativeReveal: !externallyChanged };
  }
  // Illusion breaking shows the ability.
  if (command === '-end' && effectId(parts[3]) === 'illusion') return { name: 'Illusion', nativeReveal: true };
  if (command === '-activate') {
    const source = parts.find(part => /^\[from\]\s*ability:/i.test(part));
    const name = source?.replace(/^\[from\]\s*ability:\s*/i, '').trim();
    return name ? { name, nativeReveal: false } : null;
  }
  return null;
}

function rememberOpponentAbility(pokemon, name, nativeReveal) {
  if (!Number.isInteger(pokemon?.slot)) return;
  const id = toId(name);
  const possible = getSpecies(pokemon)?.abilities || [];
  revealedOpponentAbilities.set(pokemon.slot, {
    id,
    confirmed: nativeReveal && possible.includes(id),
  });
  refreshHoverCard();
}

async function appendBattleLog(lines, battle, transitions, previousBattle, initial = false) {
  try {
    await appendBattleLogEvents(lines, battle, transitions, previousBattle, initial);
  } finally {
    resetBattleAnimationState();
  }
}

async function appendBattleLogEvents(lines, battle, transitions, previousBattle, initial = false) {
  const log = $('#battle-log');
  const hpByActive = new Map(state.hpByActive);
  if (!hpByActive.size) {
    for (const [key, value] of activeHpSnapshot(previousBattle || battle)) hpByActive.set(key, value);
  }
  const stackBySide = new Map();
  const transitionBySide = new Map(transitions);
  let actionSeenThisBatch = false;
  // What is on screen right now, advanced one log line at a time (copies, never the server snapshot).
  const visibleActive = new Map([
    ['player', visualCopy(activePokemon(previousBattle?.player || battle.player))],
    ['opponent', visualCopy(activePokemon(previousBattle?.opponent || battle.opponent, { includeFallback: false }))],
  ]);
  const visualField = previousBattle?.field ? clone(previousBattle.field) : emptyBattleField();
  const lastMoveBySide = new Map();
  const appendEvent = event => {
    if (!event) return;
    const makeEventContent = () => {
      const content = document.createElement('span');
      content.textContent = event.text;
      if (event.typeChips?.length) {
        const chips = document.createElement('span');
        chips.className = 'type-chips battle-log-type-chips';
        chips.append(...event.typeChips.map(makeTypeChip));
        content.append(chips);
      }
      return content;
    };
    if (!/^Turn \d+$/.test(event.text)) {
      const liveRow = document.createElement('div');
      liveRow.className = `turn-event-line ${event.className}`;
      liveRow.append(makeEventContent());
      const liveFeed = $('#battle-turn-message');
      liveFeed.append(liveRow);
      while (liveFeed.children.length > 4) liveFeed.firstElementChild.remove();
    }
    const row = document.createElement('div');
    row.className = `log-entry ${event.className}`;
    row.append(makeEventContent());
    log.append(row);
    log.scrollTop = log.scrollHeight;
  };
  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index];
    if (line.startsWith('|split|')) {
      const side = line.slice('|split|'.length);
      line = lines[index + (side === 'p1' ? 1 : 2)] || '';
      index += 2;
    }
    if (!line || line === '|') continue;
    let moveAnimationMs = 0;
    let asideSide = null; // side whose Substitute doll stands aside while that Pokémon moves
    // '|-anim|' plays a move's animation without a move line (Solar Beam in sun skips its charge
    // turn: the move line is [still] and the animation follows as -anim), as in Showdown.
    if (line.startsWith('|move|') || line.startsWith('|-anim|')) {
      if (!line.split('|').includes('[still]')) {
        const moveUserSide = line.split('|')[2]?.startsWith('p1') ? 'player' : 'opponent';
        moveAnimationMs = triggerMoveVisual(line, transitionBySide.size > 0, [
          visibleActive.get(moveUserSide),
          activePokemon(
            moveUserSide === 'player' ? battle.player : battle.opponent,
            { includeFallback: moveUserSide === 'player' },
          ),
        ]) || 0;
      }
    }
    const parts = line.split('|');
    const command = parts[1];
    const ident = parts[2] || '';
    const activeSlot = ident.match(/^(p[12]a):/i)?.[1]?.toLowerCase();
    const sidePrefix = activeSlot === 'p1a' ? 'player' : activeSlot === 'p2a' ? 'opponent' : null;
    if (sidePrefix === 'opponent') {
      const abilityReveal = abilityFromProtocol(command, parts);
      if (abilityReveal) {
        rememberOpponentAbility(
          visibleActive.get('opponent'),
          abilityReveal.name,
          abilityReveal.nativeReveal,
        );
      }
    }
    if (command === 'turn') {
      state.currentLogSide = null;
      for (const prefix of ['player', 'opponent']) {
        // Showdown's turn statuses (Protect, Endure, Focusing...) end with the turn.
        const visual = visibleActive.get(prefix);
        for (const id of VOLATILE_IDS) {
          if (VOLATILE_EFFECTS[id].kind === 'turn' && isVolatileActive(visual?.volatiles?.[id])) {
            updateHudVolatile(prefix, visual, id, false);
          }
        }
      }
    }
    if (command === 'move' && sidePrefix) {
      if (state.currentLogSide !== sidePrefix) {
        $('#battle-turn-message').replaceChildren();
        state.currentLogSide = sidePrefix;
      }
      actionSeenThisBatch = true;
    } else if (['switch', 'drag', 'replace'].includes(command) && sidePrefix &&
      !actionSeenThisBatch && state.currentLogSide !== sidePrefix) {
      $('#battle-turn-message').replaceChildren();
      state.currentLogSide = sidePrefix;
    }
    if (sidePrefix && command === '-status') {
      updateHudStatus(sidePrefix, visibleActive.get(sidePrefix), parts[3]);
    } else if (command === '-cureteam') {
      for (const prefix of sidePrefix ? [sidePrefix] : ['player', 'opponent']) {
        const active = visibleActive.get(prefix);
        if (active) updateHudStatus(prefix, active, '');
      }
    } else if (sidePrefix && command === '-curestatus') {
      updateHudStatus(sidePrefix, visibleActive.get(sidePrefix), '');
    }
    // Volatile effects (Leech Seed, confusion, Taunt, Substitute, Endure...): VOLATILE_EFFECTS decides what each
    // one shows; the log only says when it starts and ends.
    // Move statuses (Destiny Bond, Grudge, Rage) last until the Pokémon moves again.
    if (command === 'move' && sidePrefix) {
      const mover = visibleActive.get(sidePrefix);
      for (const id of VOLATILE_IDS) {
        if (VOLATILE_EFFECTS[id].kind === 'move' && isVolatileActive(mover?.volatiles?.[id])) {
          updateHudVolatile(sidePrefix, mover, id, false);
        }
      }
    }
    const change = sidePrefix ? volatileChange(command, parts) : null;
    if (change) {
      const visual = visibleActive.get(sidePrefix);
      const wasActive = isVolatileActive(visual?.volatiles?.[change.id]);
      updateHudVolatile(sidePrefix, visual, change.id, change.value);
      const volatile = VOLATILE_EFFECTS[change.id];
      if (!wasActive && isVolatileActive(change.value) && volatile.float && !parts.includes('[silent]')) {
        const stack = stackBySide.get(sidePrefix) || 0;
        showFloatingBattleText(sidePrefix, volatile.float, volatile.chip?.[1] === 'good' ? 'float-healing' : 'float-fail', stack);
        stackBySide.set(sidePrefix, stack + 1);
      }
    } else if (sidePrefix && command === '-activate' && effectId(parts[3]) === 'substitute' && parts.includes('[damage]')) {
      pulseSubstitute(sidePrefix);
    }

    if (command === 'move' && sidePrefix) {
      lastMoveBySide.set(sidePrefix, toId(parts[3]));
      if (visibleActive.get(sidePrefix)?.volatiles?.substitute) {
        asideSide = sidePrefix;
        setSubstituteAside(sidePrefix, true);
      }
    }

    // Stat stages: update the stage chips and show a floating label right when the log says so.
    let visualBeat = 0;
    if (STAGE_COMMANDS.has(command)) {
      const changes = applyStageLine(command, parts, visibleActive);
      for (const touchedSide of changes.touched) {
        renderBattleEffects(visibleActive.get(touchedSide), $(`#${touchedSide}-effects`));
        setHoverPokemon(visibleActive.get(touchedSide), touchedSide);
      }
      if (!parts.includes('[silent]')) {
        for (const { side, stat, delta } of changes.floats) {
          const stack = stackBySide.get(side) || 0;
          showFloatingBattleText(side, stageFloatLabel(stat, delta), delta > 0 ? 'float-healing' : 'float-damage', stack);
          stackBySide.set(side, stack + 1);
        }
      }
      if (changes.touched.size) visualBeat = 420;
    }
    // Weather, hazards and screens appear (and disappear) at their own point in the log.
    if (applyFieldLine(command, parts, visualField)) {
      renderFieldState(visualField);
      positionBattleFieldVisualsAll();
      visualBeat = Math.max(visualBeat, 420);
    }
    if (sidePrefix && ['-formechange', 'detailschange', '-transform'].includes(command)) {
      try { applyFormeVisual(command, parts, sidePrefix, visibleActive); } catch { /* the final snapshot fixes the sprite */ }
    }
    if (sidePrefix && command === '-start' && effectId(parts[3]) === 'typechange') {
      const visual = visibleActive.get(sidePrefix);
      const types = String(parts[4] || '').split('/').filter(Boolean);
      if (visual && types.length) {
        visual.types = types;
        renderBattleTypes(visual, sidePrefix);
        setHoverPokemon(visual, sidePrefix);
        const stack = stackBySide.get(sidePrefix) || 0;
        showFloatingBattleText(sidePrefix, 'TYPE CHANGED!', 'float-ability', stack);
        stackBySide.set(sidePrefix, stack + 1);
      }
    }

    let hpChangePercent = null;
    if ((command === '-damage' || command === '-heal' || command === '-sethp') && activeSlot) {
      const currentHp = parseHpCondition(parts[3]);
      const previous = hpByActive.get(activeSlot);
      if (currentHp && previous) {
        const maxhp = currentHp.maxhp || previous.maxhp;
        const hpDelta = currentHp.hp - previous.hp;
        // Damage or healing comes from the line itself (-damage: poison, burn, weather, Leech Seed,
        // recoil and attacks alike; -heal), and for -sethp (Pain Split) from which way the HP moved.
        const isHealing = command === '-heal' || (command === '-sethp' && hpDelta > 0);
        if (maxhp > 0 && hpDelta !== 0) {
          // The change between the percentages shown, so 100% -> 1% (Focus Sash) reads -99%.
          hpChangePercent = Math.max(1, Math.abs(hpPercent(previous.hp, maxhp) - hpPercent(currentHp.hp, maxhp)));
          const side = activeSlot.startsWith('p1') ? 'player' : 'opponent';
          const stack = stackBySide.get(side) || 0;
          stackBySide.set(side, stack + 1);
          showFloatingHpChange(side, hpChangePercent, isHealing, stack);
        }
        updateActiveHp(activeSlot.startsWith('p1') ? 'player' : 'opponent', currentHp.hp, maxhp);
        hpByActive.set(activeSlot, { hp: currentHp.hp, maxhp });
      }
    }

    const event = getBattleLine(line, hpChangePercent);
    if ((command === '-prepare' || (command === '-singleturn' && toId(parts[3]) === 'movefocuspunch')) && sidePrefix) {
      const stack = stackBySide.get(sidePrefix) || 0;
      triggerMovePreparation(line, sidePrefix, stack);
      stackBySide.set(sidePrefix, stack + 1);
    }
    if (command === 'miss' || command === '-miss' || command === '-fail' || command === 'cant' || command === '-block') {
      const floatSide = command === 'miss' || command === '-miss'
        ? sideOfIdent(parts[3]) || sidePrefix
        : sidePrefix;
      const stack = stackBySide.get(floatSide) || 0;
      const labels = {
        miss: 'MISS!',
        '-miss': 'MISS!',
        '-fail': 'FAILED!',
        '-block': 'BLOCKED!',
        cant: ({
          flinch: 'FLINCHED!',
          slp: 'ASLEEP!',
          frz: 'FROZEN!',
          par: 'PARALYZED!',
          confusion: 'CONFUSED!',
          recharge: 'RECHARGING!',
          Attract: 'IMMOBILIZED!',
        })[parts[3]] || VOLATILE_EFFECTS[effectId(parts[3])]?.float || "CAN'T MOVE!",
      };
      const className = command === 'miss' || command === '-miss' ? 'float-miss' : command === 'cant' ? 'float-cant' : 'float-fail';
      if (floatSide) {
        showFloatingBattleText(floatSide, labels[command], className, stack);
        stackBySide.set(floatSide, stack + 1);
      }
      // Flinch, full paralysis and freeze: Showdown's status animation on the Pokémon, then a beat
      // so it reads before the next action plays.
      if (command === 'cant' && CANT_MOVE_PROCS.has(parts[3]) && floatSide) {
        const animationMs = playShowdownStatus(parts[3], floatSide);
        playCantMoveFlash(floatSide, parts[3]);
        const flashMs = CANT_MOVE_FLASHES[parts[3]]?.duration || 0;
        visualBeat = Math.max(visualBeat, Math.max(animationMs, flashMs) + CANT_MOVE_HOLD_MS, CANT_MOVE_MIN_MS);
      }
    }
    // Confusion pauses like paralysis, freeze and sleep: every "is confused!" check plays Showdown's
    // confusion animation with a sway, then holds about a second before the Pokémon acts (or hurts
    // itself). Hitting itself plays Showdown's self-hit animation before the damage lands.
    if (command === '-activate' && sidePrefix && effectId(parts[3]) === 'confusion') {
      const stack = stackBySide.get(sidePrefix) || 0;
      showFloatingBattleText(sidePrefix, 'CONFUSED!', 'float-cant', stack);
      stackBySide.set(sidePrefix, stack + 1);
      const animationMs = playShowdownStatus('confused', sidePrefix);
      playCantMoveFlash(sidePrefix, 'confusion');
      visualBeat = Math.max(visualBeat, Math.max(animationMs, CANT_MOVE_FLASHES.confusion.duration) + CANT_MOVE_HOLD_MS, CANT_MOVE_MIN_MS);
    }
    if (command === '-damage' && sidePrefix && parts.some(part => /^\[from\]\s*confusion$/i.test(part))) {
      const animationMs = playShowdownStatus('confusedselfhit', sidePrefix);
      playCantMoveFlash(sidePrefix, 'confusedselfhit');
      visualBeat = Math.max(visualBeat, Math.max(animationMs, CANT_MOVE_FLASHES.confusedselfhit.duration) + CANT_MOVE_HOLD_MS);
    }
    // Status conditions pause like confusion: Showdown's status animation and a matching flash when
    // one lands, and again when burn or poison hurts at the end of the turn.
    if (command === '-status' && sidePrefix && !parts.includes('[silent]') && STATUS_FLOATS[parts[3]]) {
      const status = parts[3];
      const stack = stackBySide.get(sidePrefix) || 0;
      showFloatingBattleText(sidePrefix, STATUS_FLOATS[status], `float-status-${status}`, stack);
      stackBySide.set(sidePrefix, stack + 1);
      const animationMs = playShowdownStatus(status === 'tox' ? 'psn' : status, sidePrefix);
      playCantMoveFlash(sidePrefix, status);
      visualBeat = Math.max(visualBeat, Math.max(animationMs, CANT_MOVE_FLASHES[status]?.duration || 0) + CANT_MOVE_HOLD_MS, STATUS_MIN_MS);
    }
    if (command === '-damage' && sidePrefix) {
      const residual = parts.find(part => /^\[from\]\s*(brn|psn|tox)$/i.test(part))?.replace(/^\[from\]\s*/i, '').toLowerCase();
      if (residual) {
        const animationMs = playShowdownStatus(residual === 'tox' ? 'psn' : residual, sidePrefix);
        playCantMoveFlash(sidePrefix, residual);
        visualBeat = Math.max(visualBeat, Math.max(animationMs, CANT_MOVE_FLASHES[residual].duration) + CANT_MOVE_HOLD_MS);
      }
    }
    // Natural Cure (Showdown sends it silently as the Pokémon switches out): the ability banner and
    // "STATUS CURED" with a shimmer, then a short hold before the recall.
    if (command === '-curestatus' && sidePrefix && parts.some(part => /^\[from\]\s*ability:\s*natural ?cure$/i.test(part))) {
      const stack = stackBySide.get(sidePrefix) || 0;
      showFloatingBattleText(sidePrefix, 'NATURAL CURE!', 'float-ability', stack);
      showFloatingBattleText(sidePrefix, 'STATUS CURED', 'float-healing', stack + 2); // a full row above, no overlap
      stackBySide.set(sidePrefix, stack + 3);
      playCantMoveFlash(sidePrefix, 'naturalcure');
      visualBeat = Math.max(visualBeat, CANT_MOVE_FLASHES.naturalcure.duration + CANT_MOVE_HOLD_MS);
    }
    // Item consumption: the item plays out before the next action (showItemPop).
    if (command === '-enditem' && sidePrefix) {
      const mode = itemConsumption(parts);
      if (mode) {
        const ms = showItemPop(sidePrefix, parts[3], mode);
        const stack = stackBySide.get(sidePrefix) || 0;
        showFloatingBattleText(sidePrefix, `${String(parts[3]).toUpperCase()}!`, 'float-item', stack);
        stackBySide.set(sidePrefix, stack + 1);
        playCantMoveFlash(sidePrefix, mode === 'eat' ? 'eat' : 'useitem');
        if (ms) visualBeat = Math.max(visualBeat, ms + ITEM_HOLD_MS);
      } else if (parts.some(part => /^\[from\]\s*move:\s*knock ?off$/i.test(part))) {
        // Knock Off: after Showdown's Knock Off animation, the item spins away off the field.
        const ms = showItemPop(sidePrefix, parts[3], 'lose');
        const stack = stackBySide.get(sidePrefix) || 0;
        showFloatingBattleText(sidePrefix, 'KNOCKED OFF!', 'float-fail', stack);
        stackBySide.set(sidePrefix, stack + 1);
        if (ms) visualBeat = Math.max(visualBeat, ms + ITEM_HOLD_MS);
      }
    }
    // Infatuation pauses like confusion: every check before acting plays Showdown's heart animation
    // with a pink bob, then holds before the Pokémon acts (or is immobilized by love).
    if (command === '-activate' && sidePrefix && effectId(parts[3]) === 'attract') {
      const stack = stackBySide.get(sidePrefix) || 0;
      showFloatingBattleText(sidePrefix, 'INFATUATED!', 'float-cant', stack);
      stackBySide.set(sidePrefix, stack + 1);
      const animationMs = playShowdownStatus('attracted', sidePrefix);
      playCantMoveFlash(sidePrefix, 'attract');
      visualBeat = Math.max(visualBeat, Math.max(animationMs, CANT_MOVE_FLASHES.attract.duration) + CANT_MOVE_HOLD_MS, CANT_MOVE_MIN_MS);
    }
    // Curse's end-of-turn damage: Showdown's curse animation and a dark shudder before the next line.
    if (command === '-damage' && sidePrefix && parts.some(part => /^\[from\]\s*(move:\s*)?curse$/i.test(part))) {
      const animationMs = playShowdownStatus('cursed', sidePrefix);
      playCantMoveFlash(sidePrefix, 'cursed');
      visualBeat = Math.max(visualBeat, Math.max(animationMs, CANT_MOVE_FLASHES.cursed.duration) + CANT_MOVE_HOLD_MS);
    }
    if (command === '-crit' && sidePrefix) {
      const stack = stackBySide.get(sidePrefix) || 0;
      showFloatingBattleText(sidePrefix, 'CRITICAL HIT!', 'float-critical', stack);
      stackBySide.set(sidePrefix, stack + 1);
    }
    if ((command === '-ability' || command === '-activate') && sidePrefix) {
      const abilityName = command === '-ability'
        ? parts[3]
        : parts.find(part => /^\[from\] ability:/i.test(part))?.replace(/^\[from\] ability:\s*/i, '');
      if (abilityName) {
        const stack = stackBySide.get(sidePrefix) || 0;
        showFloatingBattleText(sidePrefix, `${abilityName.toUpperCase()}!`, 'float-ability', stack);
        stackBySide.set(sidePrefix, stack + 1);
      }
    }
    if (command === '-immune' && sidePrefix) showFloatingBattleText(sidePrefix, 'IMMUNE', 'float-immune');
    if (command === 'faint' && sidePrefix) {
      setWeatherSuppressor(visualField, sidePrefix, null);
      appendEvent(event);
      const faintedPokemon = visibleActive.get(sidePrefix);
      if (faintedPokemon) void playPokemonCry(faintedPokemon, sidePrefix);
      await playBattleExit(sidePrefix, true);
      continue;
    }

    if ((command === 'switch' || command === 'drag' || command === 'replace') && sidePrefix) {
      const transition = transitionBySide.get(sidePrefix);
      // Illusion breaking swaps the Pokémon on the spot (no recall), as in Showdown.
      if (!initial && command !== 'replace' && transition?.changed && !transition.fainted) {
        await playBattleExit(sidePrefix, false);
      }

      const side = sidePrefix === 'player' ? battle.player : battle.opponent;
      const switchSpecies = toId((parts[3] || '').split(',')[0]);
      const switchIdent = toId(ident.replace(/^p[12][a-z]?:\s*/i, ''));
      // Gen 5 Illusion: a disguised Zoroark enters under the copied Pokémon's name and species.
      const disguised = side.team.find(mon => mon.illusion && toId(mon.illusion.species) === switchSpecies &&
        toId(mon.illusion.name) === switchIdent);
      const speciesMatches = side.team.filter(mon => toId(mon.species) === switchSpecies);
      const entrant = disguised || speciesMatches.find(mon => toId(mon.name) === switchIdent) ||
        (speciesMatches.length === 1 ? speciesMatches[0] : null) ||
        side.team.find(mon => toId(mon.name) === switchIdent) ||
        speciesMatches[0] ||
        activePokemon(side, { includeFallback: sidePrefix === 'player' });
      let visual = null;
      if (entrant) {
        if (sidePrefix === 'opponent' && !revealedOpponentAbilities.get(entrant.slot)?.confirmed) {
          revealedOpponentAbilities.delete(entrant.slot);
        }
        // Draw the Pokémon as it is when it enters, not as it ends the turn: stat stages reset on a
        // switch (Baton Pass keeps them), and HP/status come from the switch line itself.
        const outgoing = visibleActive.get(sidePrefix);
        const batonPassed = lastMoveBySide.get(sidePrefix) === 'batonpass' || /baton ?pass/i.test(line);
        lastMoveBySide.delete(sidePrefix);
        visual = visualCopy(entrant);
        visual.boosts = batonPassed ? { ...(outgoing?.boosts || {}) } : {};
        visual.volatiles = batonPassed ? batonPassVolatiles(outgoing?.volatiles, state.gen) : {};
        const currentHp = parseHpCondition(parts[4]);
        if (currentHp) {
          visual.hp = currentHp.hp;
          visual.maxhp = currentHp.maxhp || visual.maxhp;
          const statusToken = String(parts[4]).trim().split(/\s+/)[1] || '';
          visual.status = statusToken === 'fnt' ? '' : statusToken;
        }
        renderSide(side, visual, sidePrefix);
        visibleActive.set(sidePrefix, visual);
        setWeatherSuppressor(visualField, sidePrefix, entrant.suppressesWeather || null);
        if (currentHp) {
          hpByActive.set(activeSlot, { hp: currentHp.hp, maxhp: visual.maxhp });
          updateActiveHp(sidePrefix, currentHp.hp, visual.maxhp);
        }
      }
      appendEvent(event);
      if (entrant) {
        const entrantId = toId(entrant.species);
        setTimeout(() => {
          if (toId($(`#${sidePrefix}-sprite`).dataset.spriteSpecies) === entrantId) void playPokemonCry(entrant, sidePrefix);
        }, 420);
        await playBattleEntry(sidePrefix);
      }
      continue;
    }

    appendEvent(event);
    if (command === 'move') {
      await wait(Math.max(MOVE_MIN_WAIT_MS, Math.min(MOVE_ANIMATION_MAX_WAIT_MS, moveAnimationMs + MOVE_ANIMATION_PADDING_MS)));
      if (asideSide) setSubstituteAside(asideSide, false);
    }
    else if (command === '-damage' || command === '-heal' || command === '-sethp') await wait(Math.max(480, visualBeat));
    else if (visualBeat) await wait(visualBeat);
    else if (event && state.currentLogSide && !/^Turn \d+$/.test(event.text)) await wait(180);
  }
  for (const [key, value] of activeHpSnapshot(battle)) hpByActive.set(key, value);
  state.hpByActive = hpByActive;
}

// The team slots the player may switch to now, from the server's own list of legal choices.
function legalSwitchSlots(actions) {
  const options = actions?.kind === 'switch' ? actions.options : actions?.kind === 'move' ? actions.switches : [];
  return new Set((options || []).map(option => option.index - 1));
}

function renderActions(battle) {
  const container = $('#action-buttons');
  const heading = $('#action-heading');
  container.replaceChildren();
  const actions = battle.player.actions;
  if (battle.ended) {
    heading.hidden = true;
    return;
  }
  heading.hidden = false;
  const forcedSwitch = actions.kind === 'switch';
  $('#action-heading span:last-child').textContent = forcedSwitch ? 'CHOOSE A POKÉMON'
    : actions.trapped ? 'CHOOSE A MOVE · TRAPPED, CAN\'T SWITCH' : 'CHOOSE AN ACTION';
  if (actions.kind === 'move') {
    actions.moves.forEach((move, index) => {
      const baseData = state.movesById.get(move.id);
      const displayName = moveDisplayName({ id: move.id, name: move.name, type: move.type });
      const data = baseData
        ? {
          ...baseData,
          name: displayName,
          ...(move.type ? { type: move.type } : {}),
          ...(move.category ? { category: move.category } : {}),
          ...(move.power !== undefined ? { power: move.power } : {}),
        }
        : baseData;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'action-button';
      button.disabled = move.disabled || state.busy;
      const copy = document.createElement('span');
      copy.className = 'action-copy';
      const name = document.createElement('span');
      name.className = 'action-name';
      name.textContent = displayName;
      const detail = document.createElement('span');
      detail.className = 'action-description';
      detail.textContent = `${move.pp ?? data?.pp ?? '—'} PP`;
      copy.append(name, detail);
      const type = document.createElement('span');
      type.className = 'action-type';
      type.textContent = data?.type.toUpperCase() || 'MOVE';
      type.style.color = TYPE_COLORS[data?.type] || '';
      button.append(copy);
      if (data) button.append(createCategoryIcon(data.category));
      button.append(type);
      if (data) button.append(createMoveTooltip(data, state.battle?.opponent.team.find(pokemon => pokemon.active)));
      button.classList.add('move-action');
      button.setAttribute('aria-label', `${displayName}; ${describeMove(data, state.battle?.opponent.team.find(pokemon => pokemon.active))}`);
      button.addEventListener('click', () => submitChoice(`move ${index + 1}`));
      container.append(button);
    });
  } else if (actions.kind === 'switch') {
    const prompt = document.createElement('div');
    prompt.className = 'switch-prompt';
    prompt.textContent = 'Choose a Pokémon from your party above to send it out.';
    container.append(prompt);
  } else {
    const waiting = document.createElement('div');
    waiting.className = 'log-entry log-system';
    waiting.textContent = 'Waiting for the next turn...';
    container.append(waiting);
  }
}

function createCategoryIcon(category) {
  const label = titleCase(String(category || 'status'));
  const icon = document.createElement('span');
  icon.className = `move-category-icon category-${label.toLowerCase()}`;
  const image = document.createElement('img');
  image.src = `/categories/${label}.png`;
  image.alt = '';
  image.setAttribute('aria-hidden', 'true');
  image.onerror = () => { image.hidden = true; };
  icon.setAttribute('role', 'img');
  icon.setAttribute('aria-label', `${label} move`);
  icon.title = `${label} move`;
  icon.append(image);
  return icon;
}

function moveEffectiveness(move, target) {
  if (!target?.revealed || !target.types?.length || move.category === 'Status') return null;
  const chart = state.dex.typeChart[move.type];
  if (!chart) return null;
  return target.types.reduce((multiplier, defendingType) => multiplier * (chart[defendingType] ?? 1), 1);
}

function effectivenessLabel(multiplier) {
  if (multiplier === null) return '—';
  if (multiplier === 0) return 'No effect';
  if (multiplier > 1) return `${multiplier}× · Super effective`;
  if (multiplier < 1) return `${multiplier}× · Not very effective`;
  return '1× · Normal effectiveness';
}

function describeMove(move, target) {
  if (!move) return 'Move details are unavailable.';
  const power = move.category === 'Status' ? '—' : (move.power || '—');
  const accuracy = move.accuracy === true ? '—' : `${move.accuracy}%`;
  const description = move.desc || move.shortDesc || 'No additional effect.';
  return `${move.type}-type ${move.category.toLowerCase()} move; Power ${power}; Accuracy ${accuracy}; Effectiveness ${effectivenessLabel(moveEffectiveness(move, target))}. ${description}`;
}

function createMoveTooltip(move, target) {
  const tooltip = document.createElement('span');
  tooltip.className = 'move-tooltip';
  tooltip.setAttribute('role', 'tooltip');
  const heading = document.createElement('span');
  heading.className = 'move-tooltip-heading';
  heading.textContent = move.name;
  const type = document.createElement('span');
  type.className = 'move-tooltip-type';
  type.textContent = `${move.type} · ${move.category}`;
  type.style.color = TYPE_COLORS[move.type] || '';
  const stats = document.createElement('span');
  stats.className = 'move-tooltip-stats';
  for (const [label, value] of [
    ['BP', move.category === 'Status' ? '—' : (move.power || '—')],
    ['ACCURACY', move.accuracy === true ? '—' : `${move.accuracy}%`],
    ['EFFECTIVENESS', effectivenessLabel(moveEffectiveness(move, target))],
  ]) {
    const stat = document.createElement('span');
    stat.textContent = `${label} ${value}`;
    stats.append(stat);
  }
  const description = document.createElement('span');
  description.className = 'move-tooltip-description';
  description.textContent = move.desc || move.shortDesc || 'No additional effect.';
  tooltip.append(heading, type, stats, description);
  return tooltip;
}

function activeTransition(previousSide, nextSide, { includeFallback = true } = {}) {
  if (!previousSide || !nextSide) return null;
  const outgoing = activePokemon(previousSide, { includeFallback });
  const incoming = activePokemon(nextSide, { includeFallback });
  if (!outgoing || !incoming) return null;
  const outgoingId = outgoing.slot ?? `${toId(outgoing.species)}:${toId(outgoing.name)}`;
  const incomingId = incoming.slot ?? `${toId(incoming.species)}:${toId(incoming.name)}`;
  const updatedOutgoing = outgoing.slot !== undefined
    ? nextSide.team.find(pokemon => pokemon.slot === outgoing.slot)
    : nextSide.team.find(pokemon => toId(pokemon.species) === toId(outgoing.species) && toId(pokemon.name) === toId(outgoing.name));
  const fainted = Boolean(updatedOutgoing?.fainted || updatedOutgoing?.hp <= 0);
  const changed = outgoingId !== incomingId;
  const newlyFainted = fainted && !outgoing.fainted;
  if (!changed && !newlyFainted) return null;
  return {
    fainted,
    exit: changed || newlyFainted,
    changed,
  };
}

function playBattleExit(prefix, fainted) {
  const sprite = $(`#${prefix}-sprite`);
  const shadow = $(`#${prefix}-shadow`);
  resetBattleSpriteMotion(sprite);
  clearBattleMoveEffects();
  clearBattleVolatileVisuals(prefix);
  sprite.classList.remove('pokemon-entering');
  sprite.classList.add(fainted ? 'fainting' : 'recalling');
  if (fainted) shadow.classList.add('fainting-shadow');
  const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 30 : (fainted ? 680 : 420);
  return new Promise(resolve => setTimeout(resolve, duration));
}

function playBattleEntry(prefix) {
  const sprite = $(`#${prefix}-sprite`);
  const side = sprite.closest('.battle-side');
  resetBattleSpriteMotion(sprite);
  const ball = document.createElement('span');
  ball.className = 'pokeball-throw';
  ball.setAttribute('aria-hidden', 'true');
  side.querySelector('.pokeball-throw')?.remove();
  sprite.classList.remove('fainting', 'recalling', 'pokemon-entering');
  sprite.hidden = false;
  const sideRect = side.getBoundingClientRect();
  const spriteRect = sprite.getBoundingClientRect();
  const spriteCenterX = spriteRect.left + spriteRect.width / 2;
  ball.style.left = `${spriteCenterX - sideRect.left - 12.5}px`;
  ball.style.right = 'auto';
  ball.style.top = `${spriteRect.top + spriteRect.height / 2 - sideRect.top}px`;
  sprite.classList.add('pokemon-entering');
  side.append(ball);
  ball.addEventListener('animationend', () => ball.remove(), { once: true });
  const finishEntry = event => {
    if (event.animationName !== 'pokemon-pop-in') return;
    sprite.classList.remove('pokemon-entering');
    sprite.removeEventListener('animationend', finishEntry);
  };
  sprite.addEventListener('animationend', finishEntry);
  return wait(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 35 : 1320);
}

async function renderBattle(battle, initial = false) {
  const previous = state.battle;
  const transitions = initial ? [] : [
    ['player', activeTransition(previous?.player, battle.player)],
    ['opponent', activeTransition(previous?.opponent, battle.opponent, { includeFallback: false })],
  ].filter(([, transition]) => transition);
  if (initial) {
    revealedOpponentAbilities.clear();
    setRandomBattleBackground();
    document.body.classList.add('battle-view-active');
    state.hpByActive = new Map();
    state.battle = battle;
    renderFieldState(emptyBattleField()); // weather/hazards from the opening log appear when it plays
    $('#opponent-name').textContent = battle.opponent.name.toUpperCase();
    $('#turn-number').textContent = String(Math.max(1, battle.turn)).padStart(2, '0');
    renderSide(battle.player, activePokemon(battle.player), 'player');
    renderSide(battle.opponent, activePokemon(battle.opponent, { includeFallback: false }), 'opponent');
    $('#player-sprite').hidden = true;
    $('#opponent-sprite').hidden = true;
    clearBattleVolatileVisuals('player'); // the opening log brings them back in order
    clearBattleVolatileVisuals('opponent');
    resetBattleWindow();
    renderParty(battle.player.team, $('#party-list'));
    renderParty(battle.opponent.team, $('#opponent-party-list'), true);
    $('#battle-screen').hidden = false;
    $('#builder-screen').hidden = true;
    startBattleMusic();
  }
  // If the playback fails part-way, the server's state still becomes the page's state (team, actions,
  // party buttons), so the page never acts on the team as it was before this turn.
  let playbackError = null;
  try {
    await appendBattleLog(battle.log, battle, transitions, initial ? null : previous, initial);
  } catch (error) {
    playbackError = error;
    console.error('Battle playback failed; showing the latest state instead.', error);
  }
  state.battle = battle;
  renderFieldState(battle.field);
  $('#opponent-name').textContent = battle.opponent.name.toUpperCase();
  $('#turn-number').textContent = String(Math.max(1, battle.turn)).padStart(2, '0');
  renderSide(battle.player, activePokemon(battle.player), 'player');
  renderSide(battle.opponent, activePokemon(battle.opponent, { includeFallback: false }), 'opponent');
  positionBattleFieldVisualsAll();
  renderParty(battle.player.team, $('#party-list'));
  renderParty(battle.opponent.team, $('#opponent-party-list'), true);
  renderActions(battle);
  if (battle.ended) finishBattle(battle);
  if (playbackError) showToast('Some of that turn could not be animated; the battle is up to date.');
}

function loadRunHistory() {
  return Array.isArray(state.save?.history) ? state.save.history : [];
}

function renderHistory() {
  const container = $('#history-list');
  container.replaceChildren();
  const runs = loadRunHistory();
  if (!runs.length) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = 'No completed runs yet. Local records appear here after a run ends.';
    container.append(empty);
    return;
  }
  for (const run of runs) {
    const card = document.createElement('article'); card.className = 'history-run';
    const heading = document.createElement('div'); heading.className = 'history-run-heading';
    const floor = document.createElement('b'); floor.textContent = `FLOOR ${run.floor}${run.abandoned ? ' · ABANDONED' : ''}`;
    const date = document.createElement('span'); date.textContent = new Date(run.date).toLocaleDateString();
    heading.append(floor, date);
    const party = document.createElement('div'); party.className = 'history-team';
    for (const mon of run.team) {
      const item = document.createElement('div'); item.className = 'history-pokemon';
      const img = document.createElement('img'); img.src = spriteSources(mon.species)[0]; img.alt = '';
      const details = document.createElement('div');
      const name = document.createElement('b'); name.textContent = mon.species;
      const heldItem = document.createElement('span'); heldItem.textContent = mon.item || 'No item';
      const moves = document.createElement('small'); moves.textContent = mon.moves.join(' · ');
      details.append(name, heldItem, moves); item.append(img, details); party.append(item);
    }
    card.append(heading, party); container.append(card);
  }
}

// Keep facility-specific battle and roster labels in one place.
function applyFacilityLabels(facility) {
  const info = FACILITY_INFO[facilityOrDefault(facility)];
  const generation = GENERATION_INFO[state.gen];
  $('#rule-generation').textContent = `GEN ${generation.roman}`;
  document.title = `Battle Tower — ${generation.region} '${generation.year}`;
  $('#start-battle .button-label').textContent = info.startLabel;
  for (const selector of ['#team-rule-level', '#log-level']) $(selector).textContent = `LEVEL ${info.level}`;
  $('#rule-level-number').textContent = String(info.level);
  $('#team-rule-facility').textContent = info.label.toUpperCase();
  $('#battle-screen .battle-heading h1 em').textContent = info.label;
}

async function defaultTeamFor(facility) {
  if (facility === 'tower') return sampleTeamFor(state.gen);
  const eligible = builderSpecies().filter(species => species.tier === 'LC' && isLittleCupEligible(species)).slice(0, MAX_TEAM_SIZE);
  return Promise.all(eligible.map(species => createDefaultTeamSet(species)));
}

async function initialTeamFor(facility) {
  const savedTeam = state.save.team;
  if (Array.isArray(savedTeam) && savedTeam.length > 0 && savedTeam.length <= MAX_TEAM_SIZE) {
    if (facility === 'tower' || savedTeam.every(mon => isLittleCupEligible(state.speciesById.get(toId(mon.species))))) {
      return savedTeam;
    }
  }
  return defaultTeamFor(facility);
}

// reload: the generation changed, so the facility's save, teams and labels all come from it again.
async function changeFacility(facility, { reload = false } = {}) {
  const previousFacility = state.facility;
  if (previousFacility !== facility || reload) setTeamTextVisible(false);
  if (previousFacility !== facility && state.teamBank && !reload) saveTeamBank();
  if (facility !== previousFacility || reload) {
    state.save = loadSave(facility, state.gen); // each facility has its own floor, team and history
  }
  state.facility = facility;
  try { localStorage.setItem(facilityKey(state.gen), facility); } catch { }
  $('#floor-number').textContent = String(currentFloor());
  applyFacilityLabels(facility);
  const generatedTeamFacility = isGeneratedTeamFacility(facility);
  // Little Cup always uses Little Cup Pokémon, so the tier choice beside the start button is hidden there.
  $('#opponent-tier-control').hidden = facility === 'little-cup';
  document.querySelector('.builder-grid').hidden = generatedTeamFacility;
  $('#random-facility-note').hidden = !generatedTeamFacility;
  $('.mechanics-note').hidden = generatedTeamFacility;
  $('#team-tab').textContent = facility === 'metronome'
    ? 'METRONOME BATTLE'
    : facility === 'randoms' ? 'RANDOM BATTLE' : facility === 'draft' ? 'CLASSIC BATTLE' : 'TEAM BUILDER';
  $('#team-tab').hidden = generatedTeamFacility;
  if (facility === 'metronome') {
    $('#generated-facility-label').textContent = 'METRONOME TOWER RULES';
    $('#generated-facility-heading').textContent = 'Every Pokémon knows only Metronome.';
    $('#generated-facility-description').textContent =
      'Six unique fully evolved Pokémon at level 100. All have a neutral nature, no EVs, and a Leppa Berry.';
  } else if (facility === 'draft') {
    $('#generated-facility-label').textContent = 'CLASSIC TOWER RULES';
    $('#generated-facility-heading').textContent = 'Start with three random Pokémon. Take one from every trainer you beat.';
    $('#generated-facility-description').textContent =
      'You and each opponent get three Pokémon at level 100 from the Pokémon tier chosen below. After a win you may ' +
      'take one of the beaten trainer\'s Pokémon in place of one of yours, and your team carries on through the run.';
  } else {
    $('#generated-facility-label').textContent = 'RANDOM TEAM FORMAT';
    $('#generated-facility-heading').textContent = 'Both sides receive a fresh random team.';
    $('#generated-facility-description').textContent =
      'Six unique fully evolved Pokémon at level 100. A fresh random team is generated for you and your opponent on every floor.';
  }
  document.querySelectorAll('[data-facility]').forEach(button => {
    button.classList.toggle('selected', button.dataset.facility === facility);
    button.setAttribute('aria-pressed', String(button.dataset.facility === facility));
  });
  if (generatedTeamFacility) {
    state.teamBank = null;
    state.team = state.save.runActive && Array.isArray(state.save.team)
      ? ensureTeamDefaults(state.save.team)
      : [];
    renderRoster();
  } else {
    const initialTeam = await initialTeamFor(facility);
    state.teamBank = loadTeamBank(facility, initialTeam, state.gen);
    state.selectedTeam = state.teamBank.selected;
    state.team = ensureTeamDefaults(clone(state.teamBank.teams[state.selectedTeam]));
    state.selected = 0;
    renderRoster(); await renderEditor(); renderSpeciesOptions();
  }
}

// ---- Classic Tower: after a win, swap one of your Pokémon for one of the beaten trainer's -------
// The server sends the trainer's sets as `draftOffer` with the winning state. A swap replaces the
// saved team at once (one swap per win); leaving it alone keeps the team as it is.
const draftSwap = { offer: [], incoming: null, outgoing: null, done: '' };

// Arceus-Fire and Arceus are one Pokémon for the species clause (Gen 4+), as on the server.
const clauseIdOf = set => {
  const species = getSpecies(set);
  return state.gen >= 4 && species?.baseSpecies ? toId(species.baseSpecies) : toId(set?.species);
};

const DRAFT_STAT_LABELS = { hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };

// "Adamant (+Atk −SpA)", or just the name for a neutral nature.
function draftNatureText(natureName) {
  const name = natureName || 'Serious';
  const nature = state.dex.natures.find(entry => toId(entry.name) === toId(name));
  return nature?.plus && nature?.minus
    ? `${nature.name} (+${DRAFT_STAT_LABELS[nature.plus]} −${DRAFT_STAT_LABELS[nature.minus]})`
    : name;
}

// "252 Atk / 252 Spe / 4 HP": the stats with EVs, in the usual stat order.
function draftEvText(evs) {
  const parts = STAT_KEYS.filter(stat => Number(evs?.[stat]) > 0).map(stat => `${evs[stat]} ${DRAFT_STAT_LABELS[stat]}`);
  return parts.length ? parts.join(' / ') : 'No EVs';
}

function draftCard(set, index, side) {
  const species = getSpecies(set);
  const card = document.createElement('button');
  card.type = 'button';
  const selected = draftSwap[side === 'offer' ? 'incoming' : 'outgoing'] === index;
  card.className = `draft-card${selected ? ' selected' : ''}`;
  card.setAttribute('aria-pressed', String(selected));
  card.disabled = Boolean(draftSwap.done);
  const image = document.createElement('img');
  image.alt = '';
  setPartySprite(image, { ...(species || { species: set.species }), shiny: set.shiny });
  const details = document.createElement('div');
  const heading = document.createElement('span');
  heading.className = 'draft-card-heading';
  const name = document.createElement('b'); name.textContent = species?.name || set.species;
  const types = document.createElement('span');
  types.className = 'draft-card-types';
  types.append(...(species?.types || []).map(type => makeTypeChip(type)));
  heading.append(name, types);
  const heldItem = document.createElement('span');
  heldItem.className = 'draft-card-item';
  if (set.item) {
    const item = state.dex.items.find(entry => entry.id === toId(set.item)) || { id: toId(set.item), name: set.item };
    const icon = document.createElement('img');
    icon.className = 'draft-card-item-icon';
    icon.alt = '';
    setItemIcon(icon, item);
    heldItem.append(icon);
  }
  heldItem.append(`${set.item || 'No item'} · ${set.ability}`);
  const spread = document.createElement('span');
  spread.textContent = `${draftNatureText(set.nature)} · ${draftEvText(set.evs)}`;
  const moves = document.createElement('small'); moves.textContent = (set.moves || []).join(' · ');
  details.append(heading, heldItem, spread, moves);
  card.append(image, details);
  card.addEventListener('click', () => {
    const key = side === 'offer' ? 'incoming' : 'outgoing';
    draftSwap[key] = draftSwap[key] === index ? null : index;
    renderDraftSwap();
  });
  return card;
}

// Why the chosen swap cannot be made ('' when it can).
function draftSwapProblem() {
  const { incoming, outgoing } = draftSwap;
  if (incoming === null || outgoing === null) return '';
  const taken = draftSwap.offer[incoming];
  const clash = state.save.team.find((set, index) => index !== outgoing && clauseIdOf(set) === clauseIdOf(taken));
  return clash ? `Your team already has ${getSpecies(clash)?.name || clash.species}.` : '';
}

function renderDraftSwap() {
  const panel = $('#draft-swap');
  panel.hidden = !draftSwap.offer.length;
  if (panel.hidden) return;
  $('#draft-offer-list').replaceChildren(...draftSwap.offer.map((set, index) => draftCard(set, index, 'offer')));
  $('#draft-team-list').replaceChildren(...state.save.team.map((set, index) => draftCard(set, index, 'team')));
  const problem = draftSwapProblem();
  $('#draft-swap-status').textContent = draftSwap.done || problem ||
    'Pick one of theirs to take and one of yours to release, then press Swap. Go to the next floor to keep your team.';
  $('#draft-swap-confirm').disabled = Boolean(draftSwap.done) || Boolean(problem) ||
    draftSwap.incoming === null || draftSwap.outgoing === null;
}

function showDraftSwap(offer) {
  Object.assign(draftSwap, { offer: Array.isArray(offer) ? clone(offer) : [], incoming: null, outgoing: null, done: '' });
  renderDraftSwap();
}

function confirmDraftSwap() {
  const { incoming, outgoing } = draftSwap;
  if (draftSwap.done || incoming === null || outgoing === null || draftSwapProblem()) return;
  // The newcomer plays at the team's level (level 5 when the run was dealt from the LC tier).
  const taken = { ...clone(draftSwap.offer[incoming]), name: '', level: state.save.team[0]?.level || levelFor('draft') };
  const released = state.save.team[outgoing];
  state.save.team = state.save.team.map((set, index) => (index === outgoing ? taken : set));
  commitSave();
  state.team = ensureTeamDefaults(clone(state.save.team));
  renderRoster();
  draftSwap.done = `${getSpecies(taken)?.name || taken.species} joined your team in place of ` +
    `${getSpecies(released)?.name || released.species}.`;
  renderDraftSwap();
}

function finishBattle(battle) {
  stopBattleMusic();
  const result = recordBattleResult(battle.winner, battle.player.name, battle.nextPlayerTeam);
  showDraftSwap(result?.didWin && state.facility === 'draft' ? battle.draftOffer : []);
  const fought = result?.fought ?? state.battleFloor ?? currentFloor();
  $('#floor-number').textContent = String(fought);
  $('#battle-result').hidden = false;
  $('#result-title').textContent = result
    ? (result.didWin ? 'Floor cleared!' : 'Run ended.')
    : 'Battle drawn.';
  $('#result-title').style.color = result?.didWin ? 'var(--acid)' : 'var(--coral)';
  $('#result-subtitle').textContent = result
    ? (result.didWin ? `Floor ${fought} cleared.` : `Run ended on floor ${fought}. Your next run restarts at Floor 1.`)
    : 'No winner was decided. Your saved run is unchanged.';
  $('#next-battle .button-label').textContent = result?.didWin
    ? 'NEXT FLOOR'
    : (result ? 'RESTART FROM FLOOR 1' : 'RETRY FLOOR');
  $('#action-heading').hidden = true;
  $('#action-buttons').replaceChildren();
}

// ---- The trainer's AI, run in this browser (server AI_MODE=client) ----------------------------
// The server sends `battle.ai` (a token and a snapshot of the battle) whenever the trainer has a
// decision to make. The search runs in a Web Worker as soon as the state arrives, so it overlaps
// the turn's animations and the player's own thinking; its answer goes back with the next request.
// If the worker cannot run or is too slow, the answer is null and the server's heuristic AI plays.
const opponentAi = { worker: null, workerUrl: '', failed: false, waiting: new Map(), pending: null };

function resolveOpponentSearches() {
  for (const resolve of opponentAi.waiting.values()) resolve({ choice: null });
  opponentAi.waiting.clear();
}

function opponentAiWorker(url) {
  if (opponentAi.failed || typeof Worker === 'undefined' || !url) return null;
  if (opponentAi.worker && opponentAi.workerUrl === url) return opponentAi.worker;
  opponentAi.worker?.terminate();
  resolveOpponentSearches();
  try {
    const worker = new Worker(url);
    worker.addEventListener('message', ({ data }) => opponentAi.waiting.get(data?.token)?.(data));
    worker.addEventListener('error', event => {
      // The worker could not load or crashed: the server's heuristic AI takes over for good.
      event.preventDefault?.();
      opponentAi.failed = true;
      worker.terminate();
      resolveOpponentSearches();
    });
    opponentAi.worker = worker;
    opponentAi.workerUrl = url;
    return worker;
  } catch {
    opponentAi.failed = true;
    return null;
  }
}

function startOpponentThinking(battle) {
  const request = battle?.ai;
  if (!request) {
    opponentAi.pending = null;
    return;
  }
  if (opponentAi.pending?.token === request.token) return;
  const worker = opponentAiWorker(request.worker);
  // The search gets its own time limit, plus time for a first load of the worker.
  const limitMs = (Number(request.settings?.timeMs) || 1500) + 3000;
  const search = worker
    ? new Promise(resolve => {
      opponentAi.waiting.set(request.token, data => {
        opponentAi.waiting.delete(request.token);
        resolve(typeof data?.choice === 'string' ? data.choice : null);
      });
      worker.postMessage({
        token: request.token, snapshot: request.snapshot, snapshots: request.snapshots,
        settings: request.settings, simVersion: request.simVersion,
      });
    })
    : Promise.resolve(null);
  opponentAi.pending = { token: request.token, search, limitMs };
}

// The trainer's answer for the server ({ token, choice }), or undefined when it has nothing to decide.
async function opponentAnswer() {
  const pending = opponentAi.pending;
  if (!pending) return undefined;
  let timer;
  const choice = await Promise.race([
    pending.search,
    new Promise(resolve => { timer = setTimeout(() => resolve(null), pending.limitMs); }),
  ]);
  clearTimeout(timer);
  return { token: pending.token, choice };
}

async function startBattle() {
  if (state.busy) return;
  state.busy = true;
  const button = $('#start-battle');
  button.disabled = true;
  button.querySelector('.button-label').textContent = 'PREPARING TEAM...';
  setBattleLoading(true);
  try {
    prepareBattleTheme();
    const error = null; // The server validates user-built teams and generates facility teams.
    $('#builder-error').hidden = !error;
    $('#builder-error').textContent = error || '';
    if (error) {
      stopBattleMusic();
      return;
    }

    const battle = await api('/api/battles', {
      method: 'POST',
      body: JSON.stringify({
        team: isGeneratedTeamFacility(state.facility) ? (state.save.runActive ? state.save.team : []) : state.team,
        facility: state.facility,
        gen: state.gen,
        aiKnowledge: state.aiKnowledge,
        opponentTier: effectiveOpponentTier(),
      }),
    });
    startOpponentThinking(battle);
    if (isGeneratedTeamFacility(state.facility)) {
      state.team = battle.player.team.map(mon => ({
        species: mon.species, name: '', level: mon.level || levelFor(state.facility), item: mon.item,
        ability: mon.ability, nature: mon.nature, moves: (mon.moves || []).map(move => move.name), evs: mon.evs || {},
        ivs: mon.ivs || perfectIvs(), shiny: mon.shiny, happiness: 255
      }));
      state.team.forEach(syncHiddenPowerIvs);
      renderRoster();
    }
    state.battleFloor = currentFloor();
    setBattleLoading(false);
    $('#battle-log').replaceChildren();
    state.currentLogSide = null;
    $('#battle-turn-message').replaceChildren();
    $('#battle-result').hidden = true;
    showDraftSwap([]);
    $('#floor-number').textContent = String(currentFloor());
    await renderBattle(battle, true);
  } catch (requestError) {
    stopBattleMusic();
    $('#builder-error').textContent = requestError.message;
    $('#builder-error').hidden = false;
  } finally {
    setBattleLoading(false);
    state.busy = false;
    button.disabled = false;
    button.querySelector('.button-label').textContent = FACILITY_INFO[state.facility].startLabel;
    if (state.battle) {
      renderActions(state.battle);
      renderParty(state.battle.player.team, $('#party-list'));
      renderParty(state.battle.opponent.team, $('#opponent-party-list'), true);
    }
  }
}

// choice null: send only the trainer's answer (resuming a turn whose choice the server already has).
async function submitChoice(choice, { resumeAttempt = 0 } = {}) {
  if (!state.battle || state.busy) return;
  state.busy = true;
  let turnResolved = false;
  let failed = false;
  renderActions(state.battle);
  try {
    // The player's choice goes with the trainer's answer. When the battle then needs only the
    // trainer (e.g. replacing a fainted Pokémon while the player waits), its answer is sent alone.
    let playerChoice = choice;
    for (let request = 0; request < 12; request += 1) {
      const ai = await opponentAnswer();
      const result = await api(`/api/battles/${state.battle.id}`, {
        method: 'POST',
        body: JSON.stringify({ ...(playerChoice ? { choice: playerChoice } : {}), ...(ai ? { ai } : {}) }),
      });
      startOpponentThinking(result);
      await renderBattle(result);
      playerChoice = null;
      if (!state.battle || state.battle.ended || state.battle.player.actions?.kind !== 'waiting' || !state.battle.ai) break;
    }
    turnResolved = true;
  } catch (error) {
    failed = true;
    showToast(error.message);
    // A refused choice comes with the actions as they now stand (e.g. a trap revealed by the refusal).
    if (error.body?.actions && state.battle) {
      state.battle.player.actions = error.body.actions;
      failed = false; // nothing to resume: the battle is waiting for the player's new choice
    }
    renderActions(state.battle);
  } finally {
    state.busy = false;
    if (state.battle) {
      renderActions(state.battle);
      renderParty(state.battle.player.team, $('#party-list'));
      renderParty(state.battle.opponent.team, $('#opponent-party-list'), true);
      if (turnResolved && !state.battle.ended && state.battle.player.actions?.kind !== 'switch') {
        state.currentLogSide = null;
        $('#battle-turn-message').replaceChildren();
      }
      // Still waiting on the trainer after an error (the player's choice is already in): pick the
      // turn back up instead of leaving the page with nothing it can do.
      const stillWaiting = !state.battle.ended && state.battle.player.actions?.kind === 'waiting';
      if (stillWaiting && (failed || !turnResolved || state.battle.ai) && resumeAttempt < 2) {
        setTimeout(() => submitChoice(null, { resumeAttempt: resumeAttempt + 1 }), 600);
      }
    }
  }
}

function bindBattleEvents() {
  $('#start-battle').addEventListener('click', startBattle);
  const settingsDialog = $('#settings-dialog');
  $('#settings-button').addEventListener('click', () => settingsDialog.showModal());
  $('#settings-close').addEventListener('click', () => settingsDialog.close());
  settingsDialog.addEventListener('click', event => {
    if (event.target === settingsDialog) settingsDialog.close();
  });
  const sfxVolume = $('#sfx-volume');
  sfxVolume.value = String(state.sfxVolume);
  $('#sfx-volume-value').value = `${state.sfxVolume}%`;
  $('#sfx-volume-value').textContent = `${state.sfxVolume}%`;
  sfxVolume.addEventListener('input', () => setSfxVolume(sfxVolume.value));
  const musicVolume = $('#music-volume');
  musicVolume.value = String(state.musicVolume);
  $('#music-volume-value').value = `${state.musicVolume}%`;
  $('#music-volume-value').textContent = `${state.musicVolume}%`;
  musicVolume.addEventListener('input', () => setMusicVolume(musicVolume.value));
  const aiKnowledge = $('#ai-knowledge');
  aiKnowledge.value = state.aiKnowledge;
  showAiKnowledgeHelp();
  aiKnowledge.addEventListener('change', () => setAiKnowledge(aiKnowledge.value));
  const opponentTier = $('#opponent-tier');
  renderOpponentTierSetting();
  opponentTier.addEventListener('change', () => setOpponentTier(opponentTier.value));
  const leaveDialog = $('#leave-confirmation');
  $('#back-to-team').addEventListener('click', () => {
    leaveDialog.returnValue = '';
    leaveDialog.showModal();
  });
  $('#stay-in-battle').addEventListener('click', () => leaveDialog.close());
  $('#confirm-leave-run').addEventListener('click', () => {
    const endedOn = state.battleFloor ?? currentFloor();
    leaveDialog.close();
    document.body.classList.remove('battle-view-active');
    stopBattleMusic();
    $('#battle-screen').hidden = true;
    $('#builder-screen').hidden = false;
    failRun(state.save);
    if (isGeneratedTeamFacility(state.facility)) state.team = [];
    $('#floor-number').textContent = String(currentFloor());
    showToast(`Run ended on floor ${endedOn}.`);
  });
  leaveDialog.addEventListener('click', event => {
    if (event.target === leaveDialog) leaveDialog.close();
  });
  $('#next-battle').addEventListener('click', startBattle);
  $('#draft-swap-confirm').addEventListener('click', confirmDraftSwap);
  bindHoverCards();
  document.querySelectorAll('[data-facility]').forEach(button => button.addEventListener('click', async () => {
    try { await changeFacility(button.dataset.facility); setBuilderView(false); }
    catch (error) { showToast(error.message); }
  }));
  document.querySelectorAll('[data-facility]').forEach(button => {
    const selected = button.dataset.facility === state.facility;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  const setBuilderView = history => {
    const isGeneratedFacility = isGeneratedTeamFacility(state.facility);
    $('#history-screen').hidden = !history;
    $('#team-tab').hidden = isGeneratedFacility;
    document.querySelector('.builder-grid').hidden = history || isGeneratedFacility;
    $('#random-facility-note').hidden = !isGeneratedFacility || history;
    $('.mechanics-note').hidden = isGeneratedFacility;
    document.querySelector('.builder-bottom').hidden = history;
    $('#builder-error').hidden = true
    $('#team-tab').classList.toggle('active', !history);
    $('#history-tab').classList.toggle('active', history);
    if (history) renderHistory();
  };
  const continueDialog = $('#continue-run-confirmation');
  $('#continue-saved-run').addEventListener('click', () => {
    continueDialog.close();
    startBattle();
  });
  $('#close-saved-run').addEventListener('click', () => {
    continueDialog.close();
    failRun(state.save);
    if (isGeneratedTeamFacility(state.facility)) state.team = [];
    renderRoster();
    if (!isGeneratedTeamFacility(state.facility)) renderEditor().catch(error => showToast(error.message));
    $('#floor-number').textContent = String(currentFloor());
    showToast('Saved run closed. Start a new run from the team builder.');
  });
  $('#team-tab').addEventListener('click', () => setBuilderView(false));
  $('#history-tab').addEventListener('click', () => setBuilderView(true));
  $('#clear-history').addEventListener('click', () => { state.save.history = []; renderHistory(); });
}

// Loads a generation's Pokédex (once per generation) and makes it the one the page uses.
async function useGenerationDex(gen) {
  if (!state.dexByGen.has(gen)) state.dexByGen.set(gen, await api('/api/dex', {}, gen));
  state.gen = gen;
  state.dex = state.dexByGen.get(gen);
  state.speciesById = new Map(state.dex.species.map(species => [species.id, species]));
  state.movesById = new Map(state.dex.moves.map(move => [move.id, move]));
  resetSpeciesSearch();
  populateSpeciesPicker();
  renderOpponentTierSetting();
}

function renderGenerationSwitch() {
  document.querySelectorAll('[data-generation]').forEach(button => {
    const selected = Number(button.dataset.generation) === state.gen;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}

function offerSavedRun() {
  if (!state.save.runActive) return;
  $('#saved-run-floor').textContent = String(currentFloor());
  $('#continue-run-confirmation').showModal();
}

// Each generation is its own tower: its own Pokédex, team builder, teams, saves and history.
// It can only change from the team builder, never during a battle.
async function changeGeneration(gen) {
  gen = generationOrDefault(gen);
  if (gen === state.gen || state.busy || !$('#battle-screen').hidden) return;
  state.busy = true;
  const previous = state.gen;
  try {
    closeMovePicker(false);
    if (state.teamBank) saveTeamBank();
    await useGenerationDex(gen);
    try { localStorage.setItem(GENERATION_KEY, String(gen)); } catch { }
    renderGenerationSwitch();
    $('#builder-error').hidden = true;
    state.busy = false;
    await changeFacility(savedFacilityFor(gen), { reload: true });
    $('#floor-number').textContent = String(currentFloor());
    $('#team-tab').click(); // back to the builder view, as a facility change does
    offerSavedRun();
  } catch (error) {
    state.busy = false;
    if (state.gen !== previous) {
      // Back to the generation that was open, so the page never mixes two generations' data.
      try {
        await useGenerationDex(previous);
        localStorage.setItem(GENERATION_KEY, String(previous));
        await changeFacility(savedFacilityFor(previous), { reload: true });
      } catch { /* the toast below explains; a reload restores the page */ }
    }
    renderGenerationSwitch();
    showToast(`Could not open Generation ${GENERATION_INFO[gen].roman}: ${error.message}`);
  }
}

async function initialize() {
  document.querySelectorAll('[data-generation]').forEach(button => button.addEventListener('click', () => {
    changeGeneration(Number(button.dataset.generation)).catch(error => showToast(error.message));
  }));
  renderGenerationSwitch();
  try {
    await useGenerationDex(state.gen);

    bindEditorEvents();
    bindBattleEvents();
    await changeFacility(state.facility, { reload: true });
    $('#floor-number').textContent = String(currentFloor());
    $('#start-battle').disabled = false;
    $('#builder-error').hidden = true;
    offerSavedRun();
  } catch (error) {
    $('#builder-error').textContent = `The simulator could not load its Generation ${GENERATION_INFO[state.gen].roman} data: ${error.message}`;
    $('#builder-error').hidden = false;
    $('#start-battle').disabled = true;
  }
}

initialize();