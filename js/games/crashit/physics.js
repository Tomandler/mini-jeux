// Crash It : monde physique (planck.js). Aucun accès DOM : testable en node.
// Une voiture = châssis (coque + buste + TÊTE) + 2 roues sur WheelJoint (suspension + moteur).
// Perdu quand la tête touche autre chose que sa propre voiture, ou quand la voiture tombe dans l'eau.
import { World, Vec2, Box, Circle, Polygon, Chain, RevoluteJoint, WheelJoint } from '../../vendor/planck.mjs';
import { CAR, outline, platformPoly, rampPoly, SEESAW_T, SEESAW_TILT } from './defs.js';

// Réglages (réglés avec la simulation headless)
export const TUNE = {
  G: 20,                 // gravité de base (m/s²), multipliée par map.gravity
  SPEED: 31, REV: .75,   // vitesse moteur des roues (rad/s) ; marche arrière = 75 %
  TQ_REAR: 13, TQ_FRONT: 1.8, // couple moteur : propulsion surtout arrière (wheelies)
  IDLE_TQ: 3, COAST_TQ: .6, // frein moteur quand on ne touche à rien : fort à l'arrêt (tient dans les pentes), léger en roulant
  BRAKE_TQ: 6,           // les 2 boutons à la fois = frein
  LAUNCH: 34, LAUNCH_MAX: .25, // coup de cabrage au démarrage (s'éteint avec la vitesse et au-delà de ~20° de cabrage)
  HZ: 5, DAMP: .7,       // suspension
  AIR_W: 5, AIR_K: 9, AIR_MAX: 20, AIR_DELAY: .25, // rotation en l'air : vitesse visée (rad/s), gain, accél. max (rad/s²), délai (s)
  SIDE_MAX: 46,          // idem quand la voiture est couchée (il faut soulever son poids)
  TIRE_F: 2.0, HULL_F: .35, GROUND_F: .9,
  CAR_DENS: 1, WHEEL_DENS: .9,
  BUMP_V: 11,
  STALL_T: 20, RISE_V0: .22, RISE_A: .06, RISE_MAX: 1.2, // anti-blocage : l'eau monte
  MAX_V: 34, MAX_W: 20,
  SEG: .45,              // longueur des segments des arènes (physique)
  ITER_V: 8, ITER_P: 3,
};

const CAT_STATIC = 1, CAT_CAR = 2, CAT_OBJ = 4;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

export function createSim(map, opts = {}) {
  const T = { ...TUNE, ...(opts.tune || {}) };
  const rand = opts.rand || Math.random;
  const gScale = map.gravity || 1;
  // pas de collision continue : à 120 Hz rien ne parcourt plus de 0,3 m par pas (rayon d'une roue) -> bien moins cher
  const world = new World({ gravity: Vec2(0, -T.G * gScale), continuousPhysics: !!opts.ccd });
  const events = [];   // effets (impacts, atterrissages, rebonds…) consommés par le jeu
  const kos = [];      // têtes touchées / plongeons : { car, why, x, y, other }
  const solid = { friction: T.GROUND_F, restitution: .05, filterCategoryBits: CAT_STATIC };
  const ud = f => f.getUserData() || {};
  let water = +map.water || 0, rising = false, riseV = 0, playT = 0, time = 0, live = false;

  // ----- Arènes : terrains pleins et grottes (chaînes fermées, collisions lisses) -----
  const ground = world.createBody();
  for (const o of map.objects) {
    if (o.type !== 'terrain' && o.type !== 'cave') continue;
    const P = outline(o, T.SEG);
    if (P.length < 3) continue;
    ground.createFixture(new Chain(P.map(([x, y]) => Vec2(x, y)), true), { ...solid, userData: { kind: o.type } });
  }

  // ----- Obstacles -----
  const objs = [];
  for (const o of map.objects) {
    const a = o.a || 0, rec = { o, type: o.type, pulse: 0 };
    switch (o.type) {
      case 'platform':
        rec.body = world.createBody({ position: Vec2(o.x, o.y), angle: a });
        rec.body.createFixture(new Polygon(platformPoly(o).map(([x, y]) => Vec2(x, y))), { ...solid, userData: { kind: 'platform' } });
        break;
      case 'ramp':
        rec.body = world.createBody({ position: Vec2(o.x, o.y), angle: a });
        rec.body.createFixture(new Polygon(rampPoly(o).map(([x, y]) => Vec2(x, y))), { ...solid, userData: { kind: 'ramp' } });
        break;
      case 'bumper':
        rec.body = world.createBody({ position: Vec2(o.x, o.y) });
        rec.body.createFixture(new Circle(o.w / 2), { ...solid, restitution: .6, userData: { kind: 'bumper', rec } });
        break;
      case 'box':
        rec.body = world.createBody({ type: 'dynamic', position: Vec2(o.x, o.y), angle: a, angularDamping: .2 });
        rec.body.createFixture(new Box(o.w / 2, o.h / 2), { density: .35, friction: .6, restitution: .05, filterCategoryBits: CAT_OBJ, userData: { kind: 'box' } });
        break;
      case 'seesaw': {
        const pin = world.createBody({ position: Vec2(o.x, o.y) });
        rec.body = world.createBody({ type: 'dynamic', position: Vec2(o.x, o.y), angle: a, allowSleep: false, angularDamping: .4 });
        rec.body.createFixture(new Box(o.w / 2, SEESAW_T / 2), { density: .5, friction: .9, restitution: .02, filterCategoryBits: CAT_OBJ, userData: { kind: 'seesaw' } });
        const tilt = isFinite(o.tilt) ? clamp(+o.tilt, 0, 1.2) : SEESAW_TILT;
        rec.joint = world.createJoint(new RevoluteJoint({ enableLimit: true, lowerAngle: -tilt, upperAngle: tilt }, pin, rec.body, Vec2(o.x, o.y)));
        rec.pin = pin;
        break;
      }
      case 'spinner':
        rec.body = world.createBody({ type: 'kinematic', position: Vec2(o.x, o.y), angle: a });
        rec.body.createFixture(new Box(o.w / 2, .2), { ...solid, friction: .5, restitution: .2, filterCategoryBits: CAT_OBJ, userData: { kind: 'spinner' } });
        rec.body.setAngularVelocity(isFinite(o.v) ? o.v : (o.x > 0 ? 1.4 : -1.4));
        break;
      default: continue;
    }
    objs.push(rec);
  }

  // ----- Voitures -----
  const cars = [];
  const spawnOf = (type, i) => map.objects.find(o => o.type === type) || { x: i ? 8 : -8, y: 6, a: 0 };
  cars.push(makeCar('red', spawnOf('car1', 0), 1));
  cars.push(makeCar('blue', spawnOf('car2', 1), 2));
  cars[0].foe = cars[1]; cars[1].foe = cars[0];

  function makeCar(team, o, gid) {
    const f = team === 'red' ? 1 : -1;
    const car = { team, face: f, spawn: { x: o.x, y: o.y, a: o.a || 0 }, in: { fwd: false, back: false }, dir: 0,
      down: [false, false], hullDown: false, airT: 0, sideT: 0, ko: null, lastHit: -1, wasAir: false, vyPrev: 0, flips: 0, lastA: o.a || 0, spin: 0 };
    const fix = (d, fr, data, rest = .04) => ({ density: d, friction: fr, restitution: rest, filterGroupIndex: -gid, filterCategoryBits: CAT_CAR, userData: { ...data, car } });
    const body = world.createBody({ type: 'dynamic', position: Vec2(o.x, o.y), angle: o.a || 0, allowSleep: false, angularDamping: .05 });
    body.createFixture(new Polygon(CAR.hull.map(([x, y]) => Vec2(x * f, y))), fix(T.CAR_DENS, T.HULL_F, { kind: 'hull' }));
    body.createFixture(new Box(CAR.torso.hw, CAR.torso.hh, Vec2(CAR.torso.x * f, CAR.torso.y), 0), fix(.5, .3, { kind: 'torso' }));
    car.headFix = body.createFixture(new Circle(Vec2(CAR.head.x * f, CAR.head.y), CAR.head.r), fix(.5, .3, { kind: 'head' }, .3));
    car.body = body;
    car.wheels = []; car.joints = [];
    for (const side of [-1, 1]) { // -1 = arrière, +1 = avant
      const wp = body.getWorldPoint(Vec2(side * f * CAR.wheelX, CAR.wheelY));
      const w = world.createBody({ type: 'dynamic', position: wp, allowSleep: false, angularDamping: .05 });
      w.createFixture(new Circle(CAR.wheelR), fix(T.WHEEL_DENS, T.TIRE_F, { kind: 'wheel', side }, .02));
      const j = world.createJoint(new WheelJoint({ enableMotor: true, motorSpeed: 0, maxMotorTorque: T.IDLE_TQ, frequencyHz: T.HZ, dampingRatio: T.DAMP },
        body, w, wp, body.getWorldVector(Vec2(0, 1))));
      car.wheels.push(w); car.joints.push(j);
    }
    car.bodies = [body, ...car.wheels];
    car.mass = car.bodies.reduce((m, b) => m + b.getMass(), 0);
    return car;
  }

  // ----- Contacts -----
  const queue = [];
  world.on('begin-contact', c => {
    const fa = c.getFixtureA(), fb = c.getFixtureB(), ua = ud(fa), ub = ud(fb);
    for (const [u, v, fo] of [[ua, ub, fb], [ub, ua, fa]]) {
      if (u.kind === 'bumper') queue.push({ rec: u.rec, body: fo.getBody(), v });
    }
    if (ua.kind === 'head' && ub.kind === 'head') {
      const wm = c.getWorldManifold(null), pt = wm && wm.points[0];
      if (pt) events.push({ type: 'bonk', x: pt.x, y: pt.y, cars: [ua.car, ub.car] });
    }
  });
  world.on('post-solve', (c, imp) => {
    const ua = ud(c.getFixtureA()), ub = ud(c.getFixtureB());
    const car = ua.car || ub.car;
    if (!car) return;
    const n = Math.max(imp.normalImpulses[0] || 0, imp.normalImpulses[1] || 0), j = n / car.mass;
    if (j < 2.2 || time - car.lastHit < .12) return;
    const wm = c.getWorldManifold(null), pt = wm && wm.points[0];
    if (!pt) return;
    car.lastHit = time;
    const other = ua.car === car ? ub : ua;
    const part = (ua.car === car ? ua : ub).kind;
    events.push({ type: 'hit', car, x: pt.x, y: pt.y, s: j, part, other: other.kind, carHit: !!other.car && other.car !== car });
  });

  function applyQueue() {
    for (const q of queue) {
      const rec = q.rec, body = q.body;
      if (!body || body.getType() !== 'dynamic') continue;
      const c = rec.body.getPosition(), p = body.getPosition();
      let nx = p.x - c.x, ny = p.y - c.y; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
      const targets = q.v.car ? q.v.car.bodies : [body];
      for (const b of targets) {
        const v = b.getLinearVelocity(), vn = v.x * nx + v.y * ny, sp = Math.max(T.BUMP_V, Math.abs(vn));
        b.setLinearVelocity(Vec2(v.x + (sp - vn) * nx, v.y + (sp - vn) * ny));
      }
      if (q.v.car) q.v.car.body.setAngularVelocity(q.v.car.body.getAngularVelocity() + (rand() - .5) * 3);
      rec.pulse = 1; events.push({ type: 'bump', x: c.x + nx * rec.o.w / 2, y: c.y + ny * rec.o.w / 2, rec });
    }
    queue.length = 0;
  }

  // ----- Contrôles -----
  function setInput(team, fwd, back) {
    const car = cars.find(c => c.team === team);
    if (car) { car.in.fwd = !!fwd; car.in.back = !!back; }
  }
  // contact « solide » d'un corps (hors sa propre voiture) -> { x, y, nx, ny } ou null
  function touching(b, onlyFix, skip) {
    for (let ce = b.getContactList(); ce; ce = ce.next) {
      const c = ce.contact;
      if (!c.isTouching()) continue;
      const fa = c.getFixtureA(), fb = c.getFixtureB();
      if (onlyFix && fa !== onlyFix && fb !== onlyFix) continue;
      const mine = onlyFix ? onlyFix : fa.getBody() === b ? fa : fb, other = mine === fa ? fb : fa;
      if (skip && skip(ud(other))) continue;
      return { c, mine, other };
    }
    return null;
  }

  function control(car, dt) {
    const { body, joints } = car;
    const dir = !live || car.ko ? 0 : car.in.fwd && !car.in.back ? 1 : car.in.back && !car.in.fwd ? -1 : 0;
    const brake = live && !car.ko && car.in.fwd && car.in.back;
    car.dir = dir;
    // roues : avancer = rouler vers l'avant de la voiture (sens horaire si elle regarde à droite)
    joints.forEach((j, i) => {
      if (dir) { j.setMotorSpeed(-car.face * dir * T.SPEED * (dir < 0 ? T.REV : 1)); j.setMaxMotorTorque(i === 0 ? T.TQ_REAR : T.TQ_FRONT); }
      else {
        const k = clamp((Math.abs(car.wheels[i].getAngularVelocity()) - 4) / 10, 0, 1);
        j.setMotorSpeed(0); j.setMaxMotorTorque(brake ? T.BRAKE_TQ : T.IDLE_TQ + (T.COAST_TQ - T.IDLE_TQ) * k);
      }
    });
    car.down[0] = !!touching(car.wheels[0]); car.down[1] = !!touching(car.wheels[1]);
    car.hullDown = !!touching(body);
    const anyDown = car.down[0] || car.down[1];
    car.airT = anyDown ? 0 : car.airT + dt;
    const a = wrap(body.getAngle()), w = body.getAngularVelocity();
    const I = body.getInertia() + car.wheels.reduce((s, wb) => { const d = wb.getPosition().clone().sub(body.getWorldCenter()); return s + wb.getMass() * d.lengthSquared() + wb.getInertia(); }, 0);
    // couchée sur le flanc / sur le toit sans les roues : on peut se balancer pour se remettre (ou se finir…)
    const lying = !anyDown && car.hullDown;
    car.sideT = lying ? car.sideT + dt : 0;
    if (dir && (car.airT > T.AIR_DELAY || lying)) {
      const target = car.face * dir * T.AIR_W;
      const acc = clamp((target - w) * T.AIR_K, -(lying ? T.SIDE_MAX : T.AIR_MAX), lying ? T.SIDE_MAX : T.AIR_MAX);
      body.applyTorque(acc * I, true);
    } else if (dir > 0 && car.down[0] && anyDown) {
      // départ arraché : petit cabrage tant que la voiture est lente et pas déjà cabrée (proportionnel à la gravité)
      const v = body.getLinearVelocity(), fwdV = (v.x * Math.cos(a) + v.y * Math.sin(a)) * car.face;
      const pitch = a * car.face, k = clamp(1 - fwdV / 6, 0, 1) * clamp((T.LAUNCH_MAX - pitch) / .15, 0, 1);
      if (k > 0) body.applyTorque(car.face * T.LAUNCH * gScale * k * I / 2, true);
    }
  }

  // ----- Pas de simulation -----
  function step(dt) {
    time += dt;
    if (live) playT += dt;
    // anti-blocage : passé STALL_T s de jeu, l'eau monte de plus en plus vite
    if (live && !rising && playT > T.STALL_T) { rising = true; riseV = T.RISE_V0; events.push({ type: 'rise' }); }
    if (rising && live) { riseV = Math.min(T.RISE_MAX, riseV + T.RISE_A * dt); water += riseV * dt; }
    for (const car of cars) {
      control(car, dt);
      const v = car.body.getLinearVelocity();
      car.vyPrev = v.y;
      car.wasAir = car.airT > .25;
    }
    world.step(dt, T.ITER_V, T.ITER_P);
    applyQueue();
    for (const car of cars) {
      const b = car.body, p = b.getPosition();
      // garde-fous (pas d'explosion numérique)
      for (const bb of car.bodies) {
        const v = bb.getLinearVelocity(), s = Math.hypot(v.x, v.y);
        if (s > T.MAX_V) bb.setLinearVelocity(Vec2(v.x / s * T.MAX_V, v.y / s * T.MAX_V));
        const w = bb.getAngularVelocity();
        if (bb === b && Math.abs(w) > T.MAX_W) bb.setAngularVelocity(Math.sign(w) * T.MAX_W);
      }
      // tours complets (pour les effets « salto »)
      const a = b.getAngle(); car.spin += a - car.lastA; car.lastA = a;
      if (Math.abs(car.spin) > Math.PI * 2 * .95) { car.flips++; car.spin = 0; events.push({ type: 'flip', car, x: p.x, y: p.y }); }
      if (!car.airT) car.spin = 0;
      // atterrissage
      if (car.wasAir && (car.down[0] || car.down[1]) && car.vyPrev < -4) {
        const wp = car.wheels[car.down[0] ? 0 : 1].getPosition();
        events.push({ type: 'land', car, x: wp.x, y: wp.y - CAR.wheelR, s: -car.vyPrev });
      }
      // sous l'eau : la voiture coule doucement
      const hp = b.getWorldPoint(Vec2(CAR.head.x * car.face, CAR.head.y));
      if (p.y < water) {
        for (const bb of car.bodies) { bb.setLinearDamping(4); bb.setAngularDamping(3); bb.setGravityScale(.25); }
      }
      if (!live || car.ko) continue;
      // tête qui touche quelque chose (sol, obstacle, l'autre voiture) ; deux casques qui se cognent = « bonk » sans gravité
      const t = touching(b, car.headFix, u => u.kind === 'head');
      if (t) {
        const wm = t.c.getWorldManifold(null), pt = wm && wm.points[0];
        const ou = ud(t.other);
        const x = pt ? pt.x : hp.x, y = pt ? pt.y : hp.y;
        car.ko = { why: ou.car ? 'car' : 'head', x, y, other: ou.kind, t: time };
        kos.push({ car, ...car.ko });
        continue;
      }
      // plongeon
      if (p.y < water || hp.y < water - .1 || Math.abs(p.x) > 80 || p.y < water - 30) {
        car.ko = { why: 'water', x: p.x, y: water, t: time };
        kos.push({ car, ...car.ko });
      }
    }
    // objets tombés à l'eau : on les freine (et on les oublie s'ils sont très bas)
    for (const r of objs) {
      if (r.pulse > 0) r.pulse = Math.max(0, r.pulse - dt * 4);
      if (r.type !== 'box' || !r.body.isActive()) continue;
      const p = r.body.getPosition();
      if (p.y < water) { r.body.setLinearDamping(3); r.body.setAngularDamping(2); r.body.setGravityScale(.3); if (!r.wet) { r.wet = true; events.push({ type: 'splash', x: p.x, y: water, s: 1 }); } }
      if (p.y < water - 12) r.body.setActive(false);
    }
  }

  // Pose « visuelle » d'une voiture (pour le dessin)
  function pose(car) {
    const b = car.body, p = b.getPosition();
    return {
      x: p.x, y: p.y, a: b.getAngle(), face: car.face,
      wheels: car.wheels.map(w => { const q = w.getPosition(); return { x: q.x, y: q.y, a: w.getAngle(), w: w.getAngularVelocity() }; }),
    };
  }
  function headPos(car) { return car.body.getWorldPoint(Vec2(CAR.head.x * car.face, CAR.head.y)); }

  return {
    world, map, cars, objs, events, kos, T, gScale,
    get time() { return time; }, get playT() { return playT; },
    get water() { return water; }, get rising() { return rising; }, get riseV() { return riseV; },
    get live() { return live; }, set live(v) { live = !!v; },
    setInput, step, pose, headPos, wrap,
    // petit saut de joie (voiture gagnante posée sur ses roues)
    hop(car, v = 6) {
      if (!(car.down[0] || car.down[1])) return;
      for (const b of car.bodies) { const q = b.getLinearVelocity(); b.setLinearVelocity(Vec2(q.x * .6, v)); }
      car.body.setAngularVelocity(car.face * 1.5);
    },
  };
}
