// Zones tactiles multi-touch dans le repère paysage de la scène.
// zones : [{ id, hit(x, y, W, H) -> bool }]  -> state[id] = true tant qu'un doigt est dessus.
// Chaque doigt reste attaché à la zone où il s'est posé (pas de "glissement" vers l'autre joueur).
export function createZones(stage, zones) {
  const state = {}, owner = new Map(), counts = {};
  const press = [], release = [];
  zones.forEach(z => { state[z.id] = false; counts[z.id] = 0; });
  const set = (id, d) => {
    counts[id] += d;
    const on = counts[id] > 0;
    if (on !== state[id]) { state[id] = on; (on ? press : release).forEach(h => h(id)); }
  };
  const down = e => {
    if (e.target.closest('.pill,.ui')) return;
    const { x, y } = stage.toLocal(e.clientX, e.clientY);
    const { w, h } = stage.size();
    const z = zones.find(z => z.hit(x, y, w, h));
    if (!z) return;
    e.preventDefault();
    owner.set(e.pointerId, z.id);
    set(z.id, 1);
  };
  const up = e => {
    const id = owner.get(e.pointerId);
    if (id === undefined) return;
    owner.delete(e.pointerId);
    set(id, -1);
  };
  const el = stage.el;
  el.addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  return {
    state,
    onPress: h => press.push(h),
    onRelease: h => release.push(h),
    destroy() {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    },
  };
}
