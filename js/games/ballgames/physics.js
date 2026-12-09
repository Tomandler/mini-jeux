// Ballgames : monde physique (planck.js). Aucun accès DOM : testable en node.
import { World, Vec2, Box, Circle, Polygon, RevoluteJoint } from '../../vendor/planck.mjs';
import { HALF, CEIL, FEET, BALLS, DEFAULT_BALL, goalGeom, seesawStand, SEESAW_TILT } from './defs.js';

// Réglages (réglés avec la simulation headless)
export const TUNE = {
  G: 22,              // gravité de base (m/s²), multipliée par map.gravity
  JUMP_V: 10.8,       // vitesse verticale au saut
  JUMP_FWD: .3,       // poussée vers l'avant au saut (ancien : 1.4)
  JUMP_KEEP: .25,     // part de la vitesse horizontale conservée au saut (ancien : .4)
  HOMING: .3, ROAM: 3.5, // au-delà de ROAM m de sa place, les sauts ramènent le joueur vers sa zone
  SPIN: 6,          // rotation arrière au saut (rad/s) (ancien : 9)
  KICK_SPEED: 22,     // moteur de hanche pendant le coup de pied (rad/s)
  KICK_TORQUE: 240,
  KICK_MIN: .22,      // durée mini d'un coup de pied (un tap = un vrai coup)
  KICK_ANGLE: 2.2,    // amplitude max de la jambe
  HOLD_GAIN: 18, HOLD_TORQUE: 160,
  UP_KP: 70, UP_KD: 11, UP_MAX: 120, // couple de redressement au sol
  AIR_KD: 1.5,        // amortissement de la rotation en l'air (ancien : .6)
  AIR_KP: 2.5,          // rappel vers la verticale en l'air : on retombe sur les pieds (ancien : 0)
  BLOCK_DAMP: .6,     // le corps (tronc, tête, jambe d'appui) amortit le ballon qui le touche (ancien : 1 = rebond intact)
  HOME_V: 0, HOME_ACC: 7, HOME_DEAD: .9, // au sol, le joueur revient doucement vers sa place (ancien : 0 = rien)
  BUMP_V: 13, TRAMP_V: 17,
  BALL_MAX: 32, BODY_MAX: 26, SPIN_MAX: 24,
  JUMP_CD: .32, JUMP_BUFFER: .12,
  KICK_REACH: .32, KICK_BOOST: 5.5, KICK_GAIN: .7, KICK_MINV: 11, KICK_MAXV: 21, KICK_FWD: .6, KICK_UP: .55,
  ASSIST: { cage: 0, beach: 0, hoop: .85, posts: .85 }, AIM_NOISE: .3, KICK_SLOP: .35, KICK_BIAS: 2.5, BALL_DENSITY: 1,
  // Deux jambes distinctes : jambe d'appui (pivot, reste plantée) + jambe de frappe (moteur de hanche). false = ancien bonhomme à une jambe.
  stanceLeg: true,
  ST_LIM: .3,         // débattement de la hanche d'appui (rad)
  ST_GAIN: 14, ST_TORQUE: 420, // ressort/moteur qui ramène la jambe d'appui à la verticale
  // balancement : debout, le joueur vacille doucement d'avant en arrière ; le saut part du côté où il penche
  sway: true, swayAmp: .38, swayPeriod: 1.25, // amplitude (rad, ~10°) et période (s) ; chaque joueur est déphasé
  leanJump: 1.6,      // m/s ajoutés au saut quand il penche à fond vers l'avant (négatif = vers l'arrière)
  magnet: 0, magnetV: 1.8, // aimant doux vers le ballon (m/s² max, vitesse max induite m/s) ; 0 = désactivé ; moitié moins pour le joueur arrière
  ST_SHARE: .3,       // part du couple de redressement reçue par la jambe d'appui
  STUCK_T: 4.5, STUCK_D: .6, UNTOUCHED: 12,
};

// valeurs de l'ancien jeu : appliquées quand stanceLeg === false (retour arrière exact)
const LEGACY = { magnet: 0, sway: false, leanJump: 0, JUMP_FWD: 1.4, JUMP_KEEP: .4, SPIN: 9, AIR_KD: .6, AIR_KP: 0, BLOCK_DAMP: 1, HOME_V: 0, KICK_MINV: 12, KICK_MAXV: 22, KICK_BOOST: 7 };
const CAT_STATIC = 1, CAT_BALL = 2, CAT_PLAYER = 4, CAT_OBJ = 8;
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export function createSim(map, opts = {}) {
  const stanceOn = (opts.tune && opts.tune.stanceLeg !== undefined ? opts.tune.stanceLeg : TUNE.stanceLeg);
  const T = { ...TUNE, ...(stanceOn ? {} : LEGACY), ...(opts.tune || {}) };
  // paniers / poteaux (visée assistée) : on garde la frappe d'avant, déjà dure à placer
  if (stanceOn && (T.ASSIST[map.goal || 'cage'] || 0) > 0) Object.assign(T, { KICK_MINV: 12, KICK_MAXV: 22, KICK_BOOST: 7, BLOCK_DAMP: 1 }, opts.tune || {});
  const rand = opts.rand || Math.random;
  const gScale = map.gravity || 1;
  const world = new World({ gravity: Vec2(0, -T.G * gScale) });
  const style = map.goal || 'cage';
  const ballKind = BALLS[map.ball] ? map.ball : DEFAULT_BALL[style];
  const B = BALLS[ballKind];
  const events = [];
  const solid = { friction: .6, restitution: .15, filterCategoryBits: CAT_STATIC };
  // la gravité change la hauteur des sauts : on compense un peu pour garder le jeu jouable
  const jumpV = T.JUMP_V * Math.pow(gScale, .4);

  // ----- Terrain : sol, murs, plafond -----
  const arena = world.createBody();
  arena.createFixture(new Box(HALF + 10, 3, Vec2(0, -3), 0), { ...solid, friction: .9, userData: { kind: 'ground' } });
  arena.createFixture(new Box(2, CEIL / 2 + 4, Vec2(-HALF - 2, CEIL / 2), 0), { ...solid, userData: { kind: 'wall' } });
  arena.createFixture(new Box(2, CEIL / 2 + 4, Vec2(HALF + 2, CEIL / 2), 0), { ...solid, userData: { kind: 'wall' } });
  arena.createFixture(new Box(HALF + 4, 2, Vec2(0, CEIL + 2), 0), { ...solid, userData: { kind: 'wall' } });

  const bar = (body, x1, y1, x2, y2, th = .16, rest = .3, ud = { kind: 'goal' }) => {
    const len = Math.hypot(x2 - x1, y2 - y1) || .01;
    body.createFixture(new Box(len / 2 + th / 2, th / 2, Vec2((x1 + x2) / 2, (y1 + y2) / 2), Math.atan2(y2 - y1, x2 - x1)),
      { ...solid, restitution: rest, friction: .8, userData: ud });
  };

  // ----- Buts -----
  const goals = [];
  for (const o of map.objects) {
    if (o.type !== 'goalL' && o.type !== 'goalR') continue;
    const side = o.type === 'goalL' ? -1 : 1;
    const g = goalGeom(o, style, side);
    const body = world.createBody();
    // panneau de basket "mort" : le ballon qui le touche retombe dans le panier
    g.solids.forEach((s, i) => bar(body, ...s, style === 'hoop' && i === 0 ? .26 : .16, style === 'hoop' && i === 0 ? .05 : .3));
    if (g.rim) body.createFixture(new Circle(Vec2(g.rim[0], g.rim[1]), .09), { ...solid, restitution: .5, userData: { kind: 'rim' } });
    if (g.base) body.createFixture(new Polygon(g.base.map(([x, y]) => Vec2(x, y))), { ...solid, restitution: .3, friction: .4, userData: { kind: 'goal' } });
    goals.push({ o, side, geom: g, defender: side < 0 ? 'red' : 'blue', scorer: side < 0 ? 'blue' : 'red', body, ripple: 0 });
  }
  // cibles de l'aide à la visée (au-dessus du panier / entre les poteaux)
  const assist = T.ASSIST[style] || 0, aim = {};
  for (const g of goals) {
    const s = g.geom.sensor;
    aim[g.scorer] = { x: (s.x0 + s.x1) / 2, y: s.down ? s.y1 + .5 : style === 'posts' ? s.y1 + .4 : (s.y0 + s.y1) / 2 };
  }

  // ----- Obstacles -----
  const objs = [];
  for (const o of map.objects) {
    const a = o.a || 0;
    const rec = { o, type: o.type, pulse: 0 };
    switch (o.type) {
      case 'box': {
        rec.body = world.createBody({ position: Vec2(o.x, o.y), angle: a });
        rec.body.createFixture(new Box(o.w / 2, o.h / 2), { ...solid, userData: { kind: 'box' } });
        break;
      }
      case 'ramp': {
        rec.body = world.createBody({ position: Vec2(o.x, o.y), angle: a });
        rec.body.createFixture(new Polygon([Vec2(-o.w / 2, -o.h / 2), Vec2(o.w / 2, -o.h / 2), Vec2(o.w / 2, o.h / 2)]), { ...solid, friction: .4, userData: { kind: 'ramp' } });
        break;
      }
      case 'bumper': {
        rec.body = world.createBody({ position: Vec2(o.x, o.y) });
        rec.body.createFixture(new Circle(o.w / 2), { ...solid, restitution: .9, userData: { kind: 'bumper', rec } });
        break;
      }
      case 'tramp': {
        rec.body = world.createBody({ position: Vec2(o.x, o.y), angle: a });
        rec.body.createFixture(new Box(o.w / 2, .15, Vec2(0, .03), 0), { ...solid, restitution: .5, userData: { kind: 'tramp', rec } });
        // pieds
        rec.body.createFixture(new Box(.08, .3, Vec2(-o.w / 2 + .2, -.3), 0), { ...solid, userData: { kind: 'box' } });
        rec.body.createFixture(new Box(.08, .3, Vec2(o.w / 2 - .2, -.3), 0), { ...solid, userData: { kind: 'box' } });
        break;
      }
      case 'seesaw': {
        const stand = world.createBody({ position: Vec2(o.x, o.y) });
        stand.createFixture(new Polygon(seesawStand(o).map(([x, y]) => Vec2(x, y))), { ...solid, friction: .3, userData: { kind: 'box' } });
        rec.body = world.createBody({ type: 'dynamic', position: Vec2(o.x, o.y), angle: a, allowSleep: false, angularDamping: .6 });
        rec.body.createFixture(new Box(o.w / 2, .2), { density: .45, friction: .7, restitution: .1, filterCategoryBits: CAT_OBJ, userData: { kind: 'seesaw' } });
        rec.joint = world.createJoint(new RevoluteJoint({ enableLimit: true, lowerAngle: -SEESAW_TILT, upperAngle: SEESAW_TILT }, stand, rec.body, Vec2(o.x, o.y)));
        rec.stand = stand;
        break;
      }
      case 'spinner': {
        rec.body = world.createBody({ type: 'kinematic', position: Vec2(o.x, o.y), angle: a });
        rec.body.createFixture(new Box(o.w / 2, .17), { ...solid, friction: .3, restitution: .3, filterCategoryBits: CAT_OBJ, userData: { kind: 'spinner' } });
        rec.body.setAngularVelocity(o.v ?? (o.x > 0 ? 2.2 : -2.2));
        break;
      }
      default: continue;
    }
    objs.push(rec);
  }

  // ----- Ballon -----
  const ballSpawn = map.objects.find(o => o.type === 'ball') || { x: 0, y: 6 };
  const ball = world.createBody({ type: 'dynamic', position: Vec2(ballSpawn.x, ballSpawn.y), bullet: true, allowSleep: false,
    linearDamping: B.damp, angularDamping: .3 });
  const ballFix = { density: B.density * T.BALL_DENSITY, friction: .5, restitution: B.rest, filterCategoryBits: CAT_BALL, userData: { kind: 'ball' } };
  if (B.ellipse) {
    const [rx, ry] = B.ellipse, pts = [];
    for (let i = 0; i < 10; i++) { const t = i / 10 * Math.PI * 2; pts.push(Vec2(Math.cos(t) * rx, Math.sin(t) * ry)); }
    ball.createFixture(new Polygon(pts), ballFix);
  } else ball.createFixture(new Circle(B.r), ballFix);
  ball.setGravityScale(0); // en attente du coup d'envoi

  // ----- Joueurs -----
  const players = [];
  let gid = 1;
  for (const id of ['r1', 'r2', 'b1', 'b2']) {
    const o = map.objects.find(q => q.type === id) || { x: (id[0] === 'r' ? -1 : 1) * (id[1] === '1' ? 6 : 2.5), y: FEET };
    players.push(makePlayer(id[0] === 'r' ? 'red' : 'blue', +id[1], o.x, o.y, gid++));
  }

  function makePlayer(team, num, x, y, g) {
    const face = team === 'red' ? 1 : -1;
    if (T.stanceLeg) y += .18; // jambes allongées (×1,3) : on remonte le joueur pour que les pieds touchent le sol
    const fix = (d, f, ud) => ({ density: d, friction: f, restitution: .1, filterGroupIndex: -g, filterCategoryBits: CAT_PLAYER, userData: ud });
    const p = { team, num, face, home: { x, y }, grounded: false, wasGrounded: false, cd: 0, buffer: 0, kickT: 0, airT: 0, lowT: 0,
      kicking: false, phase: g * 2.4, lastY: y, vyPrev: 0, lastKick: -1 };
    p.torso = world.createBody({ type: 'dynamic', position: Vec2(x, y + .25), allowSleep: false, angularDamping: .2 });
    p.torso.createFixture(new Box(.3, .5), fix(1, .5, { kind: 'player', p, part: 'torso' }));
    p.torso.createFixture(new Circle(Vec2(0, .82), .38), fix(.8, .5, { kind: 'player', p, part: 'head' }));
    const lo = face > 0 ? -.3 : -T.KICK_ANGLE, hi = face > 0 ? T.KICK_ANGLE : .3;
    const hipJoint = (b, hx, l, u) => world.createJoint(new RevoluteJoint({ enableMotor: true, maxMotorTorque: T.HOLD_TORQUE, motorSpeed: 0, enableLimit: true, lowerAngle: l, upperAngle: u },
      p.torso, b, Vec2(hx, y - .23)));
    if (!T.stanceLeg) {
      p.leg = world.createBody({ type: 'dynamic', position: Vec2(x, y - .65), allowSleep: false, angularDamping: .2 });
      p.leg.createFixture(new Box(.17, .46, Vec2(0, -.02), 0), fix(1.5, .8, { kind: 'player', p, part: 'leg' }));
      p.leg.createFixture(new Box(.24, .1, Vec2(face * .06, -.46), 0), fix(2, 1.2, { kind: 'player', p, part: 'foot' }));
      p.hip = hipJoint(p.leg, x, lo, hi);
      p.bodies = [p.torso, p.leg];
      return p;
    }
    // jambe d'appui (derrière) : lourde, adhérente, hanche serrée ramenée à la verticale
    const sx = x - face * .09, kx = x + face * .09;
    p.stance = world.createBody({ type: 'dynamic', position: Vec2(sx, y - .83), allowSleep: false, angularDamping: .2 });
    p.stance.createFixture(new Box(.14, .6, Vec2(0, -.02), 0), fix(2.2, 1.2, { kind: 'player', p, part: 'stance' }));
    p.stance.createFixture(new Box(.22, .1, Vec2(face * .05, -.6), 0), fix(3, 1.8, { kind: 'player', p, part: 'stancefoot' }));
    p.stanceHip = hipJoint(p.stance, sx, -T.ST_LIM, T.ST_LIM);
    p.stanceHip.setMaxMotorTorque(T.ST_TORQUE);
    // jambe de frappe (devant) : moteur de hanche
    p.leg = world.createBody({ type: 'dynamic', position: Vec2(kx, y - .83), allowSleep: false, angularDamping: .2 });
    p.leg.createFixture(new Box(.14, .6, Vec2(0, -.02), 0), fix(1.3, .8, { kind: 'player', p, part: 'leg' }));
    p.leg.createFixture(new Box(.22, .1, Vec2(face * .06, -.6), 0), fix(2, 1.2, { kind: 'player', p, part: 'foot' }));
    p.hip = hipJoint(p.leg, kx, lo, hi);
    p.bodies = [p.torso, p.stance, p.leg];
    return p;
  }

  // ----- Contacts : rebonds spéciaux, impacts, coups de pied -----
  const queue = [];
  const udOf = f => f.getUserData() || {};
  world.on('begin-contact', c => {
    const fa = c.getFixtureA(), fb = c.getFixtureB(), ua = udOf(fa), ub = udOf(fb);
    for (const [u, v, fo] of [[ua, ub, fb], [ub, ua, fa]]) {
      if (u.kind === 'bumper' || u.kind === 'tramp') queue.push({ kind: u.kind, rec: u.rec, body: fo.getBody(), ud: v });
      if (u.kind === 'ball' && v.kind === 'player') {
        lastTouch = time;
        if ((v.part === 'leg' || v.part === 'foot') && v.p.kicking) queue.push({ kind: 'kick', p: v.p });
        else if (T.BLOCK_DAMP < 1) queue.push({ kind: 'block' });
      }
    }
  });
  world.on('post-solve', (c, imp) => {
    const ua = udOf(c.getFixtureA()), ub = udOf(c.getFixtureB());
    if (ua.kind !== 'ball' && ub.kind !== 'ball') return;
    const n = imp.normalImpulses[0] || 0, j = n / ball.getMass();
    if (j > 3.5) {
      const wm = c.getWorldManifold(null);
      const pt = wm && wm.points[0];
      if (pt) events.push({ type: 'hit', x: pt.x, y: pt.y, s: j, other: ua.kind === 'ball' ? ub.kind : ua.kind });
    }
  });

  const setPlayerVel = (p, vx, vy) => { for (const b of p.bodies) b.setLinearVelocity(Vec2(vx, vy)); };
  function applyQueue() {
    for (const q of queue) {
      if (q.kind === 'block') {
        // corps qui bloque : le ballon perd de la vitesse au contact (un défenseur bien placé arrête / dégage)
        if (time - lastBlock > .08) { lastBlock = time; const v = ball.getLinearVelocity(); ball.setLinearVelocity(Vec2(v.x * T.BLOCK_DAMP, v.y * T.BLOCK_DAMP)); }
        continue;
      }
      if (q.kind === 'kick') {
        // le ballon part dans le sens du pied (+ un peu vers l'avant et vers le haut) : frappe vive et lisible
        const p = q.p;
        if (time - p.lastKick < .15) continue;
        p.lastKick = time;
        const fp = p.leg.getWorldPoint(Vec2(p.face * .06, -.46)), fv = p.leg.getLinearVelocityFromWorldPoint(fp);
        const fs = Math.hypot(fv.x, fv.y) || 1;
        let dx = fv.x / fs * .7 + p.face * T.KICK_FWD, dy = fv.y / fs * .7 + T.KICK_UP; const k = Math.hypot(dx, dy) || 1; dx /= k; dy /= k;
        const sp = clamp(fs * T.KICK_GAIN + T.KICK_BOOST, T.KICK_MINV, T.KICK_MAXV);
        const v = ball.getLinearVelocity(), bp = ball.getPosition();
        let vx = v.x * .25 + dx * sp, vy = v.y * .25 + dy * sp;
        // aide à la visée (paniers, poteaux) : une frappe vers l'avant part en cloche vers la cible adverse
        const tg = aim[p.team];
        if (tg && assist > 0 && vx * p.face > 0 && (tg.x - bp.x) * p.face > 0) {
          const X = Math.abs(tg.x - bp.x), Y = tg.y - bp.y, g = T.G * gScale;
          if (X > .5 && X < 22) {
            // angle tel que le ballon REDESCENDE en passant par la cible (tanθ > 2Y/X)
            const th = clamp(Math.atan2(2 * Y, X) + .12, .75, 1.4), c = Math.cos(th);
            const den = 2 * c * c * (X * Math.tan(th) - Y);
            if (den > 0) {
              let s2 = Math.sqrt(g * X * X / den);
              s2 *= 1 + B.damp * (X / (s2 * c)) * .55; // compense le freinage de l'air
              s2 = Math.min(T.KICK_MAXV * 1.2, s2) * (1 + (rand() - .5) * T.AIM_NOISE);
              const th2 = th + (rand() - .5) * T.AIM_NOISE;
              const ax = Math.sign(tg.x - bp.x) * Math.cos(th2) * s2, ay = Math.sin(th2) * s2;
              const k = assist * clamp(1.3 - X / 14, .35, 1); // plus on est loin, moins l'aide est forte
              vx = vx * (1 - k) + ax * k; vy = vy * (1 - k) + ay * k;
            }
          }
        }
        // frappe un peu imprécise + légèrement aimantée vers le but adverse
        vx = vx * (1 + (rand() - .5) * T.KICK_SLOP) + p.face * T.KICK_BIAS; vy *= 1 + (rand() - .5) * T.KICK_SLOP;
        ball.setLinearVelocity(Vec2(vx, vy));
        events.push({ type: 'kick', p, x: bp.x, y: bp.y, s: sp, vx, vy, assisted: !!(tg && assist > 0 && vx * p.face > 0) });
        continue;
      }
      const rec = q.rec, body = q.body, ud = q.ud;
      const isPlayer = ud.kind === 'player', target = isPlayer ? ud.p.torso : body;
      if (!target || target.getType() !== 'dynamic') continue;
      const pos = target.getPosition(), v = target.getLinearVelocity();
      if (q.kind === 'bumper') {
        const c = rec.body.getPosition();
        let nx = pos.x - c.x, ny = pos.y - c.y; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
        const vn = v.x * nx + v.y * ny, sp = Math.max(T.BUMP_V, Math.abs(vn) * 1.05);
        const j = (rand() - .5) * 3; // un peu de hasard : pas de rebond infini à la verticale
        const vx = v.x - vn * nx + nx * sp - ny * j, vy = v.y - vn * ny + ny * sp + nx * j;
        if (isPlayer) setPlayerVel(ud.p, vx, vy); else body.setLinearVelocity(Vec2(vx, vy));
        rec.pulse = 1; events.push({ type: 'bump', x: c.x + nx * rec.o.w / 2, y: c.y + ny * rec.o.w / 2, rec });
      } else { // trampoline : rebond fort seulement sur le dessus
        const a = rec.body.getAngle(), ux = -Math.sin(a), uy = Math.cos(a), c = rec.body.getPosition();
        if ((pos.x - c.x) * ux + (pos.y - c.y) * uy < .1) continue;
        const vn = v.x * ux + v.y * uy;
        // joueurs : gros rebond garanti ; ballon : rebond vif mais qui s'amortit + petit écart (pas de rebond infini sur place)
        const sp = isPlayer ? Math.max(T.TRAMP_V * Math.pow(gScale, .35), -vn * .9) : Math.max(9 * Math.pow(gScale, .35), -vn * .85);
        const j = isPlayer ? 0 : (rand() - .5) * 4;
        const vx = v.x - vn * ux + ux * sp - uy * j, vy = v.y - vn * uy + uy * sp + ux * j;
        if (isPlayer) setPlayerVel(ud.p, vx, vy); else body.setLinearVelocity(Vec2(vx, vy));
        rec.pulse = 1; events.push({ type: 'tramp', x: pos.x, y: c.y, rec });
      }
    }
    queue.length = 0;
  }

  // ----- Contrôles -----
  const input = { red: false, blue: false };
  function press(team) {
    if (input[team]) return;
    input[team] = true;
    // saut + coup de pied ; si le joueur est en l'air, le saut part s'il retouche un appui dans les JUMP_BUFFER s
    for (const p of players) if (p.team === team) { p.kickT = T.KICK_MIN; p.buffer = T.JUMP_BUFFER; tryJump(p); }
  }
  function release(team) { input[team] = false; }

  function isGrounded(p) {
    for (const b of p.bodies) for (let ce = b.getContactList(); ce; ce = ce.next) {
      const c = ce.contact; if (!c.isTouching()) continue;
      const ou = udOf(c.getFixtureA().getBody() === b ? c.getFixtureB() : c.getFixtureA());
      if (ou.kind === 'ball' || ou.kind === 'player') continue; // pas de saut en appui sur un joueur (pas de double saut)
      return true;
    }
    return false;
  }
  function tryJump(p) {
    if (!p.grounded || p.cd > 0) return false;
    const a = p.torso.getAngle(), ux = -Math.sin(a), uy = Math.cos(a);
    let dx = ux * .35, dy = .65 + uy * .35; const k = Math.max(.6, Math.hypot(dx, dy)); dx /= k; dy = Math.max(dy / k, .55);
    const v = p.torso.getLinearVelocity();
    const off = p.home.x - p.torso.getPosition().x;
    const lean = T.leanJump ? clamp(-wrap(a) * p.face / T.swayAmp, -1.3, 1.3) * T.leanJump : 0; // + = penché vers l'avant
    const home = clamp(Math.sign(off) * Math.max(0, Math.abs(off) - T.ROAM) * T.HOMING, -1.6, 1.6);
    const vx = clamp(v.x * T.JUMP_KEEP + dx * jumpV * .5 + p.face * (T.JUMP_FWD + lean) + home, -9, 9), vy = dy * jumpV;
    for (const b of p.bodies) { b.setLinearVelocity(Vec2(vx, vy)); b.setAngularVelocity(p.face * T.SPIN); }
    p.cd = T.JUMP_CD; p.buffer = 0; p.airT = 0;
    events.push({ type: 'jump', p, x: p.leg.getPosition().x, y: p.leg.getPosition().y - .5 });
    return true;
  }

  // ----- Pas de simulation -----
  let time = 0, ballLive = false;
  const ballPrev = { x: ballSpawn.x, y: ballSpawn.y };
  const anchor = { x: 0, y: 0, t: 0 };
  let sampleT = 0, lastTouch = 0, lastBlock = -1;
  function step(dt) {
    time += dt;
    const bp0 = ball.getPosition(); ballPrev.x = bp0.x; ballPrev.y = bp0.y;
    for (const p of players) {
      p.grounded = isGrounded(p);
      p.cd = Math.max(0, p.cd - dt); p.kickT = Math.max(0, p.kickT - dt);
      if (p.buffer > 0) { p.buffer -= dt; if (p.grounded) tryJump(p); }
      p.kicking = input[p.team] || p.kickT > 0;
      // jambe : coup de pied / jambe tendue / retour
      if (p.kicking) { p.hip.setMaxMotorTorque(T.KICK_TORQUE); p.hip.setMotorSpeed(p.face * T.KICK_SPEED); }
      else { const ang = p.hip.getJointAngle(); p.hip.setMaxMotorTorque(T.HOLD_TORQUE); p.hip.setMotorSpeed(clamp(-ang * T.HOLD_GAIN, -14, 14)); }
      // appui : ressort qui ramène la jambe d'appui à la verticale (angle absolu) pendant que le tronc peut se pencher
      if (p.stance) p.stanceHip.setMotorSpeed(clamp(-wrap(p.stance.getAngle()) * T.ST_GAIN + p.torso.getAngularVelocity(), -9, 9));
      // redressement
      const a = wrap(p.torso.getAngle()), w = p.torso.getAngularVelocity();
      if (p.grounded && p.cd <= .12) {
        const I = p.torso.getInertia() + p.leg.getInertia() + (p.stance ? p.stance.getInertia() : 0) + 1.2;
        // cible : debout = vacillement pendulaire (inclinaison avant/arrière), sinon verticale
        let aT = 0, wT = 0;
        if (T.sway && p.stance) { const om = 2 * Math.PI / T.swayPeriod, ph = om * time + p.phase; aT = -p.face * T.swayAmp * Math.sin(ph); wT = -p.face * T.swayAmp * om * Math.cos(ph); }
        const tq = clamp(I * (-T.UP_KP * (a - aT) - T.UP_KD * (w - wT)), -T.UP_MAX, T.UP_MAX);
        if (p.stance) { p.torso.applyTorque(tq * (1 - T.ST_SHARE - .1), true); p.stance.applyTorque(tq * T.ST_SHARE, true); p.leg.applyTorque(tq * .1, true); }
        else { p.torso.applyTorque(tq * .75, true); p.leg.applyTorque(tq * .25, true); }
      } else if (!p.grounded) {
        if (T.AIR_KP) { const I = p.torso.getInertia() + p.leg.getInertia() + (p.stance ? p.stance.getInertia() : 0); p.torso.applyTorque(clamp(I * (-T.AIR_KP * a - T.AIR_KD * w), -60, 60), true); }
        else p.torso.applyTorque(-w * T.AIR_KD, true);
      }
      // aimant : légère attirance horizontale vers le ballon (au sol comme en l'air), plafonnée
      if (T.magnet && ballLive) {
        const dx = bp0.x - p.torso.getPosition().x, ad = Math.abs(dx) - .6;
        if (ad > 0) {
          const k = p.num === 1 ? .5 : 1, vx = p.torso.getLinearVelocity().x, sg = Math.sign(dx);
          if (vx * sg < T.magnetV * k) { const dv = T.magnet * k * Math.min(1, ad / 2) * dt; for (const b of p.bodies) { const q = b.getLinearVelocity(); b.setLinearVelocity(Vec2(q.x + sg * dv, q.y)); } }
        }
      }
      // retour tranquille vers sa place, au sol seulement (surtout utile au joueur arrière qui a dérivé)
      if (T.HOME_V && p.grounded && p.cd <= .12) {
        const off = p.home.x - p.torso.getPosition().x, ov = Math.abs(off) - T.HOME_DEAD;
        if (ov > 0) {
          const tv = Math.sign(off) * Math.min(T.HOME_V, ov * 1.5), vx = p.torso.getLinearVelocity().x;
          if ((tv - vx) * Math.sign(off) > 0) { const dv = clamp(tv - vx, -T.HOME_ACC * dt, T.HOME_ACC * dt); for (const b of p.bodies) { const q = b.getLinearVelocity(); b.setLinearVelocity(Vec2(q.x + dv, q.y)); } }
        }
      }
      p.airT = p.grounded ? 0 : p.airT + dt;
      p.vyPrev = p.torso.getLinearVelocity().y;
      p.wasGrounded = p.grounded;
    }
    world.step(dt, 8, 3);
    // portée du coup de pied : la jambe qui balaie frappe le ballon s'il passe tout près (pas besoin d'un contact au pixel près)
    if (ballLive) {
      const bp = ball.getPosition(), bv = ball.getLinearVelocity(), reach = B.r + T.KICK_REACH;
      for (const p of players) {
        if (!p.kicking || time - p.lastKick < .25) continue;
        const h = p.leg.getWorldPoint(Vec2(0, .4)), f = p.leg.getWorldPoint(Vec2(p.face * .06, -.5));
        const ex = f.x - h.x, ey = f.y - h.y, L2 = ex * ex + ey * ey;
        const u = clamp(((bp.x - h.x) * ex + (bp.y - h.y) * ey) / L2, 0, 1), cx = h.x + ex * u, cy = h.y + ey * u;
        const dx = bp.x - cx, dy = bp.y - cy, d = Math.hypot(dx, dy);
        if (d > reach || u < .35) continue;
        const pv = p.leg.getLinearVelocityFromWorldPoint(Vec2(cx, cy));
        if (((pv.x - bv.x) * dx + (pv.y - bv.y) * dy) / (d || 1) < 1.5) continue; // la jambe doit aller vers le ballon
        queue.push({ kind: 'kick', p });
      }
    }
    applyQueue();
    // atterrissages (poussière)
    for (const p of players) {
      const g = isGrounded(p);
      if (g && !p.wasGrounded && p.vyPrev < -5) {
        // point le plus bas (pied ou tête) = là où ça touche
        const foot = p.leg.getWorldPoint(Vec2(0, -.55)), head = p.torso.getWorldPoint(Vec2(0, .82));
        const q = foot.y < head.y - .38 ? foot : { x: head.x, y: head.y - .38 };
        events.push({ type: 'land', p, x: q.x, y: q.y, s: -p.vyPrev });
      }
    }
    clampAll();
    for (const r of objs) if (r.pulse > 0) r.pulse = Math.max(0, r.pulse - dt * 4);
    // ballon coincé ? (immobile loin des joueurs, immobile longtemps, ou plus touché depuis longtemps)
    if (ballLive && time - sampleT >= .1) {
      sampleT = time;
      const p = ball.getPosition();
      if (Math.hypot(p.x - anchor.x, p.y - anchor.y) > T.STUCK_D) { anchor.x = p.x; anchor.y = p.y; anchor.t = time; }
      const still = time - anchor.t;
      let near = false;
      for (const q of players) { const t = q.torso.getPosition(); if (Math.hypot(t.x - p.x, t.y - p.y) < 3) near = true; }
      if ((still > T.STUCK_T && !near) || still > T.STUCK_T * 2 || time - lastTouch > T.UNTOUCHED) relaunch();
    }
    // ballon sorti au-dessus d'une cage : remis au milieu
    if (style === 'cage' || style === 'beach') {
      const bq = ball.getPosition();
      for (const g of goals) { const o = g.o; if (Math.abs(bq.x - o.x) < o.w / 2 + .2 && bq.y > o.y + o.h / 2 + .3) { relaunch(); break; } }
    }
  }

  function clampAll() {
    const chk = (b, max) => {
      const v = b.getLinearVelocity(), s = Math.hypot(v.x, v.y);
      if (!isFinite(s)) return false;
      if (s > max) b.setLinearVelocity(Vec2(v.x / s * max, v.y / s * max));
      const w = b.getAngularVelocity(); if (Math.abs(w) > T.SPIN_MAX) b.setAngularVelocity(Math.sign(w) * T.SPIN_MAX);
      const p = b.getPosition();
      return isFinite(p.x) && isFinite(p.y) && Math.abs(p.x) < HALF + .5 && p.y > -1 && p.y < CEIL + .5;
    };
    if (!chk(ball, T.BALL_MAX)) relaunch();
    for (const p of players) {
      let ok = true; for (const b of p.bodies) ok = chk(b, T.BODY_MAX) && ok;
      if (!ok) respawn(p);
    }
  }

  function respawn(p) {
    const { x, y } = p.home;
    const f = p.stance ? p.face * .09 : 0;
    p.torso.setTransform(Vec2(x, y + .25), 0); p.leg.setTransform(Vec2(x + f, y - .65), 0);
    if (p.stance) p.stance.setTransform(Vec2(x - f, y - .65), 0);
    for (const b of p.bodies) { b.setLinearVelocity(Vec2(0, 0)); b.setAngularVelocity(0); }
    events.push({ type: 'respawn', p, x, y });
  }

  const kickoff = () => ball.setLinearVelocity(Vec2((rand() < .5 ? -1 : 1) * (2 + rand() * 1.5), 0));
  kickoff(); // coup d'envoi : le ballon part un peu vers un camp au hasard
  function relaunch(x = ballSpawn.x, y = Math.max(ballSpawn.y, 6)) {
    const o = ball.getPosition();
    events.push({ type: 'relaunch', x: isFinite(o.x) ? o.x : x, y: isFinite(o.y) ? o.y : y, nx: x, ny: y });
    ball.setTransform(Vec2(x, y), 0); kickoff(); ball.setAngularVelocity(0);
    ballPrev.x = x; ballPrev.y = y; anchor.x = x; anchor.y = y; anchor.t = time; lastTouch = time;
  }

  function startBall() { ballLive = true; ball.setGravityScale(1); ball.setAwake(true); anchor.t = time; lastTouch = time; }

  // But marqué ? -> { scorer, goal } ou null
  function checkGoal() {
    if (!ballLive) return null;
    const p = ball.getPosition();
    for (const g of goals) {
      const s = g.geom.sensor;
      if (s.down) {
        const cross = (a, b) => { const t = (a.y - s.y1) / (a.y - b.y), xi = a.x + (b.x - a.x) * t; return xi >= s.x0 - .05 && xi <= s.x1 + .05; };
        // passé par en dessous (à travers le filet) : ne compte pas tant qu'il n'est pas ressorti par le haut
        if (ballPrev.y < s.y1 && p.y >= s.y1 && cross(ballPrev, p)) g.below = true;
        if (g.below && (p.y > s.y1 + 1.2 || p.x < s.x0 - .6 || p.x > s.x1 + .6 || p.y < s.y0 - .5)) g.below = false;
        if (ballPrev.y >= s.y1 && p.y < s.y1 && cross(ballPrev, p)) { if (g.below) g.below = false; else return g; }
      } else if (p.x >= s.x0 && p.x <= s.x1 && p.y >= s.y0 && p.y <= s.y1) return g;
    }
    return null;
  }

  return {
    world, map, style, ballKind, ball, players, objs, goals, events, input, T, gScale,
    get time() { return time; }, get ballLive() { return ballLive; }, ballPrev,
    press, release, step, checkGoal, startBall, relaunch, respawn,
    stopBall() { ballLive = false; },
    setPlayerVel, wrap,
    celebrate(p, v = 7) { if (p.grounded && p.cd <= 0) { for (const b of p.bodies) { const q = b.getLinearVelocity(); b.setLinearVelocity(Vec2(q.x * .5, v)); } p.cd = .5; } },
  };
}
