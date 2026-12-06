// Single source of truth for everything the server and the browser must agree on.
//   server:  import ... from './public/battle-data.js'
//   browser: import ... from './battle-data.js'
// Add or change a rule here and both sides pick it up. No dependencies, so it is unit-tested.

const toId = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// ---- Facilities ---------------------------------------------------------------------
export const FACILITIES = ['tower', 'little-cup', 'randoms', 'metronome'];
export const GENERATED_TEAM_FACILITIES = ['randoms', 'metronome'];
export const isGeneratedTeamFacility = facility => GENERATED_TEAM_FACILITIES.includes(facility);
export const FACILITY_INFO = {
    tower: { label: 'Singles', level: 50, dexLabel: 'DEX', startLabel: 'ENTER THE TOWER' },
    'little-cup': { label: 'Little Cup', level: 5, dexLabel: 'LITTLE CUP', startLabel: 'ENTER LITTLE CUP' },
    randoms: { label: 'Randoms', level: 50, dexLabel: 'RANDOMS', startLabel: 'ENTER RANDOMS TOWER' },
    metronome: { label: 'Metronome Tower', level: 50, dexLabel: 'METRONOME', startLabel: 'ENTER METRONOME TOWER' },
};
export const facilityOrDefault = value => (FACILITIES.includes(value) ? value : 'tower');
export const levelFor = facility => FACILITY_INFO[facilityOrDefault(facility)].level;
// Every level a facility uses (50 for most, 5 for Little Cup); anything else is rejected.
export const BATTLE_LEVELS = [...new Set(Object.values(FACILITY_INFO).map(info => info.level))];

// ---- Stats ---------------------------------------------------------------------------
// [key, builder label]. The order is the order every table in the UI uses.
export const STATS = [
    ['hp', 'HP'], ['atk', 'ATK'], ['def', 'DEF'],
    ['spa', 'SP.ATK'], ['spd', 'SP.DEF'], ['spe', 'SPEED'],
];
export const STAT_KEYS = STATS.map(([key]) => key);
// Names used in the battle log and effect chips. Accuracy and evasion only exist as stat stages.
export const STAT_NAMES = {
    hp: 'HP', atk: 'Atk', def: 'Def', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Spe', accuracy: 'Accuracy', evasion: 'Evasion',
};
export const STAGE_STATS = ['atk', 'def', 'spa', 'spd', 'spe', 'accuracy', 'evasion'];
export const MAX_IV = 31;
// Gen 3 limits: 255 EVs in one stat, 508 across all six.
export const MAX_STAT_EV = 255;
export const MAX_TOTAL_EV = 508;
// A new object every time, so callers can change theirs freely.
export const perfectIvs = () => Object.fromEntries(STAT_KEYS.map(key => [key, MAX_IV]));
export const statName = stat => STAT_NAMES[stat] || stat;
// Floating "ATK ▲" labels: the builder label, or the full name for accuracy / evasion.
export const statFloatLabel = stat => (STATS.find(([key]) => key === stat)?.[1] ?? statName(stat)).toUpperCase();

// ---- Stat formulas (Gen 3) ------------------------------------------------------------
// floor((floor((2 * base + iv + floor(ev / 4)) * level / 100) + 5) * nature) -- not HP, which has its own formula.
export function gen3Stat(base, level, { iv = MAX_IV, ev = 0, nature = 1 } = {}) {
    return Math.floor((Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + 5) * nature);
}

// What an opponent's Speed could be before items, abilities and stat changes: from a Speed-lowering nature with no
// EVs up to a Speed-raising nature with the most EVs. IVs are taken as 31, which is what every opponent here has.
export function speedRange(baseSpeed, level) {
    return {
        min: gen3Stat(baseSpeed, level, { ev: 0, nature: 0.9 }),
        max: gen3Stat(baseSpeed, level, { ev: MAX_STAT_EV, nature: 1.1 }),
    };
}

// The Speed effects the player can see: stat stages, and paralysis (a quarter of Speed in Gen 3).
export function modifiedSpeed(speed, { stage = 0, paralyzed = false } = {}) {
    const clamped = Math.max(-6, Math.min(6, stage));
    let value = clamped >= 0 ? Math.floor((speed * (2 + clamped)) / 2) : Math.floor((speed * 2) / (2 - clamped));
    if (paralyzed) value = Math.floor(value / 4);
    return value;
}

// ---- Effect ids in log lines ---------------------------------------------------------
// '|-start|p1a: X|move: Leech Seed'  ->  effectName 'Leech Seed', effectId 'leechseed'
// (a leading '[from] ' marker is dropped too)
export const effectName = text => String(text ?? '').replace(/^\[from\]\s*/, '').replace(/^(move|ability|item):\s*/i, '');
export const effectId = text => toId(effectName(text));

// ---- Hazards and screens -------------------------------------------------------------
// One row per side condition the field shows. images(layers) lists the effect images to draw.
const layered = (asset, max) => layers => Array(Math.max(1, Math.min(max, layers || 1))).fill(asset);
export const FIELD_EFFECTS = {
    spikes: { kind: 'hazard', name: 'Spikes', maxLayers: 3, images: layered('caltrop.png', 3) },
    toxicspikes: { kind: 'hazard', name: 'Toxic Spikes', maxLayers: 2, images: layered('poisoncaltrop.png', 2) },
    stealthrock: { kind: 'hazard', name: 'Stealth Rock', maxLayers: 1, images: () => ['rock1.png', 'rock2.png', 'rock3.png'] },
    stickyweb: { kind: 'hazard', name: 'Sticky Web', maxLayers: 1, images: () => ['web.png'] },
    reflect: { kind: 'screen', name: 'Reflect' },
    lightscreen: { kind: 'screen', name: 'Light Screen' },
};
const fieldIds = kind => Object.keys(FIELD_EFFECTS).filter(id => FIELD_EFFECTS[id].kind === kind);
export const HAZARD_IDS = fieldIds('hazard');
export const SCREEN_IDS = fieldIds('screen');

// ---- Volatile effects (confusion, Leech Seed, Taunt, Substitute...) ------------------
// One table drives all of it: which effects the server reports, the chip text on the HUD, the
// battle-log text, the floating label when it starts, and which have a visual. To support
// another effect, add a row here (and a visual in the page if it needs one).
//   chip     { label, title, tone: 'negative' | 'positive' } or null for no chip
//   float    floating label when it starts
//   visual   named visual the page knows how to draw
//   start / end / activate / cant   log text (name = who it happened to)
//   singleTurn  clears itself at the end of the turn
export const VOLATILE_EFFECTS = {
    leechseed: {
        chip: { label: 'SEEDED', title: 'Leech Seed drains HP every turn', tone: 'negative' },
        float: 'SEEDED!',
        visual: 'seeds',
        start: name => `${name} was seeded!`,
        end: name => `${name} was freed from Leech Seed!`,
    },
    confusion: {
        chip: { label: 'CONFUSED', title: 'May hurt itself instead of attacking', tone: 'negative' },
        float: 'CONFUSED!',
        start: name => `${name} became confused!`,
        end: name => `${name} snapped out of confusion!`,
        activate: name => `${name} is confused!`,
    },
    trapped: {
        chip: { label: 'BLOCKED', title: 'A trapping effect prevents this Pokémon from switching.', tone: 'negative' },
        float: 'BLOCKED!',
        start: name => `${name} became trapped!`,
        end: name => `${name} is no longer trapped.`,
        activate: name => `${name} was trapped!`,
    },
    taunt: {
        chip: { label: 'TAUNTED', title: "Can't use status moves", tone: 'negative' },
        float: 'TAUNTED!',
        start: name => `${name} fell for the taunt!`,
        end: name => `${name}'s taunt wore off!`,
        cant: (name, move) => `${name} can't use ${move || 'that move'} after the taunt!`,
    },
    substitute: {
        chip: null,
        visual: 'substitute',
        start: name => `${name} put in a substitute!`,
        end: name => `${name}'s substitute faded!`,
        activate: (name, flags) => (flags.includes('[damage]')
            ? `The substitute took damage for ${name}!`
            : flags.includes('[block]') ? `${name}'s substitute blocked the move!` : null),
    },
    attract: {
        chip: null,
        start: name => `${name} fell in love!`,
        end: name => `${name} got over its infatuation!`,
    },
    endure: {
        chip: { label: 'ENDURE', title: 'Endure is active this turn', tone: 'positive' },
        singleTurn: true,
    },
};
export const VOLATILE_IDS = Object.keys(VOLATILE_EFFECTS);

// ---- Move names ----------------------------------------------------------------------
// The engine reports every Hidden Power as plain "Hidden Power", but the type is what a player needs.
// move = { id, name, type? }; the type is only known for Hidden Power (it comes from the Pokémon's IVs).
export const moveDisplayName = move => {
    const hpType = hiddenPowerTypeOfMove(move?.id);
    if (hpType === undefined) return move?.name ?? '';
    const namedType = String(move?.name || '').match(/^Hidden Power\s+([A-Za-z]+)(?:\s+\d+)?$/i)?.[1];
    const type = move?.type || (hpType && hpType !== false ? hpType : '') || namedType;
    return type
        ? `Hidden Power ${type}`
        : String(move?.name || 'Hidden Power').replace(/\s+\d+$/, '');
};

// ---- Forme sprites -------------------------------------------------------------------
// Castform formes share one sprite; Deoxys has local form-specific animation sprites.
export const SPRITE_FORME_BASES = {
    castformsunny: 'castform', castformrainy: 'castform', castformsnowy: 'castform',
    deoxysattack: 'deoxys', deoxysdefense: 'deoxys', deoxysspeed: 'deoxys',
};
const SPRITE_FORME_FILES = {
    deoxysattack: 'deoxys-attack', deoxysdefense: 'deoxys-defense', deoxysspeed: 'deoxys-speed',
};
export function spriteFileId(speciesId) {
    return SPRITE_FORME_FILES[speciesId] || SPRITE_FORME_BASES[speciesId] || speciesId;
}
// Every sprite URL to try, best first: [shiny form, shiny base, form, base]. isBack picks the back sprites.
export function spriteSources(species, { shiny = false, isBack = false } = {}) {
    const speciesId = toId(species);
    const folder = isBack ? 'gen5ani-back' : 'gen5ani';
    const base = SPRITE_FORME_BASES[speciesId];
    const ids = [...new Set([spriteFileId(speciesId), ...(base ? [base] : [])])];
    // A shiny keeps its colours as long as possible: shiny forme, shiny base, then the plain ones.
    return [
        ...(shiny ? ids.map(id => `/sprites/gen5/${folder}-shiny/${id}.gif`) : []),
        ...ids.map(id => `/sprites/gen5/${folder}/${id}.gif`),
    ];
}

// ---- Hidden Power (Gen 3) ------------------------------------------------------------
// In Gen 3 a Pokémon's Hidden Power type and power are NOT stored on the move. They come from the
// IVs:  type  = HP_TYPE_ORDER[ floor(typeBits * 15 / 63) ]  with bit i = (iv % 2)
//       power = floor(powerBits * 40 / 63) + 30             with bit i = ((iv >> 1) % 2)
// taking the stats in the order HP, Atk, Def, Spe, SpA, SpD. So picking a type must also set IVs
// that produce it, and validating means checking that the IVs and the chosen type agree.
export const HP_TYPE_ORDER = [
    'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel',
    'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark',
];
export const HP_STAT_ORDER = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'];

// Gen 3 splits physical/special by TYPE, not by move.
export const PHYSICAL_TYPES_GEN3 = new Set([
    'Normal', 'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel',
]);

// Canonical max-power (70) IV spreads. Every other stat stays at 31.
export const HP_PRESET_IVS = Object.freeze({
    Bug: { atk: 30, def: 30, spd: 30 },
    Dark: {},
    Dragon: { atk: 30 },
    Electric: { spa: 30 },
    Fighting: { def: 30, spa: 30, spd: 30, spe: 30 },
    Fire: { atk: 30, spa: 30, spe: 30 },
    Flying: { hp: 30, atk: 30, def: 30, spa: 30, spd: 30 },
    Ghost: { def: 30, spd: 30 },
    Grass: { atk: 30, spa: 30 },
    Ground: { spa: 30, spd: 30 },
    Ice: { atk: 30, def: 30 },
    Poison: { def: 30, spa: 30, spd: 30 },
    Psychic: { atk: 30, spe: 30 },
    Rock: { def: 30, spd: 30, spe: 30 },
    Steel: { spd: 30 },
    Water: { atk: 30, def: 30, spa: 30 },
});

export function getHiddenPower(ivs = {}) {
    let typeBits = 0;
    let powerBits = 0;
    HP_STAT_ORDER.forEach((stat, i) => {
        const iv = Number.isInteger(ivs?.[stat]) ? ivs[stat] : MAX_IV;
        typeBits += (iv % 2) << i;
        powerBits += ((iv >> 1) % 2) << i;
    });
    return {
        type: HP_TYPE_ORDER[Math.floor((typeBits * 15) / 63)],
        power: Math.floor((powerBits * 40) / 63) + 30,
    };
}

export const hiddenPowerIvsFor = type => ({ ...perfectIvs(), ...(HP_PRESET_IVS[type] || {}) });

// 'Hidden Power Fire' -> 'Fire'   'Hidden Power' -> null (type comes from IVs)
// 'Hidden Power Normal' -> false  (not a real Hidden Power type)
// 'Earthquake' -> undefined       (not Hidden Power at all)
export function hiddenPowerTypeOfMove(moveName) {
    const id = toId(moveName);
    if (!id.startsWith('hiddenpower')) return undefined;
    const suffix = id.slice('hiddenpower'.length).replace(/\d+$/, '');
    if (!suffix) return null;
    return HP_TYPE_ORDER.find(type => toId(type) === suffix) || false;
}

export function describeHiddenPowerIvs(type) {
    const parts = Object.entries(hiddenPowerIvsFor(type))
        .filter(([, value]) => value !== MAX_IV)
        .map(([stat, value]) => `${stat.toUpperCase()} ${value}`);
    return parts.length ? parts.join(', ') : 'all 31';
}

// Makes a set's Hidden Power move and IVs agree (used for AI-generated sets).
//  - 'Hidden Power Ice'      -> keep the type, fix the IVs if they don't produce Ice
//  - generic 'Hidden Power'  -> use the type the set's own IVs already give, or, with
//                               randomizeGeneric, a type the species doesn't already have as STAB.
// Returns false if the set has an unusable Hidden Power move.
export function applyHiddenPowerToSet(set, {
    speciesTypes = [], randomizeGeneric = false, random = Math.random,
} = {}) {
    const index = set.moves.findIndex(move => hiddenPowerTypeOfMove(move) !== undefined);
    if (index === -1) return true;
    let type = hiddenPowerTypeOfMove(set.moves[index]);
    if (type === false) return false;
    if (type === null) {
        if (randomizeGeneric) {
            const choices = HP_TYPE_ORDER.filter(candidate => !speciesTypes.includes(candidate));
            type = choices[Math.floor(random() * choices.length)];
        } else {
            type = getHiddenPower(set.ivs).type;
        }
    }
    set.moves[index] = `Hidden Power ${type}`;
    if (getHiddenPower(set.ivs).type !== type) set.ivs = hiddenPowerIvsFor(type);
    return true;
}