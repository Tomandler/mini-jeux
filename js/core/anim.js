// Boîte à outils d'animation partagée (propriété : agent UI & animations).
// CONTRAT STABLE : les signatures ci-dessous ne doivent pas changer.
//   shake(stage, force=1)                      tremblement d'écran
//   popText(stage, text, color='#fff', ms=1100)   gros texte qui apparaît/disparaît (ex. "BUT !")
//   countdown(stage) -> Promise                 "3, 2, 1, GO!" puis résout
//   confetti(stage, colors?)                    pluie de confettis (écran victoire)
//   flash(stage, color='#fff')                  flash plein écran bref
export function shake(stage, force = 1) {
  stage.el.animate([{ translate: '0 0' }, { translate: `${6 * force}px ${-4 * force}px` }, { translate: `${-5 * force}px ${3 * force}px` }, { translate: '0 0' }], { duration: 260 });
}
export function popText(stage, text, color = '#fff', ms = 1100) {
  const d = document.createElement('div');
  d.className = 'poptext'; d.textContent = text; d.style.color = color;
  stage.hud.append(d);
  d.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.15)', opacity: 1, offset: .25 },
    { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: .8 }, { transform: 'translate(-50%,-50%) scale(1.3)', opacity: 0 }], { duration: ms, easing: 'ease-out' }).onfinish = () => d.remove();
}
export async function countdown(stage) {
  for (const t of ['3', '2', '1', 'GO !']) { popText(stage, t, '#fff', 650); await new Promise(r => setTimeout(r, t === 'GO !' ? 300 : 650)); }
}
export function confetti(stage, colors = ['#ff5a4f', '#22b3f5', '#ffd23f', '#6dffb3', '#ff8fcf']) {
  for (let i = 0; i < 80; i++) {
    const c = document.createElement('i'); c.className = 'confetto';
    c.style.background = colors[i % colors.length]; c.style.left = Math.random() * 100 + '%';
    stage.hud.append(c);
    c.animate([{ transform: `translateY(-20px) rotate(0)` }, { transform: `translateY(${stage.size().h + 40}px) rotate(${Math.random() * 900}deg)` }],
      { duration: 1400 + Math.random() * 1400, delay: Math.random() * 500, easing: 'cubic-bezier(.3,.6,.6,1)' }).onfinish = () => c.remove();
  }
}
export function flash(stage, color = '#fff') {
  const d = document.createElement('div'); d.className = 'flash'; d.style.background = color; stage.hud.append(d);
  d.animate([{ opacity: .8 }, { opacity: 0 }], { duration: 300 }).onfinish = () => d.remove();
}
