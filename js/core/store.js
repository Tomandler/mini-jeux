// Persistence locale (localStorage). Tout reste sur le téléphone.
const P = 'duels.';
export const store = {
  get(key, def) {
    try { const v = localStorage.getItem(P + key); return v === null ? def : JSON.parse(v); }
    catch { return def; }
  },
  set(key, val) {
    try { localStorage.setItem(P + key, JSON.stringify(val)); } catch {}
  },
};

// Score cumulé rouge / bleu
export const score = {
  get() { return store.get('score', { red: 0, blue: 0 }); },
  add(winner) {
    const s = score.get();
    if (winner === 'red' || winner === 'blue') s[winner]++;
    store.set('score', s);
    return s;
  },
  reset() { store.set('score', { red: 0, blue: 0 }); },
};

// Maps perso : { [gameId]: [ {id, name, theme, data} ] }
export const userMaps = {
  list(gameId) { return store.get('maps.' + gameId, []); },
  save(gameId, map) {
    const all = userMaps.list(gameId).filter(m => m.id !== map.id);
    all.push(map);
    store.set('maps.' + gameId, all);
  },
  remove(gameId, id) {
    store.set('maps.' + gameId, userMaps.list(gameId).filter(m => m.id !== id));
  },
};
