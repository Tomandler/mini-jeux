// Scène de jeu toujours en PAYSAGE. Si le téléphone est tenu en portrait,
// la scène est tournée de 90° (comme l'original) : pas besoin de déverrouiller la rotation.
// stage.el   : conteneur paysage où le jeu met son canvas / ses boutons
// stage.hud  : calque au-dessus (score, quitter, bannières)
// stage.size() -> {w, h} en px paysage
// stage.toLocal(clientX, clientY) -> {x, y} dans le repère paysage (pour le tactile)
export function createStage(parent) {
  const root = document.createElement('div');
  root.className = 'gamescreen';
  const el = document.createElement('div');
  el.className = 'landscape';
  const hud = document.createElement('div');
  hud.className = 'hud';
  el.append(hud);
  root.append(el);
  parent.append(root);
  let rotated = false, W = 0, H = 0;
  const layout = () => {
    const vw = root.clientWidth, vh = root.clientHeight;
    rotated = vh > vw;
    W = rotated ? vh : vw; H = rotated ? vw : vh;
    el.style.width = W + 'px'; el.style.height = H + 'px';
    // rotation -90° : le "bas" du jeu est à droite de l'écran portrait
    el.style.transform = rotated ? `translateY(${vh}px) rotate(-90deg)` : 'none';
    el.classList.toggle('rot', rotated);
  };
  layout();
  const ro = new ResizeObserver(layout); ro.observe(root);
  return {
    el, hud,
    get rotated() { return rotated; },
    size: () => ({ w: W, h: H }),
    toLocal(cx, cy) {
      const r = root.getBoundingClientRect();
      const x = cx - r.left, y = cy - r.top;
      return rotated ? { x: r.height - y, y: x } : { x, y };
    },
    destroy() { ro.disconnect(); root.remove(); },
  };
}
