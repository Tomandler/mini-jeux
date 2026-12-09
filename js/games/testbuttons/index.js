// Jeu de test : vérifie que les 2 boutons marchent EN MÊME TEMPS (multi-touch).
import { COLORS } from '../../core/themes.js';
export default {
  start(host) {
    const cv = document.createElement('canvas');
    cv.className = 'stage';
    host.root.append(cv);
    const ctx = cv.getContext('2d');
    const n = { red: 0, blue: 0 };
    host.buttons.onPress(p => { n[p]++; if (n[p] >= 10) host.onWin(p); });
    let raf;
    const loop = () => {
      const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, host.theme.sky[0]); g.addColorStop(1, host.theme.sky[1]);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.font = '900 ' + Math.min(w, h) * .3 + 'px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 8; ctx.lineJoin = 'round'; ctx.strokeStyle = COLORS.ink;
      for (const [p, x] of [['red', w * .25], ['blue', w * .75]]) {
        const s = host.buttons.state[p] ? 1.2 : 1;
        ctx.save(); ctx.translate(x, h / 2); ctx.scale(s, s);
        ctx.fillStyle = COLORS[p]; ctx.strokeText(n[p], 0, 0); ctx.fillText(n[p], 0, 0); ctx.restore();
      }
      ctx.font = '800 ' + Math.min(w, h) * .07 + 'px system-ui'; ctx.fillStyle = COLORS.ink;
      ctx.fillText('Premier à 10 appuis. Appuyez à deux en même temps !', w / 2, h * .12);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return { destroy() { cancelAnimationFrame(raf); } };
  },
};
