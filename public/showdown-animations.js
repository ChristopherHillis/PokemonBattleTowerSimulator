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

// Showdown's data points at play.pokemonshowdown.com; serve those files from the local copy.
function localizeEffectUrl(url) {
  return String(url).replace(/^https?:\/\/[^/]+\/fx\//, EFFECT_ROOT);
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
  const local = localizeEffectUrl(url);
  return local.startsWith('/') || /^https?:/i.test(local) ? local : `${EFFECT_ROOT}${local}`;
}

function getPosition(loc, data, rect, anchorSprite = null) {
  const point = { x: 0, y: 0, z: 0, scale: 1, opacity: 1, ...loc };
  point.xscale ??= point.scale;
  point.yscale ??= point.scale;
  const scale = data.gen === 5 ? 2 - point.z / 200 : 1.5 - 0.5 * (point.z / 200);
  const safeScale = Math.max(0.1, scale);
  const xScale = rect.width / 420;
  const yScale = rect.height / 360;
  const sizeScale = Math.min(xScale, yScale);
  const width = (data.w || 80) * safeScale * point.xscale * sizeScale;
  const height = (data.h || 80) * safeScale * point.yscale * sizeScale;
  const topOffset = ((data.h || 80) - (data.y || 0) * 2) * safeScale * point.yscale * sizeScale;
  const anchorHome = anchorSprite && spriteHomeRects.get(anchorSprite.element);
  const anchorX = anchorHome
    ? anchorHome.centerX * rect.width + (point.x - anchorSprite.x) * safeScale * xScale + 220 * (point.z / 200) * xScale
    : (210 + (410 - 190) * (point.z / 200) + point.x * safeScale) * xScale;
  const anchorY = anchorHome
    ? anchorHome.centerY * rect.height - (point.y - anchorSprite.y) * safeScale * yScale + (135 - 245) * (point.z / 200) * yScale
    : (245 + (135 - 245) * (point.z / 200) - point.y * safeScale) * yScale;
  return {
    left: anchorX - width / 2,
    top: anchorY - topOffset / 2,
    width,
    height,
    opacity: point.opacity,
    zIndex: Math.round(8 + point.z / 10),
  };
}

function localizeBackground(background) {
  return String(background).replace(/https?:\/\/[^/]+\/fx\//g, EFFECT_ROOT);
}

function makeSprite(side, scene, reset = true) {
  const element = document.querySelector(`#${side}-sprite`);
  const isPlayer = side === 'player';
  if (reset) {
    for (const animation of element.getAnimations()) animation.cancel();
    element.style.transform = '';
    element.style.opacity = '';
  }
  const arenaRect = scene.arena.getBoundingClientRect();
  let spriteRect = element.getBoundingClientRect();
  if (spriteRect.width && spriteRect.height) {
    spriteHomeRects.set(element, {
      centerX: (spriteRect.left + spriteRect.width / 2 - arenaRect.left) / arenaRect.width,
      centerY: (spriteRect.top + spriteRect.height / 2 - arenaRect.top) / arenaRect.height,
      width: spriteRect.width / arenaRect.width,
      height: spriteRect.height / arenaRect.height,
    });
  } else {
    const previousHome = spriteHomeRects.get(element);
    const width = isPlayer ? 195 : 125;
    const height = isPlayer ? 170 : 112;
    const home = arenaRect.width && arenaRect.height ? previousHome : null;
    const centerX = home ? arenaRect.left + home.centerX * arenaRect.width : arenaRect.left + arenaRect.width * (isPlayer ? 0.2 : 0.8);
    const centerY = home ? arenaRect.top + home.centerY * arenaRect.height : arenaRect.top + arenaRect.height * (isPlayer ? 0.75 : 0.25);
    spriteRect = {
      left: centerX - (home ? home.width * arenaRect.width : width) / 2,
      top: centerY - (home ? home.height * arenaRect.height : height) / 2,
      width: home ? home.width * arenaRect.width : width,
      height: home ? home.height * arenaRect.height : height,
    };
  }
  if (reset) element.dataset.animationEpoch = String((Number(element.dataset.animationEpoch) || 0) + 1);
  const animationEpoch = Number(element.dataset.animationEpoch) || 0;
  const xScale = arenaRect.width / 420;
  const yScale = arenaRect.height / 360;
  const baseX = (spriteRect.left + spriteRect.width / 2 - arenaRect.left) / xScale;
  const baseY = (spriteRect.top + spriteRect.height / 2 - arenaRect.top) / yScale;
  const sceneScale = 2;
  return {
    element,
    scene,
    sp: { url: element.currentSrc || element.src, w: 100, h: 100, y: 0, gen: 5 },
    x: (baseX - 210) / sceneScale,
    y: (245 - baseY) / sceneScale,
    z: 0,
    baseX: (baseX - 210) / sceneScale,
    baseY: (245 - baseY) / sceneScale,
    baseZ: 0,
    isFrontSprite: isPlayer,
    isMissedPokemon: false,
    isSubActive: false,
    delayMs: 0,
    queueMs: 0,
    scale: 1,
    opacity: 1,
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
      const rect = arenaRect;
      const scaleFor = z => Math.max(0.1, 2 - z / 200);
      const frame = point => ({
        transform: `translate(${((210 + 220 * point.z / 200 + point.x * scaleFor(point.z) - (210 + this.baseX * scaleFor(this.baseZ))) / 420) * rect.width}px, ${((245 - 110 * point.z / 200 - point.y * scaleFor(point.z) - (245 - 110 * this.baseZ / 200 - this.baseY * scaleFor(this.baseZ))) / 360) * rect.height}px) scale(${point.scale * scaleFor(point.z) / scaleFor(this.baseZ)})`,
        opacity: point.opacity,
      });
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
      animateElement(element, frame(from), frame(to), duration, startAt, 'ease-in-out', arc);
      // delay() holds back everything queued after it, not just this one animation (jQuery queue
      // semantics). Dropping it made follow-up animations start early and override this one.
      this.queueMs = startAt + duration;
      this.delayMs = 0;
      scene.endMs = Math.max(scene.endMs, this.queueMs);
      this.pose = { x: to.x, y: to.y, z: to.z, scale: to.scale, opacity: to.opacity };
      return this;
    },
    returnHome() {
      const point = this.pose ?? { x: this.x, y: this.y, z: this.z, scale: this.scale, opacity: this.opacity };
      const scaleFor = z => Math.max(0.1, 2 - z / 200);
      const from = {
        transform: `translate(${((210 + 220 * point.z / 200 + point.x * scaleFor(point.z) - (210 + this.baseX * scaleFor(this.baseZ))) / 420) * arenaRect.width}px, ${((245 - 110 * point.z / 200 - point.y * scaleFor(point.z) - (245 - 110 * this.baseZ / 200 - this.baseY * scaleFor(this.baseZ))) / 360) * arenaRect.height}px) scale(${point.scale * scaleFor(point.z) / scaleFor(this.baseZ)})`,
        opacity: point.opacity,
      };
      const motionScale = MOTION_REDUCED.matches ? 0.01 : 1;
      const returnDuration = Math.max(1, 180 * motionScale);
      window.setTimeout(() => {
        if ((Number(element.dataset.animationEpoch) || 0) !== animationEpoch) return;
        animateElement(element, from, { transform: 'translate(0px, 0px) scale(1)', opacity: 1 }, 180);
        window.setTimeout(() => {
          if ((Number(element.dataset.animationEpoch) || 0) !== animationEpoch) return;
          for (const animation of element.getAnimations()) animation.cancel();
          element.style.transform = '';
          element.style.opacity = '';
        }, returnDuration + 40);
      }, MOTION_REDUCED.matches ? 30 : this.queueMs + this.delayMs);
    },
  };
}

function createScene() {
  const arena = document.querySelector('#arena');
  const layer = document.querySelector('#move-effect-layer');
  const scene = {
    arena,
    layer,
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
      const rect = this.layer.getBoundingClientRect();
      const anchoredEarthquakeRock = this.effectAnchorSide &&
        ['earthquake', 'magnitude', 'fissure', 'landswrath'].includes(this.moveId) &&
        (effect === 'rock3' || effect?.url === window.BattleEffects?.rock3?.url)
        ? this.sprites?.[this.effectAnchorSide]
        : null;
      const startState = { x: 0, y: 0, z: 0, scale: 1, opacity: 1, ...start };
      const endState = { ...startState, ...end };
      const toCSS = position => {
        const coords = getPosition(position, data, rect, anchoredEarthquakeRock);
        return { left: `${coords.left}px`, top: `${coords.top}px`, width: `${coords.width}px`, height: `${coords.height}px`, opacity: coords.opacity, zIndex: coords.zIndex };
      };
      const startTime = Number(start.time) || 0;
      const endTime = Number(end.time) || startTime + 500;
      this.endMs = Math.max(this.endMs, this.timeOffset + endTime + (after === 'fade' ? 110 : after === 'explode' ? 220 : 0));
      const from = toCSS(startState);
      const to = toCSS(endState);
      if (after === 'explode') {
        to.width = `${parseFloat(to.width) * 3}px`;
        to.height = `${parseFloat(to.height) * 3}px`;
        to.opacity = 0;
      }
      Object.assign(element.style, from);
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
        animateElement(element, from, to, Math.max(1, endTime - startTime), this.timeOffset + startTime, arc ? 'linear' : effectEasing(transition), arc);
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

export function playShowdownMove(moveId, userSide, targetSide, { keepAttackerHome = false } = {}) {
  const moveAnims = window.BattleMoveAnims;
  if (!moveAnims) return 0;
  const scene = createScene();
  scene.sprites = {};
  scene.moveId = moveId;
  scene.effectAnchorSide = targetSide;
  const attacker = getSprite(userSide, scene);
  // A move that targets its own side (Swords Dance, Recover, Agility...) uses ONE sprite for both
  // roles, as in Showdown. Building a second sprite for the same element reset the first one,
  // so the Pokémon was never returned home and stayed stuck mid-animation.
  const defender = targetSide === userSide ? attacker : getSprite(targetSide, scene);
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