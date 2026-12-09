// Génère precache.json (liste des fichiers + version) pour le mode hors-ligne.
// À relancer après chaque modification : node tools/build-sw.js
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const skip = new Set(['tools', 'node_modules', '.git', 'package.json', 'package-lock.json', 'README.md', 'LICENSE', 'docs']);
// Seulement les fichiers suivis par git (jamais un travail en cours non commité)
const { execSync } = require('child_process');
const files = execSync('git ls-files', { cwd: root }).toString().split('\n').filter(f => f &&
  !f.split('/').some(p => skip.has(p) || p.startsWith('.')) && !['precache.json', 'sw.js'].includes(f));
const h = crypto.createHash('md5');
files.sort().forEach(f => h.update(f).update(execSync('git show HEAD:' + JSON.stringify(f).slice(1, -1), { cwd: root })));
const version = h.digest('hex').slice(0, 10);
fs.writeFileSync(path.join(root, 'precache.json'), JSON.stringify({ version, files: ['./', ...files] }, null, 1));
console.log('precache.json:', files.length, 'fichiers, version', version);
const swPath = path.join(root, 'sw.js');
fs.writeFileSync(swPath, fs.readFileSync(swPath, 'utf8').replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`));
