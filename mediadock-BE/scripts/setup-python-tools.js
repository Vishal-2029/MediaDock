// Installs gallery-dl (photos and photo posts) into mediadock-BE/.python-tools,
// a private Python virtual environment. Needs Python 3.9+.
// Run again any time to update it to the latest version.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const venv = path.join(root, '.python-tools');
const PACKAGES = ['gallery-dl'];
const isWin = process.platform === 'win32';
const venvPython = path.join(venv, isWin ? 'Scripts/python.exe' : 'bin/python');

const run = (cmd, args) => spawnSync(cmd, args, { stdio: 'inherit', cwd: root }).status === 0;

function findPython() {
  const candidates = isWin ? [['py', ['-3']], ['python', []], ['python3', []]] : [['python3', []], ['python', []]];
  for (const [cmd, pre] of candidates) {
    const r = spawnSync(cmd, [...pre, '-c', 'import sys; print(sys.version_info >= (3, 9))'], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim() === 'True') return [cmd, pre];
  }
  return null;
}

if (!existsSync(venvPython)) {
  const python = findPython();
  if (!python) {
    console.error('Python 3.9+ was not found. Install it from https://www.python.org/downloads/ and run this again.');
    console.error('Videos still work without it; only photo downloads need gallery-dl.');
    process.exit(1);
  }
  console.log('Creating Python environment in .python-tools ...');
  if (!run(python[0], [...python[1], '-m', 'venv', venv])) process.exit(1);
}

console.log(`Installing / updating ${PACKAGES.join(' and ')} ...`);
if (!run(venvPython, ['-m', 'pip', 'install', '--upgrade', '--disable-pip-version-check', '-q', ...PACKAGES])) {
  process.exit(1);
}
run(venvPython, ['-c', "import gallery_dl.version as g; print('gallery-dl', g.__version__)"]);
console.log('gallery-dl is ready.');
