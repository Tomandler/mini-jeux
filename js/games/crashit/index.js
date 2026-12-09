// Pas encore construit (étape suivante).
export default {
  start(host) { const d = document.createElement('div'); d.className = 'soon'; d.textContent = 'BIENTÔT !'; host.stage.el.prepend(d); return { destroy() {} }; },
  editor(host) { return this.start(host); },
};
