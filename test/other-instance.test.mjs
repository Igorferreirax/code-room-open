// Outra cópia do Code Room aberta ao lado: reconhece pela página inicial e ignora as próprias portas e outros servidores.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { findOtherInstances, otherInstanceNotice, NEAR_PORTS } from '../server/other-instance.mjs';

const serve = html => new Promise(ok => { const s = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(html); }); s.listen(0, '127.0.0.1', () => ok(s)); });

test('acha outra cópia do Code Room e ignora as próprias portas e servidores comuns', async () => {
  assert.equal(NEAR_PORTS[0], 4780);
  assert.equal(NEAR_PORTS.at(-1), 4799);
  assert.equal(NEAR_PORTS.length, 20);
  const cr = await serve('<!doctype html><html><head><title>Code Room</title></head></html>');
  const own = await serve('<title>Code Room</title>');
  const site = await serve('<title>Meu site</title>');
  try {
    const ports = [cr, own, site].map(s => s.address().port);
    const found = await findOtherInstances({ ports, ownPorts: [own.address().port] });
    assert.deepEqual(found, [cr.address().port]);
    const n = otherInstanceNotice(cr.address().port);
    assert.equal(n.kind, 'other_instance'); assert.match(n.text, new RegExp(`porta ${cr.address().port}`));
  } finally { cr.close(); own.close(); site.close(); }
});
