// Prévia de porta local sem servidor: o aviso "Nenhum servidor respondeu" precisa poder aparecer DENTRO do painel.
// A prévia roda numa origem própria (0.4.0); com frame-ancestors 'self' o navegador bloqueava o aviso e o
// Navegador interno mostrava só uma página quebrada.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { proxyLocalPort } from '../server/live-preview.mjs';

const freePort = () => new Promise(ok => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

test('porta vazia: o aviso sai com a mesma regra de moldura das páginas que carregam', async () => {
  const empty = await freePort(), csp = "frame-ancestors http://127.0.0.1:4780 http://localhost:4780";
  const srv = http.createServer((req, res) => proxyLocalPort(req, res, { port: empty, subPath: '/', proxyPrefix: `/lp/${empty}/x`, excludePort: 1, csp }));
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  try {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/`);
    const body = await r.text();
    assert.equal(r.status, 200);
    assert.match(body, /Nenhum servidor respondeu em 127\.0\.0\.1:\d+/);
    assert.equal(r.headers.get('content-security-policy'), csp, 'o painel (outra origem) consegue mostrar o aviso');
  } finally { srv.close(); }
});

test('porta que aceita moldura abre direto; com X-Frame-Options ou frame-ancestors, ou vazia, segue pelo proxy', async () => {
  const { localPortFrameable } = await import('../server/live-preview.mjs');
  const serve = headers => new Promise(ok => { const s = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html', ...headers }); r.end('<h1>ok</h1>'); }); s.listen(0, '127.0.0.1', () => ok(s)); });
  const livre = await serve({}), xfo = await serve({ 'x-frame-options': 'DENY' }), fa = await serve({ 'content-security-policy': "frame-ancestors 'none'" });
  try {
    assert.equal(await localPortFrameable(livre.address().port), true, 'ex.: HyperFrames Studio');
    assert.equal(await localPortFrameable(xfo.address().port), false);
    assert.equal(await localPortFrameable(fa.address().port), false);
    assert.equal(await localPortFrameable(await freePort()), false, 'nada rodando');
  } finally { livre.close(); xfo.close(); fa.close(); }
});
