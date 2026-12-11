const EFFECT_ROOT = '/vendor/showdown/fx/';
const MOTION_REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
const spriteHomeRects = new WeakMap();

function animateElement(element, from, to, duration, delay = 0, easing = 'ease-out', keyframes = null) {
  if (!element?.animate) return null;
  const speed = MOTION_REDUCED.matches ? 0.01 : 1;
  return element.animate(keyframes || [from, to], {
    duration: Math.max(1, duration * speed),
    delay: Math.max(0, delay * speed),
    easing,
    fill: 'forwards',
  });
}

// jQuery treats a bare number as pixels; CSS animations reject it ("Invalid keyframe value").
const UNITLESS_CSS = new Set(['opacity', 'zIndex', 'zoom', 'lineHeight', 'fontWeight', 'flexGrow', 'flexShrink', 'order', 'scale']);
function cssValue(property, value) {
  if (typeof value !== 'number') return value;
  return UNITLESS_CSS.has(property) ? String(value) : `${value}px`;
}

// Showdown effects name their motion ('linear', 'accel', 'decel', 'swing', 'ballistic'...).
// Plain 'linear' used to be eased out, so projectiles arrived early and desynced from the sprites.
function effectEasing(transition) {
  switch (transition) {
    case 'linear': return 'linear';
    case 'accel': return 'ease-in';
    case 'decel': return 'cubic-bezier(.1,.8,.2,1)';
    case 'swing': return 'ease-in-out';
    default: return 'ease-out';
  }
}

// Lobbed moves (Sludge Bomb, Toxic, Mud Bomb...) ask for 'ballistic' motion: a parabolic arc, not a
// straight line. lift = arc height as a fraction of the trip length (negative = dips below the
// path), max = the tallest the arc may get, in scene units.
const ARCS = {
  ballistic: { lift: 0.35, max: 55 },
  ballisticUp: { lift: 0.35, max: 55 },
  ballistic2: { lift: 0.5, max: 75 },
  ballistic2Back: { lift: 0.5, max: 75 },
  ballisticUnder: { lift: -0.25, max: 30 },
  ballistic2Under: { lift: -0.3, max: 35 },
};
const ARC_STEPS = 14;
const arcShape = t => 4 * t * (1 - t); // 0 -> 1 -> 0

function arcHeight(transition, distance, unit = 1) {
  const spec = ARCS[transition];
  if (!spec) return 0;
  return Math.sign(spec.lift) * Math.min(spec.max * unit, Math.abs(spec.lift) * distance);
}

function localizeShowdownAssetUrls(value) {
  return String(value)
    .replace(/https?:\/\/[^/]+\/fx\//g, EFFECT_ROOT)
    .replace(/https?:\/\/[^/]+\/sprites\/gen6bgs\//g, '/backgrounds/');
}

// Problems used to fail silently (an unknown effect draws nothing, a missing move animation plays
// Tackle, a missing image vanishes). Say so once, in the console, with the move that caused it.
const warned = new Set();
function warnOnce(key, message) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[showdown-animations] ${message}`);
}

const probedImages = new Set();
function checkBackgroundImages(background, moveId) {
  if (typeof Image !== 'function') return;
  for (const match of String(background).matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
    const url = match[1];
    if (probedImages.has(url)) continue;
    probedImages.add(url);
    const probe = new Image();
    probe.onerror = () => warnOnce(`bg:${url}`, `Background image not found: ${url} (used by ${moveId || 'a move'}).`);
    probe.src = url;
  }
}

function resolveEffectUrl(url) {
  const local = localizeShowdownAssetUrls(url);
  return local.startsWith('/') || /^https?:/i.test(local) ? local : `${EFFECT_ROOT}${local}`;
}

// ---- Showdown scene coordinates -> this arena ------------------------------------------
// Showdown's singles scene puts both Pokémon at x = 0, y = 0: yours at z = 0 (near) and the foe at
// z = 200 (far). Its pos() turns a point into pixels as
//   X = 210 + 220 * z/200 + x * s,   Y = 245 - 110 * z/200 - y * s
// with s = 2 - z/200 for gen 5 sprites and 1.5 - 0.5 * z/200 for effect images. This arena lays the
// two sprites out differently (and at other sizes), so the projection is anchored on the real
// sprites: the z track runs from your sprite's centre (z = 0) to the foe's (z = 200), and Showdown
// pixels are converted with each sprite's own rendered scale, k (arena px per Showdown px), blended
// along z. An effect aimed at a Pokémon therefore lands on it, at the same size relative to it as
// in Showdown.
const NOMINAL_SPRITE_PX = 96; // gen5 sprite box, used when the image's real size is not known yet
const spriteScaleAt = z => Math.max(0.1, 2 - z / 200);
const effectScaleAt = z => Math.max(0.1, 1.5 - 0.5 * (z / 200));

// The sprite's place in the arena, ignoring any transform an animation has left on it.
function layoutHome(element, arena) {
  if (!element || element.hidden || !element.offsetWidth || !element.offsetHeight) return null;
  let left = 0;
  let top = 0;
  for (let node = element; node && node !== arena; node = node.offsetParent) {
    left += node.offsetLeft;
    top += node.offsetTop;
    if (!node.offsetParent) return null; // not inside the arena
  }
  const boxW = element.offsetWidth;
  const boxH = element.offsetHeight;
  // object-fit: contain -- the picture is centred in its box at this many px per image px.
  const naturalW = element.naturalWidth || NOMINAL_SPRITE_PX;
  const naturalH = element.naturalHeight || NOMINAL_SPRITE_PX;
  const pxPerImagePx = Math.min(boxW / naturalW, boxH / naturalH);
  return { centerX: left + boxW / 2, centerY: top + boxH / 2, pxPerImagePx };
}

function createProjection(arena) {
  const width = arena.clientWidth || 420;
  const height = arena.clientHeight || 360;
  const home = (side, z) => {
    const element = document.querySelector(`#${side}-sprite`);
    const measured = layoutHome(element, arena);
    if (measured) spriteHomeRects.set(element, { ...measured, width, height });
    const known = measured || spriteHomeRects.get(element);
    const fallback = side === 'player'
      ? { centerX: width * 0.22, centerY: height * 0.72, pxPerImagePx: 1.8 }
      : { centerX: width * 0.78, centerY: height * 0.38, pxPerImagePx: 1.2 };
    const point = known && known.width === width && known.height === height ? known : fallback;
    // Showdown draws a gen5 sprite at spriteScaleAt(z) Showdown px per image px.
    return { x: point.centerX, y: point.centerY, k: point.pxPerImagePx / spriteScaleAt(z) };
  };
  const near = home('player', 0);
  const far = home('opponent', 200);
  const lerp = (a, b, t) => a + (b - a) * t;
  return {
    width,
    height,
    // A Showdown point -> arena centre and size factor. `scale` is the Showdown scale of the object.
    at(point, scale) {
      // Showdown's z track (SHOWDOWN_NEAR -> SHOWDOWN_FAR) is a straight line, so it maps onto the
      // line between the two real sprite centres (extended linearly past either end).
      const t = (Number(point.z) || 0) / 200;
      const k = Math.max(0.05, lerp(near.k, far.k, t));
      return {
        x: lerp(near.x, far.x, t) + (Number(point.x) || 0) * scale * k,
        y: lerp(near.y, far.y, t) - (Number(point.y) || 0) * scale * k,
        unit: scale * k, // arena px per unscaled Showdown px for this object
      };
    },
  };
}

function getPosition(loc, data, projection) {
  const point = { x: 0, y: 0, z: 0, scale: 1, opacity: 1, ...loc };
  point.xscale ??= point.scale;
  point.yscale ??= point.scale;
  const scale = data.gen === 5 ? spriteScaleAt(point.z) : effectScaleAt(point.z);
  const { x, y, unit } = projection.at(point, scale);
  const width = (data.w || 80) * unit * point.xscale;
  const height = (data.h || 80) * unit * point.yscale;
  const topOffset = ((data.h || 80) - (data.y || 0) * 2) * unit * point.yscale;
  return {
    left: x - width / 2,
    top: y - topOffset / 2,
    width,
    height,
    opacity: point.opacity,
    zIndex: Math.round(8 + point.z / 10),
  };
}

function localizeBackground(background) {
  return localizeShowdownAssetUrls(background);
}

function makeSprite(side, scene, reset = true) {
  const element = document.querySelector(`#${side}-sprite`);
  const isFar = side === 'opponent';
  if (reset) {
    for (const animation of element.getAnimations()) animation.cancel();
    element.style.transform = '';
    element.style.opacity = '';
    element.dataset.animationEpoch = String((Number(element.dataset.animationEpoch) || 0) + 1);
  }
  const animationEpoch = Number(element.dataset.animationEpoch) || 0;
  const created = []; // the Web Animations this move put on the sprite
  const projection = scene.projection;
  // Showdown singles: both Pokémon at x = 0, y = 0; yours near (z = 0), the foe far (z = 200).
  const home = { x: 0, y: 0, z: isFar ? 200 : 0, scale: 1, opacity: 1 };
  const restPoint = projection.at(home, spriteScaleAt(home.z));
  // A transform that puts the sprite at a Showdown point, relative to where the page laid it out.
  const frame = point => {
    const at = projection.at(point, spriteScaleAt(point.z));
    const ratio = at.unit / restPoint.unit;
    const xscale = (point.xscale ?? point.scale) * ratio;
    const yscale = (point.yscale ?? point.scale) * ratio;
    return {
      transform: `translate(${at.x - restPoint.x}px, ${at.y - restPoint.y}px) scale(${xscale}, ${yscale})`,
      opacity: point.opacity,
    };
  };
  return {
    element,
    scene,
    // The sprite as an effect image (Double Team, Agility... draw copies of it): its real size.
    sp: {
      url: element.currentSrc || element.src,
      w: element.naturalWidth || NOMINAL_SPRITE_PX,
      h: element.naturalHeight || NOMINAL_SPRITE_PX,
      y: 0,
      gen: 5,
    },
    ...home,
    isFrontSprite: isFar, // Showdown: the far Pokémon is drawn from the front
    isMissedPokemon: false,
    isSubActive: false,
    delayMs: 0,
    queueMs: 0,
    behind(offset) { return this.z + (this.isFrontSprite ? 1 : -1) * offset; },
    behindx(offset) { return this.x + (this.isFrontSprite ? 1 : -1) * offset; },
    behindy(offset) { return this.y + (this.isFrontSprite ? -1 : 1) * offset; },
    leftof(offset) { return this.x + (this.isFrontSprite ? 1 : -1) * offset; },
    delay(milliseconds) { this.delayMs += milliseconds; return this; },
    anim(end = {}, transition = 'linear') {
      // x/y/z/scale/opacity on a sprite are its RESTING values, as in Showdown. Whatever an anim() call
      // leaves out means "back to rest", which is how moves return home with anim({ time: 300 }) and
      // how shakes written as defender.x - 5 / defender.x + 5 stay centred. this.pose tracks where the
      // last queued animation ends so the next one starts from there.
      const rest = { x: this.x, y: this.y, z: this.z, scale: this.scale, opacity: this.opacity };
      const from = this.pose ?? rest;
      const to = { ...rest, ...Object.fromEntries(Object.entries(end).filter(([, value]) => value !== undefined)) };
      const duration = Number.isFinite(to.time) ? to.time : 500;
      const startAt = this.queueMs + this.delayMs;
      const lift = arcHeight(transition, Math.hypot(to.x - from.x, to.y - from.y));
      const arc = lift ? Array.from({ length: ARC_STEPS + 1 }, (_, step) => {
        const t = step / ARC_STEPS;
        const mix = (a, b) => a + (b - a) * t;
        return frame({
          x: mix(from.x, to.x), y: mix(from.y, to.y) + lift * arcShape(t), z: mix(from.z, to.z),
          scale: mix(from.scale, to.scale), opacity: mix(from.opacity, to.opacity),
        });
      }) : null;
      const animation = animateElement(element, frame(from), frame(to), duration, startAt, effectEasing(transition), arc);
      if (animation) created.push(animation);
      // delay() holds back everything queued after it, not just this one animation (jQuery queue
      // semantics). Dropping it made follow-up animations start early and override this one.
      this.queueMs = startAt + duration;
      this.delayMs = 0;
      scene.endMs = Math.max(scene.endMs, this.queueMs);
      this.pose = { x: to.x, y: to.y, z: to.z, scale: to.scale, xscale: to.xscale, yscale: to.yscale, opacity: to.opacity };
      return this;
    },
    // The way back is queued on the same animation timeline as the move, not on timers: timers in a
    // background tab can be held back for up to a minute, which left an attacker standing on its
    // target. Being the newest animation, its end state (home) wins over everything queued before it.
    returnHome() {
      if (!created.length) return;
      const back = animateElement(element, frame(this.pose ?? home), { transform: 'translate(0px, 0px) scale(1, 1)', opacity: 1 },
        180, this.queueMs + this.delayMs);
      if (!back) return;
      created.push(back);
      back.finished.then(() => {
        if ((Number(element.dataset.animationEpoch) || 0) !== animationEpoch) return;
        for (const animation of created) animation.cancel(); // only this move's; the page's CSS animations stay
        created.length = 0;
      }, () => {});
    },
  };
}

// Showdown aims a move that misses at an invisible stand-in 100 px to the side of the target
// (side.missedPokemon), so the attack flies past and the real target does not react.
function makeMissedSprite(side, scene) {
  const isFar = side === 'opponent';
  return {
    element: null,
    scene,
    sp: { url: '', w: NOMINAL_SPRITE_PX, h: NOMINAL_SPRITE_PX, y: 0, gen: 5 },
    x: (isFar ? 1 : -1) * -100, // side.leftof(-100)
    y: 0,
    z: isFar ? 200 : 0,
    scale: 1,
    opacity: 0,
    isFrontSprite: isFar,
    isMissedPokemon: true,
    isSubActive: false,
    delayMs: 0,
    queueMs: 0,
    behind(offset) { return this.z + (this.isFrontSprite ? 1 : -1) * offset; },
    behindx(offset) { return this.x + (this.isFrontSprite ? 1 : -1) * offset; },
    behindy(offset) { return this.y + (this.isFrontSprite ? -1 : 1) * offset; },
    leftof(offset) { return this.x + (this.isFrontSprite ? 1 : -1) * offset; },
    delay(milliseconds) { this.delayMs += milliseconds; return this; },
    anim(end = {}) {
      this.queueMs += this.delayMs + (Number.isFinite(end.time) ? end.time : 500);
      this.delayMs = 0;
      return this;
    },
    returnHome() {},
  };
}

function createScene() {
  const arena = document.querySelector('#arena');
  const layer = document.querySelector('#move-effect-layer');
  const scene = {
    arena,
    layer,
    projection: createProjection(arena),
    timeOffset: 0,
    endMs: 0, // when the last sprite/effect/background of this move finishes
    animating: true,
    acceleration: 1,
    battle: { mySide: 0 },
    wait(milliseconds) { this.timeOffset += milliseconds; },
    showEffect(effect, start = {}, end = {}, transition = 'linear', after = '', additionalCss = null) {
      const data = typeof effect === 'string' ? window.BattleEffects?.[effect] : effect;
      if (!data) {
        warnOnce(`effect:${effect}`, `Unknown effect "${effect}" used by ${this.moveId || 'a move'}; nothing is drawn for it.`);
        return null;
      }
      const element = data.url ? document.createElement('img') : document.createElement('span');
      element.className = `showdown-effect${data.rawHTML ? ` showdown-effect-${data.rawHTML.match(/sidecondition-([\w-]+)/)?.[1] || 'status'}` : ''}`;
      if (data.url) {
        const url = resolveEffectUrl(data.url);
        const moveId = this.moveId;
        element.src = url;
        element.alt = '';
        element.style.display = 'block';
        element.addEventListener('error', () => {
          warnOnce(`image:${url}`, `Effect image not found: ${url} (used by ${moveId || 'a move'}).`);
          element.remove(); // no broken-image icons
        }, { once: true });
      }
      element.setAttribute('aria-hidden', 'true');
      element.style.position = 'absolute';
      element.style.pointerEvents = 'none';
      this.layer.append(element);
      const rect = { height: this.projection.height };
      const startState = { x: 0, y: 0, z: 0, scale: 1, opacity: 1, ...start };
      const endState = { ...startState, ...end };
      const toCSS = position => {
        const coords = getPosition(position, data, this.projection);
        return { left: `${coords.left}px`, top: `${coords.top}px`, width: `${coords.width}px`, height: `${coords.height}px`, opacity: coords.opacity, zIndex: coords.zIndex };
      };
      const startTime = Number(start.time) || 0;
      const endTime = Number(end.time) || startTime + 500;
      this.endMs = Math.max(this.endMs, this.timeOffset + endTime + (after === 'fade' ? 110 : after === 'explode' ? 220 : 0));
      const from = toCSS(startState);
      const to = toCSS(endState);
      // As in Showdown's animateEffect: an effect that starts later is hidden until then, and 'fade' /
      // 'explode' are extra steps AFTER it arrives (fade out in 100ms; grow 3x and fade out in 200ms).
      // Folding the explosion into the flight hid lobbed moves (Sludge Bomb...) that start at opacity 0.
      const startDelay = this.timeOffset + startTime;
      const flight = Math.max(1, endTime - startTime);
      Object.assign(element.style, from);
      if (startDelay > 0) element.style.opacity = '0';
      if (additionalCss && typeof additionalCss === 'object') {
        for (const [property, value] of Object.entries(additionalCss)) {
          if (property.includes('-')) element.style.setProperty(property, String(value));
          else element.style[property] = value;
        }
      }
      if (element.animate) {
        const lift = arcHeight(transition, Math.hypot(parseFloat(to.left) - parseFloat(from.left), parseFloat(to.top) - parseFloat(from.top)), rect.height / 360);
        const arc = lift ? Array.from({ length: ARC_STEPS + 1 }, (_, step) => {
          const t = step / ARC_STEPS;
          const mix = (a, b) => a + (b - a) * t;
          return {
            left: `${mix(parseFloat(from.left), parseFloat(to.left))}px`,
            top: `${mix(parseFloat(from.top), parseFloat(to.top)) - lift * arcShape(t)}px`,
            width: `${mix(parseFloat(from.width), parseFloat(to.width))}px`,
            height: `${mix(parseFloat(from.height), parseFloat(to.height))}px`,
            opacity: mix(from.opacity, to.opacity),
            zIndex: to.zIndex,
          };
        }) : null;
        animateElement(element, from, to, flight, startDelay, arc ? 'linear' : effectEasing(transition), arc);
        if (after === 'fade') {
          animateElement(element, to, { ...to, opacity: 0 }, 100, startDelay + flight, 'linear');
        } else if (after === 'explode') {
          const burst = { ...endState, opacity: 0 };
          for (const key of ['scale', 'xscale', 'yscale']) if (burst[key]) burst[key] *= 3; // Showdown grows only the scales it was given
          animateElement(element, to, toCSS(burst), 200, startDelay + flight, 'linear');
        }
      } else {
        Object.assign(element.style, to);
      }
      const lifetime = this.timeOffset + endTime + (after === 'fade' ? 110 : after === 'explode' ? 220 : 1000);
      window.setTimeout(() => element.remove(), MOTION_REDUCED.matches ? 40 : lifetime);
      return element;
    },
    animateEffect(element, effect, start, end, transition, after) {
      if (element && effect) return this.showEffect(effect, start, end, transition, after);
      return null;
    },
    backgroundEffect(background, duration, opacity = 1, delay = 0) {
      const overlay = document.createElement('span');
      overlay.className = 'showdown-background-effect';
      overlay.style.background = localizeBackground(background);
      checkBackgroundImages(localizeBackground(background), this.moveId);
      overlay.style.opacity = '0';
      this.layer.append(overlay);
      const fadeDuration = 250;
      const fadeOutDelay = this.timeOffset + delay + fadeDuration + Math.max(0, duration - fadeDuration);
      this.endMs = Math.max(this.endMs, fadeOutDelay + fadeDuration);
      animateElement(overlay, { opacity: 0 }, { opacity }, fadeDuration, this.timeOffset + delay);
      window.setTimeout(() => {
        if (!overlay.isConnected) return;
        animateElement(overlay, { opacity }, { opacity: 0 }, fadeDuration);
        window.setTimeout(() => overlay.remove(), MOTION_REDUCED.matches ? 40 : fadeDuration + 30);
      }, MOTION_REDUCED.matches ? fadeOutDelay * 0.01 : fadeOutDelay);
    },
  };
  const bg = document.createElement('span');
  bg.className = 'showdown-bg-tint';
  scene.layer.append(bg);
  scene.$bg = {
    delayMs: 0,
    css(styles) { for (const [key, value] of Object.entries(styles || {})) bg.style[key] = cssValue(key, value); return this; },
    delay(milliseconds = 0) { this.delayMs += Math.max(0, Number(milliseconds) || 0); return this; },
    animate(styles, duration = 300) {
      const from = { opacity: Number.parseFloat(bg.style.opacity || '0') };
      const to = { ...from, ...Object.fromEntries(Object.entries(styles || {}).map(([key, value]) => [key, cssValue(key, value)])) };
      scene.endMs = Math.max(scene.endMs, this.delayMs + duration);
      animateElement(bg, from, to, duration, this.delayMs);
      this.delayMs = 0;
      return this;
    },
  };
  return scene;
}

function getSprite(side, scene, reset = true) {
  const sprite = makeSprite(side, scene, reset);
  scene.sprites[side] = sprite;
  return sprite;
}

// How long the whole move lasts, in ms (0.01x with reduced motion), so the battle log can wait for it.
function totalDuration(scene, sprites) {
  const spriteEnd = Math.max(0, ...sprites.map(sprite => sprite.queueMs + sprite.delayMs));
  return Math.max(scene.endMs, spriteEnd) * (MOTION_REDUCED.matches ? 0.01 : 1);
}

// missed: the move missed, so (as in Showdown) it is aimed at an invisible stand-in beside the target.
export function playShowdownMove(moveId, userSide, targetSide, { keepAttackerHome = false, missed = false } = {}) {
  const moveAnims = window.BattleMoveAnims;
  if (!moveAnims) return 0;
  const scene = createScene();
  scene.sprites = {};
  scene.moveId = moveId;
  const attacker = getSprite(userSide, scene);
  // A move that targets its own side (Swords Dance, Recover, Agility...) uses ONE sprite for both
  // roles, as in Showdown. Building a second sprite for the same element reset the first one,
  // so the Pokémon was never returned home and stayed stuck mid-animation.
  const defender = targetSide === userSide ? attacker
    : missed ? makeMissedSprite(targetSide, scene)
      : getSprite(targetSide, scene);
  if (keepAttackerHome) {
    // Some Showdown moves lunge or hide the real sprite for a long animation.
    // Keep its DOM identity planted across a switch or faint; sprite clones and
    // impact effects still carry the attack animation.
    attacker.anim = function (end = {}) {
      this.queueMs += this.delayMs + Math.max(0, Number(end.time) || 0);
      this.delayMs = 0;
      scene.endMs = Math.max(scene.endMs, this.queueMs);
      return this;
    };
  }
  if (!moveAnims[moveId]) warnOnce(`move:${moveId}`, `No Showdown animation named "${moveId}"; showing Tackle instead.`);
  const entry = moveAnims[moveId] || moveAnims.tackle;
  try { entry?.anim?.(scene, [attacker, defender]); }
  catch (error) { console.warn(`Showdown animation failed for ${moveId}:`, error); }
  attacker.returnHome();
  if (targetSide !== userSide) defender.returnHome();
  return totalDuration(scene, [attacker, defender]);
}

// Showdown's status animations (BattleStatusAnims: par, frz, flinch, ...) on one side's Pokémon.
// Returns how long it lasts in ms (0 when Showdown has no animation of that name).
export function playShowdownStatus(statusId, side) {
  const entry = window.BattleStatusAnims?.[statusId];
  if (!entry?.anim) return 0;
  const scene = createScene();
  scene.sprites = {};
  const sprite = getSprite(side, scene);
  try { entry.anim(scene, [sprite]); }
  catch (error) { console.warn(`Showdown status animation failed for ${statusId}:`, error); }
  sprite.returnHome();
  return totalDuration(scene, [sprite]);
}

export function playShowdownPrepare(moveId, userSide, targetSide) {
  const entry = window.BattleMoveAnims?.[moveId];
  if (!entry?.prepareAnim) return false;
  const scene = createScene();
  scene.sprites = {};
  const attacker = getSprite(userSide, scene);
  const defender = getSprite(targetSide, scene);
  try { entry.prepareAnim(scene, [attacker, defender]); }
  catch (error) { console.warn(`Showdown preparation animation failed for ${moveId}:`, error); }
  attacker.returnHome();
  if (targetSide !== userSide) defender.returnHome();
  return true;
}

// Run  diagnoseShowdownMove('shadowball')  in the browser console to see why a move looks wrong:
// whether it has an animation, which effects it draws, and whether each effect image loads.
export async function diagnoseShowdownMove(moveId) {
  const entry = window.BattleMoveAnims?.[moveId];
  const source = String(entry?.anim ?? '');
  const names = [...new Set([...source.matchAll(/showEffect\(\s*['"]([\w-]+)['"]/g)].map(match => match[1]))];
  const effects = await Promise.all(names.map(async name => {
    const data = window.BattleEffects?.[name];
    if (!data) return { effect: name, problem: 'not defined in BattleEffects' };
    if (!data.url) return { effect: name, note: 'no image (built from HTML/CSS)' };
    const url = resolveEffectUrl(data.url);
    try {
      const response = await fetch(url, { method: 'HEAD' });
      return { effect: name, url, status: response.status, problem: response.ok ? '' : 'image file not found' };
    } catch {
      return { effect: name, url, problem: 'request failed' };
    }
  }));
  const report = {
    move: moveId,
    hasAnimation: Boolean(entry),
    note: !entry ? 'No animation: the battle plays Tackle instead.'
      : !names.length ? 'No effect names found in its code (it may use a shared helper); check the console for warnings while it plays.' : '',
    effects,
  };
  console.log(report);
  if (effects.length) console.table(effects);
  return report;
}
window.diagnoseShowdownMove = diagnoseShowdownMove;
// ---- Side-condition walls (Reflect, Light Screen, Safeguard, Mist) --------------------
// Showdown's move animations for these are empty: the effect is a translucent wall that stands in
// front of that side for as long as it lasts (BattleScene.addSideCondition). Same placement here:
// x = y = 0, z a little in front of the side, a 100x50 effect, fading in to 0.7 then resting at 0.3.
const SIDE_WALLS = { reflect: 17, safeguard: 20, lightscreen: 23, mist: 27 }; // id -> Showdown side.behind(-n)

function wallPoint(side, id) {
  const isFar = side === 'opponent';
  const offset = SIDE_WALLS[id];
  return { x: 0, y: 0, z: isFar ? 200 - offset : offset, xscale: 1, yscale: 1 };
}

function placeWall(element, side, id, projection) {
  const coords = getPosition(wallPoint(side, id), { w: 100, h: 50 }, projection);
  Object.assign(element.style, {
    left: `${coords.left}px`, top: `${coords.top}px`, width: `${coords.width}px`, height: `${coords.height}px`, zIndex: coords.zIndex,
  });
}

function wallLayer() {
  let layer = document.querySelector('#side-wall-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'side-wall-layer';
    layer.className = 'side-wall-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.querySelector('#move-effect-layer')?.before(layer);
  }
  return layer;
}

// Shows exactly the walls in `ids` on that side; walls that are already up stay as they are.
export function renderSideWalls(side, ids = [], { instant = false } = {}) {
  const arena = document.querySelector('#arena');
  if (!arena) return;
  const layer = wallLayer();
  const wanted = new Set(ids.filter(id => id in SIDE_WALLS));
  for (const wall of layer.querySelectorAll(`[data-side="${side}"]`)) {
    if (!wanted.has(wall.dataset.wall)) wall.remove(); // Showdown removes them at once
  }
  const projection = createProjection(arena);
  for (const id of wanted) {
    if (layer.querySelector(`[data-side="${side}"][data-wall="${id}"]`)) continue;
    const wall = document.createElement('div');
    wall.className = `side-wall sidecondition-${id}`;
    wall.dataset.side = side;
    wall.dataset.wall = id;
    placeWall(wall, side, id, projection);
    layer.append(wall);
    // Rises from a flat line (yscale 0) as it fades in, as Showdown animates it.
    if (instant || MOTION_REDUCED.matches) wall.style.opacity = '0.3';
    else {
      animateElement(wall, null, null, 700, 0, 'linear', [
        { opacity: 0.1, transform: 'scaleY(0)', offset: 0 },
        { opacity: 0.7, transform: 'scaleY(1)', offset: 400 / 700 },
        { opacity: 0.3, transform: 'scaleY(1)', offset: 1 },
      ]);
    }
  }
}

// Re-place every wall after the arena is resized or a sprite moves.
export function positionSideWalls() {
  const arena = document.querySelector('#arena');
  const layer = document.querySelector('#side-wall-layer');
  if (!arena || !layer) return;
  const projection = createProjection(arena);
  for (const wall of layer.children) placeWall(wall, wall.dataset.side, wall.dataset.wall, projection);
}
