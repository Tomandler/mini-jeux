// Diagnostic écran (bug bande blanche iOS). Appui long 1,5 s sur le logo du menu → affiche les mesures.
const probe = css => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;top:0;left:0;width:1px;visibility:hidden;' + css; document.body.append(d); const r = d.getBoundingClientRect(); const cs = getComputedStyle(d); d.remove(); return { h: Math.round(r.height), pt: cs.paddingTop, pb: cs.paddingBottom }; };
function report() {
  const de = document.documentElement, q = s => { const e = document.querySelector(s); if (!e) return '-'; const r = e.getBoundingClientRect(); return `top ${Math.round(r.top)} bas ${Math.round(r.bottom)} h ${Math.round(r.height)}`; };
  const sa = probe('padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);height:0');
  return [
    'standalone ' + (navigator.standalone === true) + ' / ' + matchMedia('(display-mode: standalone)').matches,
    'inner ' + innerWidth + 'x' + innerHeight + '  outer ' + outerWidth + 'x' + outerHeight,
    'screen ' + screen.width + 'x' + screen.height + '  dpr ' + devicePixelRatio,
    'clientH ' + de.clientHeight + '  visualVP ' + (visualViewport ? Math.round(visualViewport.height) + ' off ' + Math.round(visualViewport.offsetTop) : '-'),
    '100vh ' + probe('height:100vh').h + '  dvh ' + probe('height:100dvh').h + '  svh ' + probe('height:100svh').h + '  lvh ' + probe('height:100lvh').h,
    'fixed inset0 ' + probe('bottom:0').h,
    'safe top ' + sa.pt + ' bas ' + sa.pb,
    'vhfix ' + de.classList.contains('vhfix') + '  --app-h ' + de.style.getPropertyValue('--app-h'),
    '#app ' + q('#app'), '.menu ' + q('.menu'), '.bottombar ' + q('.bottombar'),
  ].join('\n');
}
let t;
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.logo')) return;
  t = setTimeout(() => {
    const o = document.createElement('pre');
    o.style.cssText = 'position:fixed;left:8px;right:8px;top:40%;z-index:9999;background:#111;color:#0f0;font:12px/1.4 monospace;padding:12px;border-radius:12px;white-space:pre-wrap;user-select:text;-webkit-user-select:text';
    o.textContent = report() + '\n\n(touche pour fermer)';
    o.onclick = () => o.remove(); document.body.append(o);
  }, 1500);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => document.addEventListener(ev, () => clearTimeout(t)));
