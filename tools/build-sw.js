// Génère precache.json (liste des fichiers + version) pour le mode hors-ligne.
// À relancer après chaque modification : node tools/build-sw.js
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const skip = new Set(['tools', 'node_modules', '.git', 'package.json', 'package-lock.json', 'README.md', 'LICENSE', 'docs']);
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    if (skip.has(f) || f.startsWith('.')) continue;
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (!['precache.json', 'sw.js'].includes(f) || d !== root) files.push(path.relative(root, p));
  }
})(root);
const h = crypto.createHash('md5');
files.sort().forEach(f => h.update(f).update(fs.readFileSync(path.join(root, f))));
const version = h.digest('hex').slice(0, 10);
fs.writeFileSync(path.join(root, 'precache.json'), JSON.stringify({ version, files: ['./', ...files] }, null, 1));
console.log('precache.json:', files.length, 'fichiers, version', version);
const swPath = path.join(root, 'sw.js');
fs.writeFileSync(swPath, fs.readFileSync(swPath, 'utf8').replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`));
