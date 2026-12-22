// Single source of truth for everything the server and the browser must agree on.
//   server:  import ... from './public/battle-data.js'
//   browser: import ... from './battle-data.js'
// Add or change a rule here and both sides pick it up. No dependencies, so it is unit-tested.

const toId = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// ---- Generations ----------------------------------------------------------------------
// Each generation is its own Battle Tower: its own Pokédex, rules, team builder, saves and history.
export const GENERATIONS = [3, 4, 5];
export const DEFAULT_GENERATION = 3;
export const GENERATION_INFO = {
    3: { label: 'Gen 3', roman: 'III', region: 'Hoenn', year: '03' },
    4: { label: 'Gen 4', roman: 'IV', region: 'Sinnoh', year: '06' },
    5: { label: 'Gen 5', roman: 'V', region: 'Unova', year: '10' },
};
export const generationOrDefault = value => {
    const gen = Number(value);
    return GENERATIONS.includes(gen) ? gen : DEFAULT_GENERATION;
};

// ---- Facilities ---------------------------------------------------------------------
export const FACILITIES = ['tower', 'little-cup', 'randoms', 'draft', 'metronome'];
// Facilities whose teams the server deals out (the player never builds one).
export const GENERATED_TEAM_FACILITIES = ['randoms', 'draft', 'metronome'];
export const isGeneratedTeamFacility = facility => GENERATED_TEAM_FACILITIES.includes(facility);
export const FACILITY_INFO = {
    tower: { label: 'Singles', level: 100, dexLabel: 'DEX', startLabel: 'ENTER THE TOWER' },
    'little-cup': { label: 'Little Cup', level: 5, dexLabel: 'LITTLE CUP', startLabel: 'ENTER LITTLE CUP' },
    randoms: { label: 'Randoms', level: 100, dexLabel: 'RANDOMS', startLabel: 'ENTER RANDOMS TOWER' },
    // Classic Tower (id 'draft'): three random Pokémon each; after a win the player may swap one of theirs for one of
    // the beaten trainer's, and keeps the team for the rest of the run.
    draft: { label: 'Classic Tower', level: 100, teamSize: 3, dexLabel: 'CLASSIC', startLabel: 'ENTER CLASSIC TOWER' },
    metronome: { label: 'Metronome Tower', level: 100, dexLabel: 'METRONOME', startLabel: 'ENTER METRONOME TOWER' },
};
export const facilityOrDefault = value => (FACILITIES.includes(value) ? value : 'tower');
export const levelFor = facility => FACILITY_INFO[facilityOrDefault(facility)].level;
// How many Pokémon a generated team has (six unless the facility says otherwise).
export const teamSizeFor = facility => FACILITY_INFO[facilityOrDefault(facility)].teamSize || 6;
// Every level a facility uses (100 for most, 5 for Little Cup); anything else is rejected.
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
// Gens 3-4, as Showdown validates them: 255 EVs in one stat, 510 across all six.
export const MAX_STAT_EV = 255;
export const MAX_TOTAL_EV = 510;
// What the team builder counts to, as Showdown's team builder does: a stat gains 1 point per 4 EVs,
// so 508 is the most that can raise stats (127 points). The last 2 of the 510 never add a point,
// and teams arriving with 510 (imports, Smogon spreads) are still legal.
export const BUILDER_EV_TOTAL = 508;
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
// layout (optional): where each image sits, as Showdown's battle scene places them: x/y offsets in
// px from the Pokémon as Showdown uses them (y up, so negative is lower; x mirrored on the far side)
// and its size (Showdown's scale 0.2, made about 15% larger so the rocks show on bright backgrounds).
const layered = (asset, max) => layers => Array(Math.max(1, Math.min(max, layers || 1))).fill(asset);
export const FIELD_EFFECTS = {
    spikes: { kind: 'hazard', name: 'Spikes', maxLayers: 3, images: layered('caltrop.png', 3) },
    toxicspikes: { kind: 'hazard', name: 'Toxic Spikes', maxLayers: 2, images: layered('poisoncaltrop.png', 2) },
    stealthrock: {
        kind: 'hazard', name: 'Stealth Rock', maxLayers: 1,
        images: () => ['rock1.png', 'rock2.png', 'rock1.png', 'rock2.png'],
        layout: [
            { x: -40, y: -10, width: 15, height: 18 }, { x: -20, y: -40, width: 15, height: 16 },
            { x: 30, y: -20, width: 15, height: 18 }, { x: 10, y: -30, width: 15, height: 16 },
        ],
    },
    stickyweb: { kind: 'hazard', name: 'Sticky Web', maxLayers: 1, images: () => ['web.png'] },
    reflect: { kind: 'screen', name: 'Reflect' },
    lightscreen: { kind: 'screen', name: 'Light Screen' },
    safeguard: { kind: 'screen', name: 'Safeguard' },
    mist: { kind: 'screen', name: 'Mist' },
    // Gen 4 side conditions, shown with the screens.
    tailwind: { kind: 'screen', name: 'Tailwind' },
    luckychant: { kind: 'screen', name: 'Lucky Chant' },
};
const fieldIds = kind => Object.keys(FIELD_EFFECTS).filter(id => FIELD_EFFECTS[id].kind === kind);
export const HAZARD_IDS = fieldIds('hazard');
export const SCREEN_IDS = fieldIds('screen');

// ---- Volatile effects (confusion, Leech Seed, Taunt, Substitute...) ------------------
// One table drives all of it: which effects the server reports, the statbar label on the HUD,
// the battle-log text, the floating label when it starts, and which have a visual. To support
// another effect, add a row here (and a visual in the page if it needs one).
// Keys are the simulator's volatile ids. A Pokémon's `volatiles` maps id -> value: `false` when
// absent, otherwise `true` or a detail (Perish count, Stockpile layers, the trapping move...).
//   chip     [label, tone] exactly as Pokémon Showdown's statbar shows it (PokemonSprite.statusTable;
//            tone 'good' | 'bad' | 'neutral'); label may be a function of the value. null: no label.
//   title    tooltip for the label
//   kind     'volatile' (default): lasts until it ends or the Pokémon switches out
//            'turn':  Showdown "turnstatus", cleared at the next |turn|
//            'move':  Showdown "movestatus", cleared when this Pokémon next moves
//   float    floating label when it starts
//   visual   named visual the page knows how to draw
//   start / end / activate / cant   log text: (name, parts, of) where of = the [of] Pokémon's name
export const VOLATILE_EFFECTS = {
    leechseed: {
        chip: ['Leech Seed', 'bad'], title: 'Loses 1/8 of its max HP every turn to the opponent.',
        float: 'SEEDED!',
        visual: 'seeds',
        start: name => `${name} was seeded!`,
        end: name => `${name} was freed from Leech Seed!`,
    },
    confusion: {
        chip: ['Confused', 'bad'], title: 'May hurt itself in its confusion instead of attacking.',
        float: 'CONFUSED!',
        start: (name, parts) => (parts.includes('[fatigue]')
            ? `${name} became confused due to fatigue!`
            : `${name} became confused!`),
        end: name => `${name} snapped out of its confusion!`,
        activate: name => `${name} is confused!`,
    },
    trapped: {
        // Mean Look, Block and Spider Web. Showdown's own statbar shows no label for this; the tower
        // shows "Blocked", like "Leech Seed" or "Smacked Down", so the player can see why it can't switch.
        chip: ['Blocked', 'bad'], title: "Can't switch out while the Pokémon that blocked it stays in.",
        float: 'TRAPPED!',
        start: name => `${name} can no longer escape!`,
        end: name => `${name} is no longer trapped.`,
        activate: name => `${name} can no longer escape!`,
    },
    partiallytrapped: {
        // Showdown labels Wrap, Bind, Fire Spin... by the move that did it.
        chip: [value => (typeof value === 'string' ? value : 'Bound'), 'bad'],
        title: 'Takes damage every turn and cannot switch out.',
        activate: (name, parts, of) => {
            const move = effectId(parts[3]);
            if (move === 'firespin') return `${name} became trapped in the fiery vortex!`;
            if (move === 'whirlpool') return `${name} became trapped in the vortex!`;
            if (move === 'sandtomb') return `${name} became trapped by the quicksand!`;
            if (move === 'clamp') return `${of || 'The opponent'} clamped down on ${name}!`;
            if (move === 'magmastorm') return `${name} became trapped by swirling magma!`;
            return `${name} was squeezed by ${of || 'its opponent'}!`;
        },
        end: (name, parts) => `${name} was freed from ${effectName(parts[3])}!`,
    },
    taunt: {
        chip: ['Taunt', 'bad'], title: "Can't use status moves.",
        float: 'TAUNTED!',
        start: name => `${name} fell for the taunt!`,
        end: name => `${name} shook off the taunt!`,
        cant: (name, move) => `${name} can't use ${move || 'that move'} after the taunt!`,
    },
    encore: {
        chip: ['Encore', 'bad'], title: 'Must keep using the move it used last.',
        float: 'ENCORE!',
        start: name => `${name} must do an encore!`,
        end: name => `${name}'s encore ended!`,
    },
    torment: {
        chip: ['Torment', 'bad'], title: "Can't use the same move twice in a row.",
        float: 'TORMENTED!',
        start: name => `${name} was subjected to torment!`,
        end: name => `${name} is no longer tormented!`,
    },
    disable: {
        chip: ['Disable', 'bad'], title: 'One of its moves is disabled.',
        float: 'DISABLED!',
        start: (name, parts) => `${name}'s ${parts[4] || 'move'} was disabled!`,
        end: name => `${name}'s move is no longer disabled!`,
        cant: (name, move) => `${name}'s ${move || 'move'} is disabled!`,
    },
    perishsong: {
        chip: [value => (value >= 3 ? 'Perish in 3' : value === 2 ? 'Perish in 2' : value === 1 ? 'Perish next turn' : 'Perish now'), 'bad'],
        title: 'Faints when the Perish count reaches 0, unless it switches out.',
        start: (name, parts) => `${name}'s perish count fell to ${effectId(parts[3]).replace('perish', '')}.`,
    },
    yawn: {
        chip: ['Drowsy', 'bad'], title: 'Falls asleep at the end of the next turn.',
        float: 'DROWSY!',
        start: (name, parts, of) => (of ? `${of} made ${name} drowsy!` : `${name} grew drowsy!`),
    },
    curse: {
        chip: ['Curse', 'bad'], title: 'Loses 1/4 of its max HP every turn.',
        start: (name, parts, of) => `${of || 'The user'} cut its own HP and put a curse on ${name}!`,
    },
    nightmare: {
        chip: ['Nightmare', 'bad'], title: 'Loses 1/4 of its max HP every turn while asleep.',
        start: name => `${name} began having a nightmare!`,
    },
    attract: {
        chip: ['Infatuation', 'bad'], title: 'Infatuated: 50% chance to be unable to attack.',
        float: 'INFATUATED!',
        start: name => `${name} fell in love!`,
        end: name => `${name} got over its infatuation!`,
        activate: (name, parts, of) => `${name} is in love with ${of || 'the foe'}!`,
        cant: name => `${name} is immobilized by love!`,
    },
    foresight: {
        chip: ['Foresight', 'bad'], title: 'Identified: evasion is ignored and Ghost immunities are removed.',
        start: name => `${name} was identified!`,
    },
    ingrain: {
        chip: ['Ingrain', 'good'], title: 'Restores 1/16 of its max HP every turn, but cannot switch out.',
        start: name => `${name} planted its roots!`,
    },
    focusenergy: {
        chip: ['Critical Hit Boost', 'good'], title: 'Critical-hit ratio raised by Focus Energy.',
        start: name => `${name} is getting pumped!`,
    },
    lockon: {
        // Not in Showdown's statusTable; this is how its statbar labels any other effect.
        chip: ['Lock-On', 'neutral'], title: 'Its next move will hit.',
        activate: (name, parts, of) => `${name} took aim at ${of || 'the target'}!`,
    },
    imprison: {
        chip: ['Imprisoning foe', 'good'], title: "The foe can't use moves this Pokémon knows.",
        start: name => `${name} sealed any moves its target shares with it!`,
        cant: (name, move) => `${name} can't use its sealed ${move || 'move'}!`,
    },
    flashfire: {
        chip: ['Flash Fire', 'good'], title: 'Its Fire-type moves are powered up.',
        start: name => `The power of ${name}'s Fire-type moves rose!`,
    },
    stockpile: {
        chip: [value => (value >= 2 ? `Stockpile×${value}` : 'Stockpile'), 'good'],
        title: 'Energy stored for Spit Up or Swallow.',
        start: (name, parts) => `${name} stockpiled ${effectId(parts[3]).replace('stockpile', '') || 1}!`,
        end: name => `${name}'s stockpiled effect wore off!`,
    },
    charge: {
        chip: ['Charge', 'good'], title: 'Its next Electric-type move has doubled power.',
        start: name => `${name} began charging power!`,
    },
    mudsport: {
        chip: ['Mud Sport', 'good'], title: 'Electric-type moves are weakened.',
        start: () => "Electricity's power was weakened!",
    },
    watersport: {
        chip: ['Water Sport', 'good'], title: 'Fire-type moves are weakened.',
        start: () => "Fire's power was weakened!",
    },
    uproar: {
        chip: ['Uproar', 'neutral'], title: 'No Pokémon can fall asleep during the uproar.',
        start: (name, parts) => (parts.includes('[upkeep]') ? `${name} is making an uproar!` : `${name} caused an uproar!`),
        end: name => `${name} calmed down.`,
    },
    bide: {
        chip: ['Bide', 'good'], title: 'Storing energy to strike back with double the damage taken.',
        start: name => `${name} is storing energy!`,
        activate: name => `${name} is storing energy!`,
        end: name => `${name} unleashed its energy!`,
    },
    mustrecharge: {
        chip: ['Must recharge', 'bad'], title: 'Must recharge this turn.',
    },
    transform: {
        chip: ['Transformed', 'neutral'], title: 'Transformed into the target.',
    },
    mimic: {
        chip: ['Mimic', 'good'], title: 'Copied a move with Mimic.',
        start: (name, parts) => `${name} learned ${parts[4] || 'a move'}!`,
    },
    // ---- Gen 4 effects.
    // Gen 5: Telekinesis lifts the target for 3 turns; Smack Down grounds it until it switches out.
    telekinesis: {
        chip: ['Telekinesis', 'bad'], title: 'Floating: immune to Ground-type moves, but every other move hits it.',
        start: name => `${name} was hurled into the air!`,
        end: name => `${name} was freed from the telekinesis!`,
    },
    smackdown: {
        chip: ['Smacked Down', 'bad'], title: 'Grounded: Ground-type moves hit it even if it is Flying-type or levitating.',
        start: name => `${name} fell straight down!`,
    },
    magnetrise: {
        chip: ['Magnet Rise', 'good'], title: 'Levitating: immune to Ground-type moves.',
        start: name => `${name} levitated with electromagnetism!`,
        end: name => `${name}'s electromagnetism wore off!`,
    },
    aquaring: {
        chip: ['Aqua Ring', 'good'], title: 'Restores 1/16 of its max HP every turn.',
        start: name => `${name} surrounded itself with a veil of water!`,
    },
    embargo: {
        chip: ['Embargo', 'bad'], title: "Can't use its held item.",
        float: 'EMBARGO!',
        start: name => `${name} can't use items anymore!`,
        end: name => `${name} can use items again!`,
    },
    healblock: {
        chip: ['Heal Block', 'bad'], title: "Can't restore its HP.",
        float: 'HEAL BLOCK!',
        start: name => `${name} was prevented from healing!`,
        end: name => `${name}'s Heal Block wore off!`,
        cant: (name, move) => `${name} can't use ${move || 'that move'} because of Heal Block!`,
    },
    gastroacid: {
        chip: ['Ability suppressed', 'bad'], title: 'Its Ability does nothing.',
        start: name => `${name}'s Ability was suppressed!`,
    },
    powertrick: {
        chip: ['Power Trick', 'neutral'], title: 'Its Attack and Defense are swapped.',
        start: name => `${name} switched its Attack and Defense!`,
        end: name => `${name} switched its Attack and Defense back!`,
    },
    slowstart: {
        // The server sends the turns left (this one included); the log's start line alone gives true.
        chip: [value => (Number.isFinite(value) ? `Slow Start · ${value} turn${value === 1 ? '' : 's'}` : 'Slow Start'), 'bad'],
        title: 'Attack and Speed are halved for five turns.',
        start: name => `${name} can't get it going!`,
        end: name => `${name} finally got its act together!`,
    },
    miracleeye: {
        chip: ['Miracle Eye', 'bad'], title: 'Identified: evasion is ignored and Dark immunities are removed.',
        start: name => `${name} was identified!`,
    },
    substitute: {
        chip: null,
        visual: 'substitute',
        start: name => `${name} put in a substitute!`,
        end: name => `${name}'s substitute faded!`,
        activate: (name, parts) => (parts.includes('[damage]')
            ? `The substitute took damage for ${name}!`
            : parts.includes('[block]') ? `${name}'s substitute blocked the move!` : null),
    },
    // ---- Turn statuses: only for the rest of the turn.
    protect: {
        chip: ['Protect', 'good'], title: 'Protected from moves this turn.', kind: 'turn',
        start: name => `${name} protected itself!`,
        activate: name => `${name} protected itself!`,
    },
    endure: {
        chip: ['Endure', 'good'], title: 'Survives any hit with at least 1 HP this turn.', kind: 'turn',
        start: name => `${name} braced itself!`,
        activate: name => `${name} endured the hit!`,
    },
    magiccoat: {
        chip: ['Magic Coat', 'good'], title: 'Reflects status moves back this turn.', kind: 'turn',
        start: name => `${name} shrouded itself with Magic Coat!`,
    },
    snatch: {
        chip: ['Snatch', 'good'], title: 'Steals the next beneficial move used this turn.', kind: 'turn',
        start: name => `${name} waits for a target to make a move!`,
    },
    focuspunch: {
        chip: ['Focusing', 'neutral'], title: 'Focusing for Focus Punch; being hit breaks its focus.', kind: 'turn',
        start: name => `${name} is tightening its focus!`,
        cant: name => `${name} lost its focus and couldn't move!`,
    },
    helpinghand: {
        chip: ['Helping Hand', 'good'], title: "Its ally's move is powered up this turn.", kind: 'turn',
    },
    followme: {
        chip: ['Follow Me', 'good'], title: 'Draws attacks to itself this turn.', kind: 'turn',
    },
    roost: {
        chip: ['Landed', 'neutral'], title: 'Roosting: loses its Flying type until the end of the turn.', kind: 'turn',
    },
    // ---- Move statuses: until this Pokémon moves again.
    destinybond: {
        chip: ['Destiny Bond', 'good'], title: 'If knocked out before it moves again, the attacker faints too.', kind: 'move',
        start: name => `${name} is hoping to take its attacker down with it!`,
        activate: name => `${name} took its attacker down with it!`,
    },
    grudge: {
        chip: ['Grudge', 'good'], title: 'If knocked out before it moves again, the move that did it loses all PP.', kind: 'move',
        start: name => `${name} wants its target to bear a grudge!`,
        activate: (name, parts) => `${name}'s ${parts[4] || 'move'} lost all of its PP due to the grudge!`,
    },
    rage: {
        chip: ['Rage', 'neutral'], title: 'Attack rises each time it is hit, until it moves again.', kind: 'move',
    },
};
export const VOLATILE_IDS = Object.keys(VOLATILE_EFFECTS);

// A volatile is active unless it is missing/false (a Perish count of 0 is still active).
export const isVolatileActive = value => value !== undefined && value !== null && value !== false;

// The statbar label for an active volatile: { label, tone } or null when Showdown shows none.
export function volatileChip(id, value) {
    const chip = VOLATILE_EFFECTS[id]?.chip;
    if (!chip || !isVolatileActive(value)) return null;
    const [label, tone] = chip;
    return { label: typeof label === 'function' ? label(value) : label, tone, title: VOLATILE_EFFECTS[id].title || '' };
}

// What Baton Pass hands to the incoming Pokémon: everything except the gen3 simulator's noCopy
// effects, Transform/Mimic, and the turn/move statuses. From Gen 5, Mean Look / Block trapping is not
// passed either (Showdown's gen5 'trapped' is noCopy; in Gens 3-4 it is passed).
const NOT_BATON_PASSED = new Set([
    'encore', 'torment', 'disable', 'yawn', 'nightmare', 'attract', 'foresight', 'imprison',
    'flashfire', 'stockpile', 'transform', 'mimic', 'mustrecharge', 'slowstart', 'miracleeye',
]);
export function batonPassVolatiles(volatiles = {}, gen = 3) {
    return Object.fromEntries(Object.entries(volatiles).filter(([id, value]) =>
        isVolatileActive(value) && !NOT_BATON_PASSED.has(id) && !VOLATILE_EFFECTS[id]?.kind &&
        !(gen >= 5 && id === 'trapped')));
}

const PARTIAL_TRAP_MOVES = new Set(['bind', 'clamp', 'firespin', 'magmastorm', 'sandtomb', 'whirlpool', 'wrap']);

// Which volatile a log line turns on or off, the way Showdown's client reads it:
// { id, value } (value false = removed) or null. The Pokémon is always parts[2].
export function volatileChange(command, parts) {
    const id = effectId(parts[3]);
    switch (command) {
        case '-mustrecharge':
            return { id: 'mustrecharge', value: true };
        case '-transform':
            return { id: 'transform', value: true };
        case 'cant':
            return parts[3] === 'recharge' ? { id: 'mustrecharge', value: false } : null;
        case '-start': {
            const counted = id.match(/^(perish|stockpile)(\d)$/);
            if (counted) return { id: counted[1] === 'perish' ? 'perishsong' : 'stockpile', value: Number(counted[2]) };
            if (id === 'disable' || id === 'mimic') return { id, value: parts[4] || true };
            const effect = VOLATILE_EFFECTS[id];
            return effect && !effect.kind ? { id, value: true } : null;
        }
        case '-end': {
            if (parts.includes('[partiallytrapped]') || PARTIAL_TRAP_MOVES.has(id)) return { id: 'partiallytrapped', value: false };
            const counted = id.match(/^(perish|stockpile)\d?$/);
            if (counted) return { id: counted[1] === 'perish' ? 'perishsong' : 'stockpile', value: false };
            if (id === 'perishsong') return { id, value: false };
            return VOLATILE_EFFECTS[id] ? { id, value: false } : null;
        }
        case '-activate':
            if (PARTIAL_TRAP_MOVES.has(id)) return { id: 'partiallytrapped', value: effectName(parts[3]) };
            if (id === 'trapped') return { id, value: true };
            if (id === 'lockon' || id === 'mindreader') return { id: 'lockon', value: true };
            return null;
        case '-singleturn':
            return VOLATILE_EFFECTS[id]?.kind === 'turn' ? { id, value: true } : null;
        case '-singlemove':
            return VOLATILE_EFFECTS[id]?.kind === 'move' ? { id, value: true } : null;
        default:
            return null;
    }
}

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
// Castform formes share one sprite; other formes have their own local animation sprites, named the
// way Pokémon Showdown names them ('rotom-heat.gif'), and fall back to the base sprite.
const FORMES_WITH_SPRITES = {
    deoxys: ['attack', 'defense', 'speed'],
    rotom: ['heat', 'wash', 'frost', 'fan', 'mow'],
    wormadam: ['sandy', 'trash'],
    giratina: ['origin'],
    shaymin: ['sky'],
    cherrim: ['sunshine'],
    arceus: [
        'bug', 'dark', 'dragon', 'electric', 'fighting', 'fire', 'flying', 'ghost', 'grass',
        'ground', 'ice', 'poison', 'psychic', 'rock', 'steel', 'water',
    ],
    // Gen 5
    basculin: ['bluestriped'],
    darmanitan: ['zen'],
    tornadus: ['therian'],
    thundurus: ['therian'],
    landorus: ['therian'],
    kyurem: ['black', 'white'],
    keldeo: ['resolute'],
    meloetta: ['pirouette'],
    genesect: ['douse', 'shock', 'burn', 'chill'],
};
export const SPRITE_FORME_BASES = {
    castformsunny: 'castform', castformrainy: 'castform', castformsnowy: 'castform',
    ...Object.fromEntries(Object.entries(FORMES_WITH_SPRITES)
        .flatMap(([base, formes]) => formes.map(forme => [`${base}${forme}`, base]))),
};
const SPRITE_FORME_FILES = Object.fromEntries(Object.entries(FORMES_WITH_SPRITES)
    .flatMap(([base, formes]) => formes.map(forme => [`${base}${forme}`, `${base}-${forme}`])));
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
// From Gen 4 each move has its own category, and Hidden Power is always Special.
export const hiddenPowerCategory = (type, gen = 3) => {
    if (gen >= 4) return 'Special';
    return PHYSICAL_TYPES_GEN3.has(type) ? 'Physical' : 'Special';
};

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