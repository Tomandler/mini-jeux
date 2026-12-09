// ÉDITEUR DE MAPS GÉNÉRIQUE, partagé par tous les jeux.
// Le jeu fournit un "spec" qui décrit ses éléments ; l'éditeur gère sélection, déplacement,
// redimensionnement, rotation, thème, nom, enregistrement, liste "Mes maps" et test.
//
// spec = {
//   gameId, newMap() -> map, baseMaps: [map],
//   types: { type: { label, icon, palette, resize:'wh'|'w'|'r'|'none', rotate, deletable, make(x,y), bounds(o)->{hw,hh} } },
//   settings: [{ key, label, options: [{ v, label }] }],   // réglages globaux de la map (ballon, gravité...)
//   view(w, h) -> { s, toScreen(x,y)->[sx,sy], toWorld(sx,sy)->[x,y] },
//   draw(ctx, map, theme, view, w, h, t),                  // dessine la map
// }
// map = { id?, name, theme, objects: [{ type, x, y, w?, h?, a? }], ...settings }
import { THEMES, themeById } from './themes.js';
import { store, userMaps } from './store.js';
import { createCanvas, loop } from './render.js';

const clone = o => JSON.parse(JSON.stringify(o));
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

export function createEditor(host, spec) {
  const draftKey = 'draft.' + spec.gameId;
  let map = clone(host.opts?.map || store.get(draftKey, null) || spec.newMap());
  let sel = null, drag = null, dirty = false;
  const save = () => { store.set(draftKey, map); };

  const { ctx, fit, remove } = createCanvas(host.stage);
  const ui = el('div', 'ui editor');
  host.stage.hud.append(ui);

  // ----- Barre du haut -----
  const top = el('div', 'ed-top');
  const nameIn = el('input', 'ed-name'); nameIn.placeholder = 'Nom de la map'; nameIn.maxLength = 24; nameIn.value = map.name || '';
  nameIn.oninput = () => { map.name = nameIn.value; save(); };
  const themeSel = el('select', 'ed-sel');
  themeSel.append(new Option('Thème : au hasard', 'random'));
  THEMES.forEach(t => themeSel.append(new Option('Thème : ' + t.name, t.id)));
  themeSel.value = map.theme || 'random';
  themeSel.onchange = () => { map.theme = themeSel.value; save(); };
  top.append(btn('✕', 'ed-quit', () => host.exit()), nameIn, themeSel);
  for (const s of spec.settings || []) {
    const se = el('select', 'ed-sel');
    s.options.forEach(o => se.append(new Option(s.label + ' : ' + o.label, o.v)));
    se.value = map[s.key] ?? s.options[0].v;
    se.onchange = () => { map[s.key] = isNaN(+se.value) ? se.value : +se.value; save(); };
    top.append(se);
  }
  ui.append(top);

  // ----- Palette (gauche) -----
  const pal = el('div', 'ed-pal');
  for (const [type, t] of Object.entries(spec.types)) {
    if (!t.palette) continue;
    pal.append(btn(`${t.icon || ''}<span>${t.label}</span>`, 'ed-tool', () => {
      const { w, h } = host.stage.size(); const v = spec.view(w, h);
      const [x, y] = v.toWorld(w / 2, h * .4);
      const o = t.make(round(x), round(y));
      o.type = type; map.objects.push(o); sel = o; save();
    }));
  }
  ui.append(pal);

  // ----- Actions (droite) -----
  const act = el('div', 'ed-act');
  const bDel = btn('🗑<span>Supprimer</span>', 'ed-tool del', () => {
    if (!sel || !spec.types[sel.type].deletable) return;
    map.objects.splice(map.objects.indexOf(sel), 1); sel = null; save();
  });
  const bDup = btn('⧉<span>Dupliquer</span>', 'ed-tool', () => {
    if (!sel || !spec.types[sel.type].deletable) return;
    const o = clone(sel); o.x += 1; o.y += 1; map.objects.push(o); sel = o; save();
  });
  act.append(
    bDel, bDup,
    btn('📂<span>Mes maps</span>', 'ed-tool', openList),
    btn('▶<span>Tester</span>', 'ed-tool go', () => { save(); host.test(clone(map)); }),
    btn('💾<span>Enregistrer</span>', 'ed-tool save', doSave),
  );
  ui.append(act);
  const toast = el('div', 'ed-toast'); ui.append(toast);
  function say(msg) { toast.textContent = msg; toast.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => toast.classList.remove('on'), 1600); }

  function doSave() {
    if (!map.name || !map.name.trim()) { nameIn.focus(); say('Donne un nom à ta map'); return; }
    if (!map.id || !String(map.id).startsWith('u')) map.id = 'u' + Date.now();
    userMaps.save(spec.gameId, clone(map)); save();
    say('« ' + map.name + ' » enregistrée ✓');
  }

  function openList() {
    const ov = el('div', 'ed-list');
    const box = el('div', 'ed-listbox');
    const mine = userMaps.list(spec.gameId);
    box.append(el('h3', '', 'Mes maps'));
    if (!mine.length) box.append(el('p', 'ed-empty', 'Aucune map enregistrée pour l\'instant.'));
    for (const m of mine) {
      const row = el('div', 'ed-row', `<b>${esc(m.name)}</b>`);
      row.append(btn('Ouvrir', 'ed-mini', () => { load(m); ov.remove(); }));
      const d = btn('Supprimer', 'ed-mini red', () => {
        if (!d.dataset.ok) { d.dataset.ok = 1; d.textContent = 'Sûr ?'; return; }
        userMaps.remove(spec.gameId, m.id); ov.remove(); openList();
      });
      row.append(d); box.append(row);
    }
    box.append(el('h3', '', 'Partir d\'une map de base'));
    const grid = el('div', 'ed-basegrid');
    grid.append(btn('+ Vide', 'ed-mini', () => { load(spec.newMap()); ov.remove(); }));
    for (const m of spec.baseMaps) grid.append(btn(esc(m.name), 'ed-mini', () => { const c = clone(m); delete c.id; c.name = m.name + ' (copie)'; load(c); ov.remove(); }));
    box.append(grid);
    box.append(btn('Fermer', 'ed-mini close', () => ov.remove()));
    ov.append(box); ov.onclick = e => { if (e.target === ov) ov.remove(); };
    ui.append(ov);
  }
  function load(m) {
    map = clone(m); sel = null; nameIn.value = map.name || ''; themeSel.value = map.theme || 'random';
    [...top.querySelectorAll('select')].slice(1).forEach((se, i) => { const s = spec.settings[i]; se.value = map[s.key] ?? s.options[0].v; });
    save();
  }

  // ----- Manipulation tactile -----
  const local = (o, x, y) => { // point monde -> repère local de l'objet
    const a = -(o.a || 0), dx = x - o.x, dy = y - o.y;
    return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)];
  };
  const world = (o, lx, ly) => { const a = o.a || 0; return [o.x + lx * Math.cos(a) - ly * Math.sin(a), o.y + lx * Math.sin(a) + ly * Math.cos(a)]; };
  const handles = (o) => {
    const t = spec.types[o.type], b = t.bounds(o), H = {};
    if (t.resize !== 'none') H.resize = world(o, b.hw, t.resize === 'w' ? 0 : -b.hh);
    if (t.rotate) H.rotate = world(o, 0, b.hh + 0.9);
    return H;
  };
  const view = () => { const { w, h } = host.stage.size(); return spec.view(w, h); };

  function onDown(e) {
    if (e.target.closest('.ui')) return;
    if (document.activeElement === nameIn) nameIn.blur();
    const v = view(); const p = host.stage.toLocal(e.clientX, e.clientY);
    const [x, y] = v.toWorld(p.x, p.y);
    const tol = 22 / v.s;
    if (sel) {
      for (const [k, [hx, hy]] of Object.entries(handles(sel))) {
        if (Math.hypot(hx - x, hy - y) < tol * 1.3) { drag = { mode: k, id: e.pointerId }; return; }
      }
    }
    for (let i = map.objects.length - 1; i >= 0; i--) {
      const o = map.objects[i], b = spec.types[o.type].bounds(o), [lx, ly] = local(o, x, y);
      if (Math.abs(lx) <= Math.max(b.hw, tol) && Math.abs(ly) <= Math.max(b.hh, tol)) {
        sel = o; drag = { mode: 'move', id: e.pointerId, dx: o.x - x, dy: o.y - y }; return;
      }
    }
    sel = null;
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.id || !sel) return;
    const v = view(); const p = host.stage.toLocal(e.clientX, e.clientY);
    const [x, y] = v.toWorld(p.x, p.y);
    const t = spec.types[sel.type];
    if (drag.mode === 'move') { sel.x = round(x + drag.dx); sel.y = round(y + drag.dy); }
    else if (drag.mode === 'rotate') {
      let a = Math.atan2(y - sel.y, x - sel.x) - Math.PI / 2;
      const step = Math.PI / 24; a = Math.round(a / step) * step; // pas de 7,5°
      sel.a = +a.toFixed(4);
    } else if (drag.mode === 'resize') {
      const [lx, ly] = local(sel, x, y);
      if (t.resize === 'r') sel.w = clamp(round(Math.hypot(lx, ly) * 2), .4, 12);
      else {
        sel.w = clamp(round(Math.abs(lx) * 2), .3, 30);
        if (t.resize === 'wh') sel.h = clamp(round(Math.abs(ly) * 2), .3, 20);
      }
    }
    dirty = true;
  }
  function onUp(e) { if (drag && e.pointerId === drag.id) { drag = null; if (dirty) { save(); dirty = false; } } }
  host.stage.el.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  // ----- Rendu -----
  const lp = loop(() => {}, t => {
    const { w, h } = fit(); const v = spec.view(w, h);
    const theme = map.theme && map.theme !== 'random' ? themeById(map.theme) : themeById('prairie');
    spec.draw(ctx, map, theme, v, w, h, t);
    // grille légère
    ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,.06)'; ctx.lineWidth = 1;
    for (let gx = -30; gx <= 30; gx++) { const [sx] = v.toScreen(gx, 0); ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke(); }
    for (let gy = -5; gy <= 30; gy++) { const [, sy] = v.toScreen(0, gy); ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke(); }
    ctx.restore();
    if (sel) {
      const b = spec.types[sel.type].bounds(sel);
      const corners = [[-b.hw, -b.hh], [b.hw, -b.hh], [b.hw, b.hh], [-b.hw, b.hh]].map(([a, c]) => v.toScreen(...world(sel, a, c)));
      ctx.save(); ctx.setLineDash([6, 5]); ctx.lineWidth = 2.5; ctx.strokeStyle = '#ff2d87';
      ctx.beginPath(); corners.forEach(([sx, sy], i) => i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy)); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
      const H = handles(sel);
      if (H.rotate) {
        const [cx, cy] = v.toScreen(sel.x, sel.y), [rx, ry] = v.toScreen(...H.rotate);
        ctx.strokeStyle = '#ff2d87'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(rx, ry); ctx.stroke();
        dot(rx, ry, '#ffd23f', '⟳');
      }
      if (H.resize) { const [sx, sy] = v.toScreen(...H.resize); dot(sx, sy, '#7be0ff', '⤡'); }
      ctx.restore();
    }
    const deletable = sel && spec.types[sel.type].deletable;
    bDel.classList.toggle('off', !deletable); bDup.classList.toggle('off', !deletable);
  });
  function dot(x, y, c, s) {
    ctx.fillStyle = c; ctx.strokeStyle = '#1b1b2f'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 15, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1b1b2f'; ctx.font = '900 16px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y + 1);
  }

  return {
    destroy() {
      lp.stop(); remove(); ui.remove();
      host.stage.el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    },
  };
}

function btn(html, cls, fn) { const b = el('button', cls, html); b.onclick = e => { e.stopPropagation(); fn(); }; return b; }
function round(v) { return Math.round(v * 4) / 4; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
