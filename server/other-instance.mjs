// Outra cópia do Code Room aberta neste computador (por exemplo, a versão instalada rodando ao lado da de
// desenvolvimento). A trava de instância única vale por pasta de dados, então duas instalações abrem juntas, disputam
// portas (a prévia da segunda vai para uma porta aleatória) e confundem quem está usando. Só olha 127.0.0.1.
import http from 'node:http';

export const NEAR_PORTS = Array.from({ length: 20 }, (_, i) => 4780 + i);

function looksLikeCodeRoom(port, timeout) {
  return new Promise(done => {
    const req = http.get({ host: '127.0.0.1', port, path: '/', timeout, headers: { host: `127.0.0.1:${port}`, accept: 'text/html' } }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', c => { if (body.length < 4000) body += c; });
      res.on('end', () => done(/<title>[^<]*Code Room/i.test(body)));
    });
    req.on('timeout', () => { req.destroy(); done(false); });
    req.on('error', () => done(false));
  });
}

export async function findOtherInstances({ ownPorts = [], ports = NEAR_PORTS, timeout = 1500 } = {}) {
  const skip = new Set(ownPorts.map(Number));
  const list = ports.filter(p => !skip.has(p));
  const hits = await Promise.all(list.map(async p => (await looksLikeCodeRoom(p, timeout)) ? p : null));
  return hits.filter(Boolean);
}

export const otherInstanceNotice = port => ({
  kind: 'other_instance', port,
  title: 'Outro Code Room aberto',
  text: `Há outra cópia do Code Room rodando neste computador (porta ${port}), talvez a versão instalada. Se não estiver usando, feche-a pelo ícone dela na bandeja: duas cópias disputam portas e podem confundir qual delas você está usando.`,
});
