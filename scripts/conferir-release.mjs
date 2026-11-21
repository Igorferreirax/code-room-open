// Confere uma versão publicada antes de atualizar os links da landing (passo que antes era feito à mão).
//   node scripts/conferir-release.mjs 0.4.2            (ou v0.4.2; sem versão usa a do package.json)
// 1) baixa os arquivos do Release (gh), 2) compara cada SHA-256 com o SHA256SUMS.txt publicado,
// 3) roda o smoke-package.ps1 no zip baixado, 4) imprime o bloco pronto para o js/config.js da landing.
// Só lê o GitHub e o disco; não publica nada. Sai com código 1 se algo não bater.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = process.env.CODE_ROOM_REPO || 'Igorferreirax/code-room-open';
const version = String(process.argv[2] || JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version).replace(/^v/, '');
const tag = `v${version}`, dir = mkdtempSync(join(tmpdir(), `cr-release-${version}-`));
const fail = msg => { console.error(`✖ ${msg}`); process.exitCode = 1; };
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');

console.log(`Conferindo ${REPO} ${tag} em ${dir}`);
try {
  execFileSync('gh', ['release', 'download', tag, '-R', REPO, '-D', dir], { stdio: 'inherit' });
  const files = readdirSync(dir);
  const sums = Object.fromEntries(readFileSync(join(dir, 'SHA256SUMS.txt'), 'utf8').split(/\r?\n/).filter(Boolean).map(l => { const [h, ...n] = l.trim().split(/\s+/); return [n.join(' ').replace(/^\*/, ''), h.toLowerCase()]; }));
  const zip = files.find(f => /-portatil-win-x64\.zip$/.test(f)), setup = files.find(f => /-Setup\.exe$/.test(f));
  if (!zip || !setup) fail(`faltam arquivos no Release (zip: ${zip || 'não'}, Setup: ${setup || 'não'})`);
  for (const f of [zip, setup].filter(Boolean)) {
    const got = sha(join(dir, f));
    if (sums[f] !== got) fail(`${f}: SHA-256 ${got} não bate com o SHA256SUMS.txt (${sums[f] || 'ausente'})`);
    else console.log(`✔ ${f}  ${got}`);
  }
  if (zip && !process.exitCode) {
    console.log('Rodando o smoke-package no zip baixado…');
    const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(ROOT, 'scripts', 'smoke-package.ps1'), '-ArchivePath', join(dir, zip)], { stdio: 'inherit' });
    if (r.status !== 0) fail(`smoke-package falhou (código ${r.status})`); else console.log('✔ smoke-package ok');
  }
  if (!process.exitCode) {
    const base = `https://github.com/${REPO}/releases/download/${tag}`;
    console.log(`\nTudo confere. Bloco para js/config.js da landing (serve às páginas PT e EN; as novidades das duas páginas são à parte):\n`);
    console.log(`  // Links do Release ${tag}, conferidos com SHA256SUMS.txt após a publicação:`);
    console.log(`  zipUrl: '${base}/${zip}',`);
    console.log(`  installerUrl: '${base}/${setup}',`);
    console.log(`  zipSha256: '${sums[zip]}',`);
    console.log(`  installerSha256: '${sums[setup]}',`);
  }
} catch (e) { fail(e.message); }
finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
