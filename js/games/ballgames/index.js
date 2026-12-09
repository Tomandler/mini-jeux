// BALLGAMES PHYSICS — 2 contre 2, un seul bouton par équipe.
// Appui = les 2 joueurs de l'équipe sautent (s'ils ont un appui) en tournant vers l'arrière + coup de pied ;
// maintenir = jambe tendue. Rouge défend le but de gauche. Premier à 3 buts. Nouvelle map à chaque but.
import { createCanvas, loop } from '../../core/render.js';
import { createZones } from '../../core/input.js';
import { sfx } from '../../core/sound.js';
import * as A from '../../core/anim.js';
import * as TH from '../../core/themes.js';
import { userMaps } from '../../core/store.js';
import { createEditor } from '../../core/editor.js';
import { Vec2 } from '../../vendor/planck.mjs';
import { createSim } from './physics.js';
import { BASE_MAPS, newMap, prepareMap } from './maps.js';
import {
  makeView, setSafe, drawField, drawGoal, drawObject, drawBall, drawPlayer, drawShadow, worldTransform, drawMapPreview,
  COLORS, OUTLINE, BALLS, OUTFIT, TYPES, GOALS, GRAVITIES, HALF,
} from './common.js';

const WIN = 3;
const FONT = '"ui-rounded","SF Pro Rounded","Arial Rounded MT Bold","Nunito",system-ui,-apple-system,sans-serif';
const TEAM = { red: { name: 'ROUGE', col: COLORS.red, dark: COLORS.redDark }, blue: { name: 'BLEU', col: COLORS.blue, dark: COLORS.blueDark } };
const THEMES = TH.THEMES || [];
const themeById = id => (TH.themeById ? TH.themeById(id) : THEMES.find(t => t.id === id)) || THEMES[0];
const randomTheme = () => TH.randomTheme ? TH.randomTheme() : THEMES[(Math.random() * THEMES.length) | 0];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

function start(host) {
  const { stage } = host;
  const { ctx, fit, remove } = createCanvas(stage);
  let dead = false;
  const timers = new Set();
  const later = (ms, fn) => { const id = setTimeout(() => { timers.delete(id); if (!dead) fn(); }, ms); timers.add(id); return id; };

  // ----- Marges sûres (encoche / Dynamic Island) -----
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.append(probe);
  let lastSize = '';
  function readSafe(w, h) {
    const key = w + 'x' + h + stage.rotated; if (key === lastSize) return; lastSize = key;
    const cs = getComputedStyle(probe), px = k => parseFloat(cs[k]) || 0;
    const m = Math.max(...(stage.rotated ? [px('paddingTop'), px('paddingBottom')] : [px('paddingLeft'), px('paddingRight')])) * .8;
    setSafe(m * 2, m * 2); // bandes latérales ×2 (terrain raccourci)
  }

  // ----- Maps -----
  const testMap = host.opts && host.opts.map;
  let pool = [];
  try { pool = [...BASE_MAPS, ...(userMaps.list('ballgames') || [])]; } catch { pool = [...BASE_MAPS]; }
  let lastMapKey = null, lastThemeId = null;
  const usedMaps = new Set();
  function pickMap() {
    if (testMap) return prepareMap(testMap);
    // sac mélangé : pas deux fois la même map tant que toutes n'ont pas été jouées
    const key = m => m.id ?? m.name;
    let c = pool.filter(m => !usedMaps.has(key(m)) && key(m) !== lastMapKey);
    if (!c.length) { usedMaps.clear(); c = pool.filter(m => key(m) !== lastMapKey); }
    if (!c.length) c = pool;
    const m = c[(Math.random() * c.length) | 0];
    lastMapKey = key(m); usedMaps.add(lastMapKey);
    return prepareMap(m);
  }
  function pickTheme(map, first) {
    if (map.theme && map.theme !== 'random') return themeById(map.theme);
    if (first && host.theme) return host.theme;
    let t = randomTheme();
    for (let i = 0; i < 6 && THEMES.length > 1 && t.id === lastThemeId; i++) t = randomTheme();
    return t;
  }

  // ----- État -----
  const score = { red: 0, blue: 0 };
  host.setScore?.(0, 0);
  let sim, map, theme, vis, round = 0, state = 'intro', stateT = 0, scorer = null, timeScale = 1, clock = 0;
  let trail = [], parts = [], ballSq = { k: 0, a: 0 }, banner = null, wipe = null, shakeK = 0, lastView = null;
  const pressedOnce = { red: false, blue: false };
  let hintT = 0;

  function buildRound() {
    map = pickMap();
    theme = pickTheme(map, round === 0);
    // bandes hors zone d'affichage (encoche) : couleur ciel / terrain au lieu de blanc
    document.documentElement.style.background = `linear-gradient(${theme.sky[0]}, ${theme.sky[1]} 80%, ${theme.ground} 80%)`;
    lastThemeId = theme.id;
    sim = createSim(map);
    round++;
    trail = []; parts = []; ballSq = { k: 0, a: 0 };
    vis = sim.players.map((p, i) => {
      const a0 = p.torso.getAngle();
      return { armF: a0 + p.face * .25, vF: 0, armB: a0 - p.face * .2, vB: 0, blink: 1 + Math.random() * 3, blinkOn: 0, mood: null, moodT: 0, lieT: 0, celebT: Math.random() * .5, phase: i * 1.7 };
    });
    state = 'intro'; stateT = 0; timeScale = 1;
    banner = { title: map.name || 'Map perso', sub: round === 1 ? `PREMIER À ${WIN} BUTS` : 'MANCHE ' + round, t: 0 };
  }

  function go() {
    if (dead) return;
    state = 'play'; stateT = 0;
    sim.startBall();
    for (const id of ['red', 'blue']) if (zones.state[id]) sim.press(id);
  }

  function intro(first) {
    if (first && A.countdown) A.countdown(stage).then(() => { sfx('whistle', { vol: .8 }); go(); });
    else later(first ? 300 : 1000, () => { A.popText?.(stage, 'GO !', '#fff', 700); sfx('whistle', { vol: .8 }); go(); });
  }

  function onGoal(g) {
    state = 'goal'; stateT = 0; scorer = g.scorer;
    score[scorer]++;
    host.setScore?.(score.red, score.blue);
    sim.release('red'); sim.release('blue');
    g.ripple = 1;
    const col = TEAM[scorer].col;
    A.popText?.(stage, 'BUT !', col, 1300);
    sfx('goal', { pan: g.side }); sfx('crowd', { vol: .8 }); later(300, () => sfx('whistle', { vol: .6 }));
    A.flash?.(stage, col);
    if (lastView) { const bp = sim.ball.getPosition(), [sx, sy] = lastView.toScreen(bp.x, bp.y); A.impact ? A.impact(stage, sx, sy, { color: col, force: 1.3 }) : A.shake?.(stage, 1.5); }
    shakeK = 1;
    const s = g.geom.sensor, cx = (s.x0 + s.x1) / 2, cy = Math.min(s.y1, s.y0 + 1.5);
    for (let i = 0; i < 70; i++) {
      const ang = Math.PI / 2 + (Math.random() - .5) * 2.2 - g.side * .5;
      const sp = 5 + Math.random() * 9;
      parts.push({ k: 'conf', x: cx, y: cy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, a: Math.random() * 6, va: (Math.random() - .5) * 20,
        c: [col, '#fff', '#ffd23f', TEAM[scorer].dark][i % 4], life: 1.6 + Math.random(), t: 0, s: .12 + Math.random() * .1 });
    }
    sim.players.forEach((p, i) => { vis[i].mood = p.team === scorer ? 'happy' : 'sad'; vis[i].moodT = 4; });
    const win = score[scorer] >= WIN;
    later(win ? 1500 : 2300, () => win ? finish() : nextRound());
  }

  function finish() {
    state = 'over'; stateT = 0;
    A.confetti?.(stage, [TEAM[scorer].col, '#fff', '#ffd23f', TEAM[scorer].dark]);
    host.onWin?.(scorer);
  }

  function nextRound() {
    state = 'wipe'; stateT = 0;
    wipe = { col: TEAM[scorer].col, t: 0, swapped: false };
  }

  // ----- Entrées -----
  const zones = createZones(stage, [
    { id: 'red', hit: (x, y, W) => x < W / 2 },
    { id: 'blue', hit: (x, y, W) => x >= W / 2 },
  ]);
  const press = id => { if (state === 'play') { sim.press(id); if (!pressedOnce[id]) pressedOnce[id] = clock; } };
  const release = id => sim && sim.release(id);
  zones.onPress(press); zones.onRelease(release);
  const KEYS = { KeyA: 'red', KeyQ: 'red', ShiftLeft: 'red', KeyL: 'blue', KeyP: 'blue', ShiftRight: 'blue', Enter: 'blue' };
  const kd = e => { const id = KEYS[e.code]; if (id && !e.repeat) { e.preventDefault(); press(id); } };
  const ku = e => { const id = KEYS[e.code]; if (id) release(id); };
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);

  // ----- Effets -----
  const dust = (x, y, n, s = 1) => {
    for (let i = 0; i < n; i++) parts.push({ k: 'dust', x: x + (Math.random() - .5) * .5, y: y + .05, vx: (Math.random() - .5) * 3 * s, vy: Math.random() * 1.2 * s, r: .12 + Math.random() * .15, g: .3 + Math.random() * .3, life: .45 + Math.random() * .3, t: 0 });
  };
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  function playSound(e) {
    const pan = cl((e.x || 0) / 12, -1, 1);
    switch (e.type) {
      case 'kick': sfx('kick', { vol: cl(e.s / 18, .5, 1.1), pan }); break;
      case 'jump': sfx('jump', { vol: .55, pan, pitch: .9 + Math.random() * .2 }); break;
      case 'land': if (e.s > 2) sfx('land', { vol: cl(e.s / 16, .3, 1), pan }); break;
      case 'hit':
        if (e.other === 'goal') sfx('post', { vol: cl(e.s / 12, .35, 1), pan });
        else if (e.other === 'ground' || e.other === 'wall') { if (e.s > 3.5) sfx('bounce', { vol: cl(e.s / 14, .25, 1), pitch: cl(.45 / (BALLS[sim.ballKind]?.r || .45), .7, 1.6), pan }); }
        else if (e.other === 'player' && e.s > 3) sfx('bounce', { vol: cl(e.s / 20, .2, .6), pitch: 1.3, pan });
        break;
      case 'bump': sfx('bumper', { pan, pitch: .9 + Math.random() * .3 }); break;
      case 'tramp': sfx('tramp', { pan, vol: .9 }); break;
      case 'relaunch': sfx('swoosh', { vol: .5 }); break;
    }
  }
  function handleEvents() {
    for (const e of sim.events) {
      playSound(e);
      switch (e.type) {
        case 'land': dust(e.x, e.y, Math.min(9, 3 + e.s / 2), Math.min(1.6, e.s / 8)); break;
        case 'jump': dust(e.x, e.y, 3, .6); break;
        case 'hit': {
          const b = sim.ball.getPosition();
          ballSq = { k: Math.min(1, e.s / 14), a: Math.atan2(b.y - e.y, b.x - e.x) };
          if (e.s > 6 && e.other !== 'ground') parts.push({ k: 'star', x: e.x, y: e.y, s: Math.min(1.3, e.s / 13), life: .22, t: 0, rot: Math.random() });
          if (e.other === 'ground' && e.s > 7) dust(e.x, e.y, 3, .5);
          break;
        }
        case 'kick': parts.push({ k: 'ring', x: e.x, y: e.y, r0: .3, r1: 1.1, c: '#fff', life: .25, t: 0 }); break;
        case 'bump': parts.push({ k: 'ring', x: e.x, y: e.y, r0: .2, r1: 1, c: '#ff5d8f', life: .3, t: 0 }); break;
        case 'tramp': parts.push({ k: 'ring', x: e.x, y: e.y + .2, r0: .2, r1: 1.2, c: '#6dffb3', life: .3, t: 0 }); break;
        case 'relaunch':
          for (const [x, y] of [[e.x, e.y], [e.nx, e.ny]]) for (let i = 0; i < 8; i++) {
            const a = i / 8 * Math.PI * 2;
            parts.push({ k: 'dust', x, y, vx: Math.cos(a) * 2.5, vy: Math.sin(a) * 2.5, r: .2, g: 0, life: .5, t: 0 });
          }
          trail = [];
          break;
        case 'respawn': dust(e.x, e.y - 1, 6, 1); break;
      }
    }
    sim.events.length = 0;
  }

  // ----- Simulation -----
  function step(dt) {
    if (dead) return;
    clock += dt; stateT += dt;
    if (state === 'goal') timeScale = stateT < .85 ? .28 : Math.min(1, .28 + (stateT - .85) * 1.4);
    else timeScale = 1;
    const sdt = dt * timeScale;
    const SUB = 2;
    for (let i = 0; i < SUB; i++) {
      sim.step(sdt / SUB);
      if (state === 'play') { const g = sim.checkGoal(); if (g) { onGoal(g); } }
    }
    handleEvents();
    // effets
    for (const g of sim.goals) if (g.ripple > 0) g.ripple = Math.max(0, g.ripple - sdt * .9);
    for (const p of parts) {
      p.t += sdt;
      if (p.k === 'conf') { p.vy -= 14 * sdt; p.vx *= 1 - sdt * 1.5; p.vy *= 1 - sdt * 1.2; p.x += p.vx * sdt; p.y += p.vy * sdt; p.a += p.va * sdt; if (p.y < .05) { p.y = .05; p.vy = 0; p.vx *= .8; } }
      else if (p.k === 'dust') { p.x += p.vx * sdt; p.y += p.vy * sdt; p.vx *= 1 - sdt * 3; p.vy += p.g * sdt; }
    }
    parts = parts.filter(p => p.t < p.life);
    if (ballSq.k > 0) ballSq.k = Math.max(0, ballSq.k - sdt * 7);
    shakeK = Math.max(0, shakeK - dt * 2.5);
    // bonshommes : bras souples, clignements, humeurs, célébrations
    sim.players.forEach((p, i) => {
      const v = vis[i], a = p.torso.getAngle(), w = p.torso.getAngularVelocity(), vy = p.torso.getLinearVelocity().y, f = p.face;
      v.moodT = Math.max(0, v.moodT - sdt);
      let mood = v.moodT > 0 ? v.mood : null;
      const lying = p.grounded && Math.abs(wrap(a)) > 1.1;
      v.lieT = lying ? v.lieT + sdt : 0;
      if (!mood) mood = (!p.grounded && Math.abs(w) > 4) ? 'wow' : v.lieT > .7 ? 'dizzy' : null;
      v.cur = mood;
      v.blink -= sdt; if (v.blink < 0) { v.blinkOn = .12; v.blink = 2 + Math.random() * 3.5; } v.blinkOn = Math.max(0, v.blinkOn - sdt);
      let rf, rb;
      if (mood === 'happy') { rf = f * (2.25 + Math.sin(clock * 13 + v.phase) * .3); rb = -f * (2.2 + Math.sin(clock * 13 + v.phase + 1) * .3); }
      else if (!p.grounded) { const up = clamp(-vy * .1, -1, 1); rf = f * (1.3 + up * .9); rb = -f * (1.1 + up * .8); }
      else if (mood === 'sad') { rf = f * .05; rb = -f * .05; }
      else { rf = f * (.22 + Math.sin(clock * 2.2 + v.phase) * .06); rb = -f * (.18 + Math.sin(clock * 2.2 + v.phase + 1) * .06); }
      const spring = (cur, vel, tgt, k, c) => { vel += ((tgt - cur) * k - vel * c) * sdt; return [cur + vel * sdt, vel]; };
      [v.armF, v.vF] = spring(v.armF, v.vF, a + rf, 140, 11);
      [v.armB, v.vB] = spring(v.armB, v.vB, a + rb, 110, 9);
      // célébration : les vainqueurs sautillent
      if ((state === 'goal' || state === 'over') && p.team === scorer) { v.celebT -= sdt; if (v.celebT < 0) { sim.celebrate(p, 6 + Math.random() * 2); v.celebT = .55 + Math.random() * .3; } }
    });
    // transitions
    if (state === 'wipe') {
      wipe.t += dt;
      if (!wipe.swapped && wipe.t >= .45) { wipe.swapped = true; buildRound(); state = 'wipe'; intro(false); }
      if (wipe.t >= 1.05) { wipe = null; if (state === 'wipe') state = 'intro'; }
    }
    if (state === 'intro' && stateT > 6 && !sim.ballLive) go(); // filet de sécurité
    // traînée du ballon
    const b = sim.ball.getPosition();
    trail.push([b.x, b.y]); if (trail.length > 14) trail.shift();
    hintT += dt;
    if (banner) banner.t += dt;
  }

  // ----- Rendu -----
  function shadowAt(x, y) {
    let best = null;
    sim.world.rayCast(Vec2(x, y), Vec2(x, y - 30), (fix, pt, n, fr) => {
      const k = (fix.getUserData() || {}).kind;
      if (k === 'player' || k === 'ball' || fix.isSensor()) return -1;
      best = pt.y; return fr;
    });
    return best ?? 0;
  }
  function draw(t) {
    if (dead) return;
    const { w, h } = fit();
    readSafe(w, h);
    const v = makeView(w, h); lastView = v;
    ctx.save();
    if (shakeK > 0) ctx.translate((Math.random() - .5) * 10 * shakeK, (Math.random() - .5) * 8 * shakeK);
    drawField(ctx, theme, v, w, h, t);
    drawBanner(w, h); // titre de la map "dans le ciel", sous les joueurs et le ballon
    ctx.save(); worldTransform(ctx, v);
    // ombres
    const ball = sim.ball, bp = ball.getPosition(), B = BALLS[sim.ballKind];
    for (const p of sim.players) {
      const lp = p.leg.getPosition(), tp = p.torso.getPosition(), x = (lp.x + tp.x) / 2, low = Math.min(lp.y - .55, tp.y - .6);
      const gy = shadowAt(x, low); drawShadow(ctx, x, gy, low - gy, .55);
    }
    { const gy = shadowAt(bp.x, bp.y - B.r); drawShadow(ctx, bp.x, gy, bp.y - B.r - gy, B.r * 1.1); }
    // buts
    for (const g of sim.goals) drawGoal(ctx, g.o, sim.style, g.side, theme, { ripple: g.ripple, t });
    // obstacles
    for (const r of sim.objs) {
      const bpos = r.body.getPosition();
      drawObject(ctx, r.o, theme, { x: bpos.x, y: bpos.y, a: r.body.getAngle() }, { pulse: r.pulse, t, w: r.body.getAngularVelocity() });
    }
    // traînée
    if (trail.length > 2 && sim.ballLive) {
      const n = trail.length, vel = ball.getLinearVelocity(), sp = Math.hypot(vel.x, vel.y), k = clamp((sp - 4) / 10, 0, 1);
      if (k > 0) {
        ctx.lineCap = 'round';
        for (let i = 1; i < n; i++) {
          const f = i / n;
          ctx.strokeStyle = `rgba(255,255,255,${.55 * f * k})`; ctx.lineWidth = B.r * 1.8 * f;
          ctx.beginPath(); ctx.moveTo(trail[i - 1][0], trail[i - 1][1]); ctx.lineTo(trail[i][0], trail[i][1]); ctx.stroke();
        }
      }
    }
    // joueurs
    const outfit = OUTFIT[sim.style];
    sim.players.forEach((p, i) => {
      const tp = p.torso.getPosition(), lp = p.leg.getPosition(), V = vis[i];
      const look = [bp.x - tp.x, bp.y - (tp.y + .8)];
      drawPlayer(ctx, p.team, outfit, { x: tp.x, y: tp.y, a: p.torso.getAngle() }, { x: lp.x, y: lp.y, a: p.leg.getAngle() }, p.face,
        { look, mood: V.cur, blink: V.blinkOn > 0, armF: V.armF, armB: V.armB, num: String(p.num),
          stance: p.stance && { x: p.stance.getPosition().x, y: p.stance.getPosition().y, a: p.stance.getAngle() } });
    });
    // ballon
    drawBall(ctx, sim.ballKind, bp.x, bp.y, ball.getAngle(), ballSq);
    // particules
    for (const p of parts) {
      const f = p.t / p.life;
      if (p.k === 'dust') { ctx.fillStyle = `rgba(255,255,255,${.75 * (1 - f)})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + f * 1.4), 0, 7); ctx.fill(); }
      else if (p.k === 'ring') { ctx.strokeStyle = p.c; ctx.globalAlpha = 1 - f; ctx.lineWidth = .1; ctx.beginPath(); ctx.arc(p.x, p.y, p.r0 + (p.r1 - p.r0) * ease(f), 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
      else if (p.k === 'star') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); const s = p.s * (.6 + f * .8); ctx.globalAlpha = 1 - f * f;
        ctx.beginPath(); for (let k = 0; k < 16; k++) { const r = (k % 2 ? .18 : .5) * s, a = k / 16 * Math.PI * 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath();
        ctx.fillStyle = '#fff4a8'; ctx.fill(); ctx.lineWidth = .06; ctx.strokeStyle = OUTLINE; ctx.stroke(); ctx.restore();
      } else if (p.k === 'conf') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.globalAlpha = Math.min(1, (p.life - p.t) * 2); ctx.fillStyle = p.c; ctx.fillRect(-p.s, -p.s * .55, p.s * 2, p.s * 1.1); ctx.restore();
      }
    }
    ctx.restore();
    // ballon hors écran (au-dessus)
    const topY = bp.y - B.r;
    if (topY > v.top - .1) {
      const [sx] = v.toScreen(bp.x, 0), x = clamp(sx, 26, w - 26), dist = topY - v.top;
      const y = Math.abs(x - w / 2) < 90 ? 72 : 22, sc = clamp(1 - dist / 25, .45, 1);
      ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(11, -8); ctx.lineTo(-11, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.translate(0, 8); ctx.scale(15, -15); drawBall(ctx, sim.ballKind, 0, 0, ball.getAngle()); ctx.restore();
      ctx.restore();
    }
    ctx.restore();
    drawHints(w, h, v);
    if (wipe) drawWipe(w, h);
  }

  function pill(x, y, text, col, alpha, size) {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width, ph = size * 1.9, pw = tw + size * 3.6;
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - pw / 2, y - ph / 2, pw, ph, ph / 2) : ctx.rect(x - pw / 2, y - ph / 2, pw, ph); ctx.fill();
    ctx.fillStyle = col; ctx.fillText(text, x + size * .8, y + 1);
    // doigt qui tape
    const fx = x - pw / 2 + size * 1.4, k = (clock * 1.6) % 1;
    ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.globalAlpha = alpha * (1 - k);
    ctx.beginPath(); ctx.arc(fx, y, size * (.35 + k * .6), 0, 7); ctx.stroke();
    ctx.globalAlpha = alpha; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(fx, y, size * .3, 0, 7); ctx.fill();
    ctx.restore();
  }
  function drawHints(w, h, v) {
    if (testMap && round > 1) return;
    const size = clamp(h * .036, 12, 18), y = v.gy + (h - v.gy) * .42;
    for (const id of ['red', 'blue']) {
      const since = pressedOnce[id] ? clock - pressedOnce[id] : 0;
      let a = round === 1 ? 1 : 0;
      if (pressedOnce[id]) a = 1 - clamp((since - .6) / .5, 0, 1);
      if (hintT > 14) a = Math.min(a, 1 - clamp((hintT - 14) / .6, 0, 1));
      if (a <= 0) continue;
      const x = id === 'red' ? w * .25 : w * .75;
      pill(x, y, `${TEAM[id].name} : appuie ici`, TEAM[id].col, a * (.85 + Math.sin(clock * 4) * .08), size);
    }
  }
  function drawBanner(w, h) {
    if (!banner) return;
    const t = banner.t, a = t < .25 ? t / .25 : t > 2.6 ? 1 - (t - 2.6) / .4 : 1;
    if (a <= 0) { banner = null; return; }
    const size = clamp(h * .07, 18, 34), y = clamp(h * .2, 64, 110) + (1 - ease(Math.min(1, t * 4))) * -20;
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.font = `900 ${size}px ${FONT}`;
    ctx.lineWidth = size * .28; ctx.strokeStyle = OUTLINE; ctx.strokeText(banner.title.toUpperCase(), w / 2, y);
    ctx.fillStyle = '#fff'; ctx.fillText(banner.title.toUpperCase(), w / 2, y);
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
    if (k > .6) { // score au centre du rideau
      const size = clamp(h * .22, 40, 110), a = (k - .6) / .4;
      ctx.globalAlpha = a; ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      const parts_ = [[String(score.red), COLORS.red, -size * .75], ['–', '#fff', 0], [String(score.blue), COLORS.blue, size * .75]];
      for (const [txt, c, dx] of parts_) {
        ctx.lineWidth = size * .22; ctx.strokeStyle = OUTLINE; ctx.strokeText(txt, w / 2 + dx, h / 2);
        ctx.fillStyle = txt === '–' ? '#fff' : (c === wipe.col ? '#fff' : c); ctx.fillText(txt, w / 2 + dx, h / 2);
      }
    }
    ctx.restore();
  }

  buildRound();
  intro(true);
  const dbg = location.hash.includes('bgdebug');
  const perf = { step: 0, draw: 0, bg: 0, n: 0 };
  const lp = dbg ? loop(dt => { const t0 = performance.now(); step(dt); perf.step += performance.now() - t0; },
    t => { const t0 = performance.now(); draw(t); perf.draw += performance.now() - t0; perf.n++; }) : loop(step, draw);
  // accès de test (Playwright) : #bgdebug dans l'URL
  if (dbg) window.__bg = { perf, load(m) { pool = [m]; lastMapKey = null; usedMaps.clear(); buildRound(); go(); }, get sim() { return sim; }, get state() { return state; }, score, get map() { return map; }, onGoal: g => onGoal(g), get theme() { return theme; } };

  return {
    destroy() {
      if (dead) return;
      dead = true;
      lp.stop(); zones.destroy(); remove(); probe.remove(); document.documentElement.style.background = '';
      for (const id of timers) clearTimeout(id); timers.clear();
      window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku);
      sim = null;
    },
  };
}

// ----- Éditeur de maps (moteur générique js/core/editor.js) -----
const EDSV = s => `<svg viewBox="0 0 40 40" stroke="#1b1b2f" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${s}</svg>`;
const GOAL_IC = {
  cage: EDSV('<path d="M8 34 V8 H32" fill="none"/><path d="M10 10 H30 L30 34 H10Z" fill="#fff" opacity=".6"/><path d="M15 10 V34 M21 10 V34 M27 10 V34 M10 17 H31 M10 25 H31" stroke-width="1.6" opacity=".5"/>'),
  hoop: EDSV('<path d="M30 6 V34" fill="none"/><rect x="24" y="8" width="10" height="12" rx="2" fill="#fff"/><path d="M8 20 H26" stroke="#f47b20" stroke-width="3.5"/><path d="M10 20 L13 30 H21 L24 20" fill="none" stroke-width="2"/>'),
  posts: EDSV('<path d="M10 4 V22 H30 V4 M20 22 V36" fill="none" stroke="#ffd23f" stroke-width="4"/><path d="M10 4 V22 H30 V4 M20 22 V36" fill="none" stroke-width="1.2"/>'),
  beach: EDSV('<path d="M8 34 V8 L32 20 V34" fill="#fff" opacity=".7"/><path d="M8 34 V8 L32 20" fill="none"/><path d="M32 20 V34" stroke-dasharray="3 4"/>'),
};
const BALL_IC = k => { const b = BALLS[k]; return b.ellipse ? EDSV(`<ellipse cx="20" cy="20" rx="14" ry="10" fill="${b.fill}" transform="rotate(-25 20 20)"/>`)
  : EDSV(`<circle cx="20" cy="20" r="${Math.min(15, 6 + b.r * 13)}" fill="${b.fill}"/>`); };
// map valide : tout reste dans le terrain (sinon le jeu recale l'objet contre le mur)
function validate(map) {
  const out = [];
  map.objects.forEach((o, index) => {
    if (Math.abs(o.x) > HALF - .2 || o.y < -.5 || o.y > 16) out.push({ text: `« ${TYPES[o.type]?.label || o.type} » est hors du terrain`, index });
  });
  return out;
}
function editor(host) {
  return createEditor(host, {
    gameId: 'ballgames', newMap, baseMaps: BASE_MAPS, types: TYPES,
    grid: .5, unit: ' m', axisX: 0, limits: { w: [.3, 26], h: [.3, 18] },
    symmetryDefault: true, mirrorPairs: { goalL: 'goalR', r1: 'b1', r2: 'b2' },   // ballon : reste sur l'axe
    settings: [
      { key: 'goal', label: 'But', options: Object.entries(GOALS).map(([v, label]) => ({ v, label, icon: GOAL_IC[v] })) },
      { key: 'ball', label: 'Ballon', options: Object.entries(BALLS).map(([v, b]) => ({ v, label: b.label, icon: BALL_IC(v) })) },
      { key: 'gravity', label: 'Gravité', options: GRAVITIES.map(g => ({ v: g.v, label: g.label })) },
    ],
    view: makeView, draw: drawMapPreview, validate,
  });
}

export default { start, editor };
