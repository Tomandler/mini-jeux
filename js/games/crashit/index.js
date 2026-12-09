// CRASH IT — deux petites voitures face à face sur une arène au-dessus de l'eau.
// Chaque joueur a 2 gros boutons (reculer / avancer). En l'air, avancer fait cabrer la voiture, reculer la fait plonger.
// On marque quand la TÊTE du pilote adverse touche quoi que ce soit (sol, obstacle, ta voiture) ou quand il tombe à l'eau.
// Les deux en même temps = manche rejouée. Premier à 5. Nouvelle map + nouveau thème à chaque manche.
import { createCanvas, loop, drawBackground, drawWater } from '../../core/render.js';
import { createZones } from '../../core/input.js';
import * as A from '../../core/anim.js';
import * as TH from '../../core/themes.js';
import { userMaps } from '../../core/store.js';
import { createEditor } from '../../core/editor.js';
import { sfx } from '../../core/sound.js';
import { createSim } from './physics.js';
import { BASE_MAPS, newMap, prepareMap, validateMap } from './maps.js';
import {
  makeView, viewForMap, setSafe, worldTransform, drawArena, drawObject, drawCar, drawDizzy, drawButtons, buttonLayout, drawMapPreview,
  COLORS, TYPES, GRAVITIES, WATERS,
} from './common.js';
import { CAR } from './defs.js';

// Premier à 5 : une manche dure 5 à 20 s, 5 points font une partie de ~2 min où la chance d'une map se lisse.
const WIN = 5;
const OUTLINE = TH.OUTLINE || '#1b1b2f';
const FONT = '"ui-rounded","SF Pro Rounded","Arial Rounded MT Bold","Nunito",system-ui,-apple-system,sans-serif';
const TEAM = { red: { name: 'ROUGE', col: COLORS.red, dark: COLORS.redDark }, blue: { name: 'BLEU', col: COLORS.blue, dark: COLORS.blueDark } };
const THEMES = TH.THEMES || [];
const themeById = id => (TH.themeById ? TH.themeById(id) : THEMES.find(t => t.id === id)) || THEMES[0];
const randomTheme = () => TH.randomTheme ? TH.randomTheme() : THEMES[(Math.random() * THEMES.length) | 0];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const other = id => id === 'red' ? 'blue' : 'red';
const pick = a => a[(Math.random() * a.length) | 0];
const play = (name, o) => { try { sfx(name, o); } catch {} };

function start(host) {
  const { stage } = host;
  const { ctx, fit, remove } = createCanvas(stage);
  let dead = false;
  const timers = new Set();
  const later = (ms, fn) => { const id = setTimeout(() => { timers.delete(id); if (!dead) fn(); }, ms); timers.add(id); return id; };

  // ----- Marges sûres (encoche / Dynamic Island / barre d'accueil) -----
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.append(probe);
  let lastSize = '';
  function readSafe(w, h) {
    const key = w + 'x' + h + stage.rotated; if (key === lastSize) return; lastSize = key;
    const cs = getComputedStyle(probe), px = k => parseFloat(cs[k]) || 0;
    const m = Math.max(...(stage.rotated ? [px('paddingTop'), px('paddingBottom')] : [px('paddingLeft'), px('paddingRight')])) * .8;
    setSafe(m, m, stage.rotated ? px('paddingRight') : px('paddingBottom'));
  }

  // ----- Maps : sac mélangé (pas de répétition tant que possible) ; une map de test = elle seule -----
  const testMap = host.opts && host.opts.map;
  let pool = [];
  try { pool = [...BASE_MAPS, ...(userMaps.list('crashit') || [])]; } catch { pool = [...BASE_MAPS]; }
  let lastMapKey = null, lastThemeId = null;
  const used = new Set();
  function pickMap() {
    if (testMap) return prepareMap(testMap);
    const key = m => m.id ?? m.name;
    let c = pool.filter(m => !used.has(key(m)) && key(m) !== lastMapKey);
    if (!c.length) { used.clear(); c = pool.filter(m => key(m) !== lastMapKey); }
    if (!c.length) c = pool;
    const m = pick(c);
    lastMapKey = key(m); used.add(lastMapKey);
    return prepareMap(m);
  }
  function pickTheme(m, first) {
    if (m.theme && m.theme !== 'random') return themeById(m.theme);
    if (first && host.theme) return host.theme;
    let t = randomTheme();
    for (let i = 0; i < 8 && THEMES.length > 1 && t.id === lastThemeId; i++) t = randomTheme();
    return t;
  }

  // ----- État -----
  const score = { red: 0, blue: 0 };
  host.setScore?.(0, 0);
  let sim, map, theme, vis, round = 0, state = 'intro', stateT = 0, scorer = null, koInfo = null, timeScale = 1, clock = 0;
  let parts = [], skids = [], banner = null, wipe = null, shakeK = 0, lastView = null, zoom = null, riseFlash = 0, arenaKey = '', layer = null;
  const keys = { red: { fwd: false, back: false }, blue: { fwd: false, back: false } };
  const btnK = { red: { fwd: 0, back: 0, used: false }, blue: { fwd: 0, back: 0, used: false } };

  function buildRound(same) {
    if (!same || !map) map = pickMap();
    theme = same && theme ? theme : pickTheme(map, round === 0);
    lastThemeId = theme.id;
    sim = createSim(map);
    if (!same) round++;
    parts = []; skids = []; zoom = null; koInfo = null; riseFlash = 0; arenaKey = '';
    vis = sim.cars.map((c, i) => ({ hx: 0, hy: 0, hvx: 0, hvy: 0, sq: 0, sqv: 0, mood: null, moodT: 0, blink: 1 + Math.random() * 3, blinkOn: 0,
      smokeT: i * .1, engineT: i * .06, lastV: { x: 0, y: 0 }, prevC: [null, null], stars: 0, celebT: .3 + i * .2, speed: 0 }));
    state = 'intro'; stateT = 0; timeScale = 1;
    banner = { title: map.name || 'Map perso', sub: same ? 'MANCHE REJOUÉE' : round === 1 ? `PREMIER À ${WIN}` : 'MANCHE ' + round, t: 0 };
    later(250, () => play('horn', { vol: .6 }));
  }

  function go() {
    if (dead || state !== 'intro') return;
    state = 'play'; stateT = 0;
    sim.live = true;
  }
  function intro(first) {
    if (first && A.countdown) A.countdown(stage).then(go);
    else later(first ? 300 : 1100, () => { A.popText?.(stage, 'GO !', '#ffd23f', 700); go(); });
  }

  // ----- Fin de manche -----
  const screenOf = (x, y) => lastView ? lastView.toScreen(x, y) : [0, 0];
  const panOf = x => clamp(x / 13, -1, 1) * .7;
  function resolve() {
    if (state !== 'play' || !sim.kos.length) return;
    sim.live = false;
    const losers = [...new Set(sim.kos.map(k => k.car.team))];
    const ko = sim.kos[0];
    for (const k of sim.kos) koFx(k);
    if (losers.length === 2) { // égalité : manche rejouée
      state = 'tie'; stateT = 0; scorer = null;
      A.popText?.(stage, 'ÉGALITÉ !', '#fff', 1300);
      sim.cars.forEach((c, i) => { vis[i].mood = 'ko'; vis[i].moodT = 9; });
      later(2300, () => nextRound(true));
      return;
    }
    scorer = other(losers[0]);
    koInfo = ko;
    state = 'ko'; stateT = 0;
    score[scorer]++;
    host.setScore?.(score.red, score.blue);
    play('point', { pan: scorer === 'red' ? -.5 : .5 });
    const col = TEAM[scorer].col;
    const words = ko.why === 'water' ? ['PLOUF !', 'À L\'EAU !'] : ['CRASH !', 'BOUM !', 'AÏE !', 'PAF !'];
    A.popText?.(stage, pick(words), col, 1300);
    A.flash?.(stage, col);
    sim.cars.forEach((c, i) => { vis[i].mood = c.team === scorer ? 'happy' : (ko.why === 'water' ? 'wet' : 'ko'); vis[i].moodT = 9; });
    const win = score[scorer] >= WIN;
    later(win ? 1700 : 2500, () => win ? finish() : nextRound(false));
  }
  function koFx(k) {
    const [sx, sy] = screenOf(k.x, k.y), i = sim.cars.indexOf(k.car), col = TEAM[other(k.car.team)].col;
    zoom = { x: k.x, y: k.y, t: 0 };
    shakeK = 1;
    const pan = panOf(k.x);
    play(k.why === 'water' ? 'splash' : 'boing', { vol: 1, pan });
    if (k.why === 'car') play('crash', { vol: .8, pan });
    if (k.why === 'water') {
      const w = theme.water || '#3fa8ff';
      for (let n = 0; n < 40; n++) {
        const a = Math.PI / 2 + (Math.random() - .5) * 1.8, sp = 4 + Math.random() * 7;
        parts.push({ k: 'drop', x: k.x + (Math.random() - .5) * 1.2, y: k.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: .1 + Math.random() * .14, c: n % 3 ? w : '#fff', life: .9 + Math.random() * .5, t: 0 });
      }
      parts.push({ k: 'ring', x: k.x, y: k.y, r0: .3, r1: 2.2, c: '#fff', life: .5, t: 0, flat: true });
      A.burst?.(stage, sx, sy, { shape: 'ring', count: 1, size: 80, life: .5, colors: ['#fff'] });
    } else {
      A.impact?.(stage, sx, sy, { color: '#ffd23f', force: 1.3 });
      parts.push({ k: 'star', x: k.x, y: k.y, s: 1.1, life: .35, t: 0, rot: Math.random() });
      for (let n = 0; n < 14; n++) {
        const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 6;
        parts.push({ k: 'spark', x: k.x, y: k.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 2, life: .35 + Math.random() * .25, t: 0, c: n % 2 ? '#ffd23f' : '#fff' });
      }
      if (i >= 0) { vis[i].sqv = 14; vis[i].stars = 1; }
      void col;
    }
  }
  function finish() {
    state = 'over'; stateT = 0;
    host.onWin?.(scorer);
  }
  function nextRound(same) {
    if (dead) return;
    state = 'wipe'; stateT = 0;
    wipe = { col: scorer ? TEAM[scorer].col : '#3d4350', t: 0, swapped: false, same };
    play('swoosh', { vol: .6 });
  }

  // ----- Entrées : 4 zones (multi-touch), le bouton le plus proche dans sa moitié d'écran -----
  const nearest = (x, y, W, H) => {
    const L = buttonLayout(W, H), id = x < W / 2 ? 'red' : 'blue', b = L[id];
    return id + '.' + (Math.hypot(x - b.back.x, y - b.back.y) < Math.hypot(x - b.fwd.x, y - b.fwd.y) ? 'back' : 'fwd');
  };
  const ZIDS = ['red.back', 'red.fwd', 'blue.back', 'blue.fwd'];
  const zones = createZones(stage, ZIDS.map(id => ({ id, hit: (x, y, W, H) => nearest(x, y, W, H) === id })));
  const held = id => { const [t, w] = id.split('.'); return !!zones.state[id] || keys[t][w]; };
  const sync = () => {
    if (!sim) return;
    for (const t of ['red', 'blue']) sim.setInput(t, held(t + '.fwd'), held(t + '.back'));
  };
  const onBtn = id => { const [t] = id.split('.'); if (state === 'play') btnK[t].used = true; sync(); };
  zones.onPress(onBtn); zones.onRelease(onBtn);
  const KEYS = { KeyD: 'red.fwd', KeyW: 'red.fwd', KeyA: 'red.back', KeyS: 'red.back', ArrowLeft: 'blue.fwd', KeyJ: 'blue.fwd', ArrowRight: 'blue.back', KeyL: 'blue.back' };
  const kd = e => { const id = KEYS[e.code]; if (!id) return; e.preventDefault(); const [t, w] = id.split('.'); keys[t][w] = true; onBtn(id); };
  const ku = e => { const id = KEYS[e.code]; if (!id) return; const [t, w] = id.split('.'); keys[t][w] = false; onBtn(id); };
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);

  // ----- Effets -----
  const dustCol = () => theme.dark ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.8)';
  function puff(x, y, vx, vy, r, kind = 'smoke', life = .7) { if (parts.length < 260) parts.push({ k: kind, x, y, vx, vy, r, life, t: 0 }); }
  function handleEvents() {
    for (const e of sim.events) {
      switch (e.type) {
        case 'hit': {
          const big = e.carHit ? 1.4 : 1, n = Math.min(12, 3 + e.s * 1.2) * big;
          for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 4 * big;
            parts.push({ k: 'spark', x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 1.5, life: .2 + Math.random() * .25, t: 0, c: i % 3 ? '#ffd23f' : '#fff' });
          }
          if (e.carHit && e.s > 3) play('crash', { vol: clamp(e.s / 10, .2, 1), pan: panOf(e.x) });
          else if (e.s > 5.5) play('land', { vol: clamp(e.s / 14, .15, .7), pan: panOf(e.x) });
          if (e.carHit && e.s > 3.5) { parts.push({ k: 'star', x: e.x, y: e.y, s: Math.min(1, e.s / 8), life: .22, t: 0, rot: Math.random() }); shakeK = Math.max(shakeK, .35); }
          else if (e.s > 4) for (let i = 0; i < 3; i++) puff(e.x, e.y, (Math.random() - .5) * 3, Math.random() * 1.5, .16, 'dust', .5);
          break;
        }
        case 'land': {
          const k = Math.min(1.6, e.s / 8);
          for (let i = 0; i < 6; i++) puff(e.x + (Math.random() - .5) * .6, e.y + .05, (i % 2 ? 1 : -1) * (1 + Math.random() * 2.5) * k, Math.random() * 1.2, .13 + Math.random() * .12, 'dust', .55);
          if (e.s > 9) shakeK = Math.max(shakeK, .25);
          play('land', { vol: clamp(e.s / 14, .2, 1), pan: panOf(e.x) });
          break;
        }
        case 'bonk': // deux casques qui se cognent : pas de point, juste des étoiles
          parts.push({ k: 'star', x: e.x, y: e.y, s: .7, life: .25, t: 0, rot: Math.random() });
          play('boing', { vol: .55, pan: panOf(e.x) });
          for (const c of e.cars) { const i = sim.cars.indexOf(c); if (i >= 0) { vis[i].sqv = 9; vis[i].stars = Math.max(vis[i].stars, .5); } }
          break;
        case 'bump': parts.push({ k: 'ring', x: e.x, y: e.y, r0: .2, r1: 1.1, c: '#ff5d8f', life: .3, t: 0 }); play('bumper', { pan: panOf(e.x) }); break;
        case 'flip': if (state === 'play' && lastView) { const [sx, sy] = screenOf(e.x, e.y + 1.6); A.floatText?.(stage, sx, sy, 'SALTO !', TEAM[e.car.team].col); } break;
        case 'splash':
          play('splash', { vol: .4, pan: panOf(e.x) });
          for (let n = 0; n < 10; n++) parts.push({ k: 'drop', x: e.x, y: e.y, vx: (Math.random() - .5) * 5, vy: 2 + Math.random() * 4, r: .08 + Math.random() * .08, c: theme.water || '#3fa8ff', life: .7, t: 0 });
          break;
        case 'rise':
          banner = { title: 'L\'EAU MONTE !', sub: 'DÉPÊCHEZ-VOUS', t: 0, water: true };
          riseFlash = 1;
          break;
      }
    }
    sim.events.length = 0;
  }

  // ----- Simulation -----
  function step(dt) {
    if (dead || !sim) return;
    clock += dt; stateT += dt;
    if (state === 'ko' || state === 'tie') timeScale = stateT < .9 ? .22 : Math.min(1, .22 + (stateT - .9) * 1.3);
    else timeScale = 1;
    const sdt = dt * timeScale, SUB = 2;
    for (let i = 0; i < SUB; i++) sim.step(sdt / SUB);
    resolve();
    handleEvents();
    // particules (repère monde)
    for (const p of parts) {
      p.t += sdt;
      if (p.k === 'smoke') { p.x += p.vx * sdt; p.y += p.vy * sdt; p.vx *= 1 - sdt * 2.5; p.vy += .8 * sdt; }
      else if (p.k === 'dust') { p.x += p.vx * sdt; p.y += p.vy * sdt; p.vx *= 1 - sdt * 3; p.vy += .5 * sdt; }
      else if (p.k === 'spark' || p.k === 'drop') { p.vy -= 16 * sdt; p.x += p.vx * sdt; p.y += p.vy * sdt; if (p.k === 'drop' && p.y < sim.water - .3) p.t = p.life; }
      else if (p.k === 'bubble') { p.y += .9 * sdt; p.x += Math.sin(p.t * 9 + p.r * 40) * .3 * sdt; if (p.y > sim.water) p.t = p.life; }
    }
    parts = parts.filter(p => p.t < p.life);
    for (const s of skids) s.t += sdt;
    if (skids.length && skids[0].t > 2.6) skids = skids.filter(s => s.t < 2.6);
    shakeK = Math.max(0, shakeK - dt * 2.5);
    riseFlash = Math.max(0, riseFlash - dt * 1.5);
    if (zoom) zoom.t += dt;
    // voitures : tête à ressort, humeur, fumée, poussière, traces
    sim.cars.forEach((car, i) => {
      const v = vis[i], b = car.body, a = b.getAngle(), ca = Math.cos(a), sa = Math.sin(a), lv = b.getLinearVelocity();
      v.speed = Math.hypot(lv.x, lv.y);
      // tête : inertie (elle part à l'opposé de l'accélération)
      if (sdt > 0) {
        const ax = (lv.x - v.lastV.x) / sdt, ay = (lv.y - v.lastV.y) / sdt;
        const lx = (ax * ca + ay * sa) * car.face, ly = -ax * sa + ay * ca;
        const tx = clamp(-lx * .004, -.09, .09), ty = clamp(-ly * .003, -.08, .08);
        v.hvx += ((tx - v.hx) * 220 - v.hvx * 14) * sdt; v.hvy += ((ty - v.hy) * 220 - v.hvy * 14) * sdt;
        v.hx = clamp(v.hx + v.hvx * sdt, -.12, .12); v.hy = clamp(v.hy + v.hvy * sdt, -.12, .12);
        v.sqv += (-v.sq * 260 - v.sqv * 7) * sdt; v.sq = clamp(v.sq + v.sqv * sdt, -.45, .45);
      }
      v.lastV.x = lv.x; v.lastV.y = lv.y;
      v.moodT = Math.max(0, v.moodT - sdt);
      v.blink -= sdt; if (v.blink < 0) { v.blinkOn = .12; v.blink = 2 + Math.random() * 3; } v.blinkOn = Math.max(0, v.blinkOn - sdt);
      let mood = v.moodT > 0 ? v.mood : null;
      if (!mood) {
        const upside = Math.abs(sim.wrap(a)) > 1.25, falling = car.airT > .3 && lv.y < -7;
        mood = upside || falling ? 'scared' : car.dir && (car.down[0] || car.down[1]) ? 'go' : null;
      }
      v.cur = mood;
      v.stars = Math.max(0, v.stars - sdt * .25);
      // moteur (≤ 8 fois/s), aigu selon la vitesse des roues
      v.engineT -= dt;
      if (car.dir && !car.ko && v.engineT <= 0 && state === 'play') {
        const ws = Math.abs(car.wheels[0].getAngularVelocity()) / sim.T.SPEED;
        play('engine', { vol: .32 + .2 * Math.min(1, ws), pitch: .75 + Math.min(1.2, ws) * .7, pan: panOf(b.getPosition().x) });
        v.engineT = .13;
      }
      // fumée d'échappement
      v.smokeT -= sdt;
      if (v.smokeT <= 0 && !car.ko) {
        const loud = car.dir !== 0;
        const ex = -1.24 * car.face, ey = -.12, wx = b.getPosition().x + ex * ca - ey * sa, wy = b.getPosition().y + ex * sa + ey * ca;
        puff(wx, wy, -car.face * ca * (loud ? 2.4 : .6) + lv.x * .3, .6 + Math.random() * .5, loud ? .13 : .08, 'smoke', loud ? .6 : .45);
        v.smokeT = loud ? .055 : .3;
      }
      // roues : poussière + traces quand ça patine
      car.wheels.forEach((w, k) => {
        if (!car.down[k]) { v.prevC[k] = null; return; }
        const wp = w.getPosition(), wv = w.getLinearVelocity(), ww = w.getAngularVelocity();
        const vt = wv.x * ca + wv.y * sa, slip = Math.abs(vt + ww * CAR.wheelR);
        const cx = wp.x + sa * CAR.wheelR, cy = wp.y - ca * CAR.wheelR;
        if (slip > 2.2) {
          if (v.prevC[k] && skids.length < 240) skids.push({ x0: v.prevC[k][0], y0: v.prevC[k][1], x1: cx, y1: cy, t: 0 });
          if (Math.random() < .5) puff(cx, cy + .05, -Math.sign(ww * CAR.wheelR) * -1 * (1 + Math.random() * 2), .5 + Math.random(), .12 + Math.random() * .1, 'dust', .5);
          v.prevC[k] = [cx, cy];
        } else v.prevC[k] = null;
      });
      // sous l'eau : bulles
      if (b.getPosition().y < sim.water && Math.random() < .25) parts.push({ k: 'bubble', x: b.getPosition().x + (Math.random() - .5), y: b.getPosition().y, r: .06 + Math.random() * .08, life: 2, t: 0 });
      // le gagnant sautille
      if ((state === 'ko' || state === 'over') && car.team === scorer && stateT > .5) {
        v.celebT -= sdt; if (v.celebT < 0) { sim.hop(car, 5.5); v.celebT = .7 + Math.random() * .3; }
      }
    });
    // boutons : enfoncement animé
    for (const t of ['red', 'blue']) for (const w of ['fwd', 'back']) {
      const on = held(t + '.' + w) ? 1 : 0;
      btnK[t][w] += (on - btnK[t][w]) * Math.min(1, dt * 30);
    }
    // transitions
    if (state === 'wipe') {
      wipe.t += dt;
      if (!wipe.swapped && wipe.t >= .45) { wipe.swapped = true; buildRound(wipe.same); state = 'wipe'; sync(); intro(false); }
      if (wipe.t >= 1.05) { wipe = null; if (state === 'wipe') state = 'intro'; }
    }
    if (state === 'intro' && stateT > 6) go(); // filet de sécurité
    if (banner) banner.t += dt;
  }

  // ----- Rendu -----
  function arenaLayer(w, h, v) {
    const dpr = Math.min(devicePixelRatio || 1, 3), key = `${round}|${lastMapKey}|${theme.id}|${w}x${h}|${dpr}|${v.s.toFixed(3)}`;
    if (key === arenaKey && layer) return layer;
    arenaKey = key;
    layer = layer || document.createElement('canvas');
    layer.width = Math.round(w * dpr); layer.height = Math.round(h * dpr);
    const c = layer.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    c.save(); worldTransform(c, v); drawArena(c, map, theme, v); c.restore();
    return layer;
  }
  function draw(t) {
    if (dead || !sim) return;
    const { w, h } = fit();
    readSafe(w, h);
    const v = viewForMap(w, h, map); lastView = v;
    ctx.save();
    if (shakeK > 0 && !A.reduced?.()) ctx.translate((Math.random() - .5) * 10 * shakeK, (Math.random() - .5) * 8 * shakeK);
    // ralenti : petit zoom sur l'action
    if (zoom && !A.reduced?.()) {
      const k = zoom.t < .25 ? ease(zoom.t / .25) : zoom.t < 1.2 ? 1 : 1 - ease((zoom.t - 1.2) / .6);
      if (k > 0) {
        const [zx, zy] = v.toScreen(zoom.x, zoom.y), z = 1 + .14 * k;
        const px = clamp(zx, w * .3, w * .7), py = clamp(zy, h * .3, h * .7);
        ctx.translate(px, py); ctx.scale(z, z); ctx.translate(-px, -py);
      } else if (zoom.t > 2) zoom = null;
    }
    drawBackground(ctx, theme, w, h, t, h);
    drawBanner(w, h);
    ctx.drawImage(arenaLayer(w, h, v), 0, 0, w, h);
    ctx.save(); worldTransform(ctx, v);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // traces de pneus
    if (skids.length) {
      ctx.strokeStyle = 'rgba(27,27,47,.22)'; ctx.lineWidth = .13;
      for (const s of skids) { ctx.globalAlpha = 1 - s.t / 2.6; ctx.beginPath(); ctx.moveTo(s.x0, s.y0); ctx.lineTo(s.x1, s.y1); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    // obstacles mobiles
    for (const r of sim.objs) {
      if (r.type === 'platform' || r.type === 'ramp') continue;
      if (!r.body.isActive()) continue;
      const p = r.body.getPosition();
      drawObject(ctx, r.o, theme, { x: p.x, y: p.y, a: r.body.getAngle() }, { pulse: r.pulse, w: r.body.getAngularVelocity() });
    }
    // fumée derrière les voitures
    drawParts(ctx, 'back');
    // voitures
    sim.cars.forEach((car, i) => {
      const V = vis[i], p = sim.pose(car);
      drawCar(ctx, car.team, p, { mood: V.cur, blink: V.blinkOn > 0, hx: V.hx * car.face, hy: V.hy, sq: V.sq, speed: V.speed, t: clock });
      if (V.stars > 0) { const hp = sim.headPos(car); drawDizzy(ctx, hp.x, hp.y, clock, Math.min(1, V.stars * 3)); }
    });
    drawParts(ctx, 'front');
    ctx.restore();
    // eau (par-dessus : ce qui tombe dedans disparaît)
    const wy = v.toScreen(0, sim.water)[1];
    if (wy < h + 20) {
      drawWater(ctx, theme, 0, wy, w, h - wy + 30, t, v.s);
      if (sim.rising) { ctx.fillStyle = `rgba(255,255,255,${.25 + .2 * Math.sin(t * 8)})`; ctx.fillRect(0, wy - 2, w, 3); }
      if (riseFlash > 0) { ctx.fillStyle = `rgba(255,255,255,${riseFlash * .3})`; ctx.fillRect(0, wy, w, h - wy); }
    }
    ctx.restore();
    // voitures hors écran (au-dessus) : flèche
    for (const car of sim.cars) {
      const p = car.body.getPosition();
      if (p.y - 1 < v.top) continue;
      const [sx] = v.toScreen(p.x, 0), x = clamp(sx, 24, w - 24), y = Math.abs(x - w / 2) < 80 ? 66 : 20;
      ctx.save(); ctx.translate(x, y); ctx.fillStyle = TEAM[car.team].col; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(11, 6); ctx.lineTo(-11, 6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    // boutons
    const first = round === 1 && !testMap;
    drawButtons(ctx, w, h, btnK, { pulse: first && state !== 'over' ? clock : 0, labels: first ? clamp(1 - (clock - 9) / .6, 0, 1) : 0, font: FONT });
    if (wipe) drawWipe(w, h);
  }

  function drawParts(c, layerName) {
    for (const p of parts) {
      const f = p.t / p.life;
      if (layerName === 'back') {
        if (p.k === 'smoke') {
          const r = p.r * (1 + f * 1.4);
          c.globalAlpha = 1 - f * f * f; c.fillStyle = f < .35 ? '#f6eff3' : '#e6dbe2'; c.strokeStyle = 'rgba(27,27,47,.55)'; c.lineWidth = .04;
          c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.fill(); c.stroke();
        } else if (p.k === 'dust') {
          c.globalAlpha = (1 - f) * .85; c.fillStyle = dustCol(); c.beginPath(); c.arc(p.x, p.y, p.r * (1 + f * 1.5), 0, 7); c.fill();
        }
        continue;
      }
      if (p.k === 'spark') {
        c.globalAlpha = 1 - f; c.strokeStyle = p.c; c.lineWidth = .07;
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .04, p.y - p.vy * .04); c.stroke();
      } else if (p.k === 'drop') {
        c.globalAlpha = 1 - f * f; c.fillStyle = p.c; c.strokeStyle = OUTLINE; c.lineWidth = .03;
        c.beginPath(); c.arc(p.x, p.y, p.r, 0, 7); c.fill(); c.stroke();
      } else if (p.k === 'bubble') {
        c.globalAlpha = .8; c.strokeStyle = '#fff'; c.lineWidth = .035; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 7); c.stroke();
      } else if (p.k === 'ring') {
        c.globalAlpha = 1 - f; c.strokeStyle = p.c; c.lineWidth = .1;
        const r = p.r0 + (p.r1 - p.r0) * ease(f);
        c.beginPath(); if (p.flat) c.ellipse(p.x, p.y, r, r * .3, 0, 0, 7); else c.arc(p.x, p.y, r, 0, 7); c.stroke();
      } else if (p.k === 'star') {
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot); const s = p.s * (.6 + f * .8); c.globalAlpha = 1 - f * f;
        c.beginPath(); for (let k = 0; k < 16; k++) { const r = (k % 2 ? .2 : .55) * s, a = k / 16 * Math.PI * 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath();
        c.fillStyle = '#fff4a8'; c.fill(); c.lineWidth = .06; c.strokeStyle = OUTLINE; c.stroke(); c.restore();
      }
    }
    c.globalAlpha = 1;
  }
  function drawBanner(w, h) {
    if (!banner) return;
    const t = banner.t, a = t < .25 ? t / .25 : t > 2.6 ? 1 - (t - 2.6) / .4 : 1;
    if (a <= 0) { banner = null; return; }
    const size = clamp(h * .07, 18, 34), y = clamp(h * .22, 64, 120) + (1 - ease(Math.min(1, t * 4))) * -20;
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.font = `900 ${size}px ${FONT}`;
    const title = banner.title.toUpperCase();
    ctx.lineWidth = size * .28; ctx.strokeStyle = OUTLINE; ctx.strokeText(title, w / 2, y);
    ctx.fillStyle = banner.water ? (theme.water || '#7be0ff') : '#fff'; ctx.fillText(title, w / 2, y);
    if (banner.sub) {
      ctx.font = `900 ${size * .5}px ${FONT}`; ctx.lineWidth = size * .18;
      ctx.strokeText(banner.sub, w / 2, y + size * .85); ctx.fillStyle = '#ffd23f'; ctx.fillText(banner.sub, w / 2, y + size * .85);
    }
    ctx.restore();
  }
  function drawWipe(w, h) {
    const t = wipe.t, R = Math.hypot(w, h) * .6;
    const k = t < .45 ? ease(t / .45) : 1 - ease((t - .55) / .5);
    if (k <= 0) return;
    ctx.save(); ctx.fillStyle = wipe.col;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, R * k, 0, 7); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 8; ctx.stroke();
    if (k > .6) {
      const size = clamp(h * .22, 40, 110), a = (k - .6) / .4;
      ctx.globalAlpha = a; ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      const items = [[String(score.red), COLORS.red, -size * .75], ['–', '#fff', 0], [String(score.blue), COLORS.blue, size * .75]];
      for (const [txt, c, dx] of items) {
        ctx.lineWidth = size * .22; ctx.strokeStyle = OUTLINE; ctx.strokeText(txt, w / 2 + dx, h / 2);
        ctx.fillStyle = txt === '–' ? '#fff' : (c === wipe.col ? '#fff' : c); ctx.fillText(txt, w / 2 + dx, h / 2);
      }
    }
    ctx.restore();
  }

  buildRound(false);
  intro(true);
  const dbg = location.hash.includes('cidebug');
  const perf = { step: 0, draw: 0, n: 0, max: 0 };
  const lp = dbg
    ? loop(dt => { const t0 = performance.now(); step(dt); perf.step += performance.now() - t0; },
      t => { const t0 = performance.now(); draw(t); const d = performance.now() - t0; perf.draw += d; perf.max = Math.max(perf.max, d); perf.n++; })
    : loop(step, draw);
  // accès de test (Playwright) : #cidebug dans l'URL
  if (dbg) window.__ci = {
    perf, score, get sim() { return sim; }, get state() { return state; }, get map() { return map; }, get theme() { return theme; }, get round() { return round; },
    load(m) { pool = [m]; lastMapKey = null; used.clear(); buildRound(false); go(); },
    ko(team, why = 'head') { const c = sim.cars.find(q => q.team === team); const p = sim.headPos(c); sim.kos.push({ car: c, why, x: p.x, y: p.y }); c.ko = { why }; },
  };

  return {
    destroy() {
      if (dead) return;
      dead = true;
      lp.stop(); zones.destroy(); remove(); probe.remove();
      for (const id of timers) clearTimeout(id); timers.clear();
      window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku);
      if (layer) { layer.width = layer.height = 0; layer = null; }
      sim = null;
      if (dbg && window.__ci) delete window.__ci;
    },
  };
}

function editor(host) {
  return createEditor(host, {
    gameId: 'crashit', newMap, baseMaps: BASE_MAPS, types: TYPES,
    settings: [
      { key: 'gravity', label: 'Gravité', options: GRAVITIES.map(g => ({ v: g.v, label: g.label })) },
      { key: 'water', label: 'Eau', options: WATERS.map(g => ({ v: g.v, label: g.label })) },
    ],
    view: (w, h) => makeView(w, h, undefined, false), draw: drawMapPreview,
    validate: validateMap,
    grid: .5, fine: .05, unit: 'm', axisX: 0, symmetryDefault: false,
    mirrorPairs: { car1: 'car2' },
    limits: { w: [.3, 26], h: [.3, 12] },
  });
}

export default { start, editor };
