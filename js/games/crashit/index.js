// Pas encore construit (étape suivante).
export default {
  start(host) {
    host.root.innerHTML = '<div class="soon">BIENTÔT !</div>';
    return { destroy() {} };
  },
  editor(host) { return this.start(host); },
};
