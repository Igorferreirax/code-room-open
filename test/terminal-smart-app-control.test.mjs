// Smart App Control (Windows 11) barra o ajudante cr-pty.exe recém-compilado: o terminal precisa abrir mesmo assim,
// carregando o mesmo código pelo PowerShell (assinado), e não tentar o .exe de novo a cada terminal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { Terminals } from '../server/pty.mjs';

const fakeChild = () => { const c = new EventEmitter(); c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.kill = () => {}; return c; };
const plan = { ps: 'powershell.exe', inner: ['-NoLogo'], cwd: process.cwd(), label: 'PowerShell', cli: '' };

test('ajudante barrado pelo Windows: abre pelo PowerShell e lembra para os próximos terminais', async () => {
  const calls = [];
  const launch = (file, args, opts) => {
    calls.push({ file, args, env: opts.env });
    if (file === 'cr-pty.exe') throw Object.assign(new Error('spawn UNKNOWN'), { code: 'UNKNOWN' });
    return fakeChild();
  };
  const T = new Terminals({ helper: 'cr-pty.exe', launch });
  const a = await T.open(plan);
  assert.equal(a.alive, true);
  const host = calls.at(-1);
  assert.match(host.file, /powershell\.exe$/i, 'caiu para o PowerShell');
  assert.ok(host.args.includes('-Command') && /Add-Type/.test(host.args.at(-1)) && /\[CrPty\]::Main/.test(host.args.at(-1)));
  assert.equal(host.env.CR_PTY_CWD, plan.cwd); assert.match(host.env.CR_PTY_CMD, /powershell\.exe/); assert.match(host.env.CR_PTY_SRC, /pty-host\.cs$/);
  const tentativas = calls.filter(c => c.file === 'cr-pty.exe').length;
  assert.ok(tentativas >= 1 && tentativas <= 4, `poucas tentativas no .exe (${tentativas})`);
  calls.length = 0;
  await T.open(plan);
  assert.equal(calls.filter(c => c.file === 'cr-pty.exe').length, 0, 'o segundo terminal já vai direto pelo PowerShell');
});

test('ajudante liberado: continua usando o .exe (mais rápido)', async () => {
  const calls = [];
  const T = new Terminals({ helper: 'cr-pty.exe', launch: (file, args) => { calls.push(file); return fakeChild(); } });
  await T.open(plan);
  assert.deepEqual(calls, ['cr-pty.exe']);
});
