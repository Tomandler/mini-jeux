// Deux gros boutons (un par joueur) avec multi-touch. Un bouton = un doigt.
// state.red / state.blue = true tant que le bouton est tenu.
// onPress(player) est appelé à l'appui, onRelease(player) au relâchement.
export function createButtons(root) {
  const state = { red: false, blue: false };
  const handlers = { press: [], release: [] };
  const els = {};
  const bar = document.createElement('div');
  bar.className = 'pad';
  for (const p of ['red', 'blue']) {
    const b = document.createElement('div');
    b.className = 'padbtn ' + p;
    b.innerHTML = '<span>' + (p === 'red' ? 'ROUGE' : 'BLEU') + '</span>';
    const down = e => {
      e.preventDefault();
      b.setPointerCapture?.(e.pointerId);
      if (!state[p]) { state[p] = true; b.classList.add('on'); handlers.press.forEach(h => h(p)); }
    };
    const up = e => {
      e.preventDefault();
      if (state[p]) { state[p] = false; b.classList.remove('on'); handlers.release.forEach(h => h(p)); }
    };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
    els[p] = b;
  }
  // rouge à gauche, bleu à droite
  bar.append(els.red, els.blue);
  root.append(bar);
  return {
    state,
    onPress: h => handlers.press.push(h),
    onRelease: h => handlers.release.push(h),
    destroy: () => bar.remove(),
    el: bar,
  };
}
