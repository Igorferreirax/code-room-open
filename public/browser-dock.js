// Navegadores Internos Multi-Abas do Code Room:
// Visualize HyperFrames, sites, landing pages e servidores locais (Vite, Next, Remotion) em abas vivas sem sair do Code Room,
// lado a lado com o Nico/agentes (Split-View) ou dentro da Sala, com recarregamento automático ao salvar entregas.
import { icon } from './icons.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_TABS = 6;

// Quando o Code Room está aberto pelo celular (ex.: IP do Tailscale 100.x.x.x), converte links 127.0.0.1/localhost para o IP atual.
export function adaptPreviewUrl(rawUrl, currentHost = location.hostname) {
  const s = String(rawUrl ?? '').trim();
  if (!s) return '';
  if (s.startsWith('/')) return s;
  const withProto = /^[a-z]+:\/\//i.test(s) ? s : (/^(localhost|127\.0\.0\.1|\d+\.\d+\.\d+\.\d+)(:\d+)?(\/|$)/i.test(s) ? 'http://' + s : 'https://' + s);
  try {
    const u = new URL(withProto);
    if (!['http:', 'https:'].includes(u.protocol)) return '';
    if ((u.hostname === '127.0.0.1' || u.hostname === 'localhost') && currentHost && currentHost !== '127.0.0.1' && currentHost !== 'localhost') {
      u.hostname = currentHost;
    }
    return u.toString();
  } catch {
    return '';
  }
}

export function sshTunnelCommand({ host, local, remote }) {
  host = String(host || '').trim();
  const port = value => /^\d{1,5}$/.test(String(value)) ? Number(value) : 0;
  local = port(local); remote = port(remote);
  const hostname = /^(?:[A-Za-z0-9][A-Za-z0-9._-]{0,63}@)?[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
  if (!hostname.test(host) || host.includes('..') || local < 1024 || local > 65535 || !remote || remote > 65535) return '';
  return `ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:${local}:127.0.0.1:${remote} -- ${host}`;
}

export function createBrowserManager({ api, getCtx, notify, onStateChange = () => {}, onTweak = null }) {
  // Prévias do projeto (/live, /lp) abrem pela ORIGEM DEDICADA da prévia (outra porta), nunca pela origem do painel:
  // assim a página do projeto não alcança a sessão do painel nem a API. Sem a origem dedicada, o servidor manda em sandbox.
  const frameUrl = url => { const o = getCtx?.()?.state?.previewOrigin; return o && /^\/(live|lp)\//.test(url) ? o + url : url; };
  // Permissões mínimas para sites e servidores de desenvolvimento funcionarem (scripts, formulários, armazenamento da
  // PRÓPRIA origem da prévia). allow-same-origin só vale porque a prévia nunca tem a origem do painel.
  const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads allow-popups-to-escape-sandbox allow-pointer-lock';
  let open = false, expanded = false, tweakOpen = false;
  let tabs = [{ id: 'b1', title: 'Nova guia', url: '', viewport: 'desktop', autoReload: true }];
  let activeId = 'b1', seq = 2;
  let projectPreview = null, localPorts = [], loadingInfo = false, lastProjectLoaded = null, sourceRequest = 0;
  let defaultPageRequest = null;
  let revisionTimer, revisionBusy = false;

  const activeTab = () => tabs.find(t => t.id === activeId) || tabs[0];
  const projectId = () => getCtx?.()?.project || '';
  const reviewKey = () => 'cr.preview-review.' + projectId();
  function savedReview() {
    if (!projectId()) return null;
    try { return JSON.parse(localStorage.getItem(reviewKey()) || 'null'); } catch { return null; }
  }
  function previewReference(tab) {
    const match = /^\/live\/([^/]+)\/[^/]+\/(.*)$/.exec(tab?.url || '');
    if (match?.[1] === projectId()) return { page: match[2].split(/[?#]/)[0] || 'index.html' };
    const proxy = /^\/lp\/(\d{4,5})\/[^/]+(\/[^?#]*)/.exec(tab?.url || '');
    if (proxy) return { address: `http://127.0.0.1:${proxy[1]}${proxy[2]}` };
    try {
      const url = new URL(tab?.orig || (/^https?:/i.test(tab?.url || '') ? tab.url : ''));
      if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.port || Number(url.port) === Number(location.port)) return null;
      return { address: url.origin + url.pathname + url.hash };
    } catch { return null; }
  }
  async function readStudioSelection(tab) {
    const ref = previewReference(tab);
    if (!ref?.address || !projectId()) return null;
    const source = new URL(tab.orig || tab.url, location.origin);
    const route = /^#\/?project\/([^/?#]+)/.exec(source.hash);
    const params = new URLSearchParams({ projectId: projectId(), port: new URL(ref.address).port, studioId: route ? decodeURIComponent(route[1]) : '' });
    return (await api('browser/studio-selection?' + params))?.selection || null;
  }
  function reviewFields(form) {
    return { scene: form.elements.scene.value.trim(), time: form.elements.time.value.trim(), region: form.elements.region.value.trim() };
  }
  async function restoreReview() {
    const saved = savedReview(), pid = projectId();
    if (!saved) return;
    let url = saved.address;
    if (saved.page) {
      const info = await api(`projects/${encodeURIComponent(pid)}/preview-info`).catch(() => null);
      if (pid !== projectId()) return;
      url = info?.baseUrl ? `${info.baseUrl}/${saved.page}` : '';
    }
    if (!url) return notify('Não foi possível reabrir a prévia deste projeto.', true);
    await openUrl(url, { viewport: saved.viewport });
    if (pid !== projectId()) return;
    tweakOpen = true; mountAll();
    const form = document.querySelector('#browser-dock .bd-tweak');
    if (form) for (const field of ['scene', 'time', 'region']) form.elements[field].value = saved[field] || '';
    notify('Prévia e ponto de revisão restaurados.');
  }

  async function refreshSources(force = false) {
    const ctx = getCtx?.() || {}, pid = ctx.project || '';
    if (loadingInfo && !force) return;
    loadingInfo = true;
    const request = ++sourceRequest;
    try {
      const [portsRes, projRes] = await Promise.all([
        api('browser/ports').catch(() => ({ ports: [] })),
        pid ? api(`projects/${encodeURIComponent(pid)}/preview-info`).catch(() => null) : Promise.resolve(null),
      ]);
      if (request !== sourceRequest || pid !== projectId()) return;
      localPorts = portsRes?.ports || [];
      projectPreview = projRes;
      lastProjectLoaded = pid;
      openDefaultPage(pid);
    } finally {
      if (request === sourceRequest) {
        loadingInfo = false;
        mountAll();
      }
    }
  }

  function openDefaultPage(pid) {
    if (!defaultPageRequest || defaultPageRequest.pid !== pid) return;
    const { tab } = defaultPageRequest;
    defaultPageRequest = null;
    if (!open || activeTab() !== tab || tab?.url) return;
    const index = projectPreview?.pages?.find(p => p.path === 'index.html');
    if (index && projectPreview?.baseUrl) {
      void openUrl(projectPreview.baseUrl + '/index.html', { title: index.path, viewport: index.kind === 'hyperframes' ? 'vertical' : 'desktop' });
    }
  }

  async function openUrl(rawUrl, { title = '', newTab = false, viewport = null, openDock = true } = {}) {
    const pid = projectId();
    let url = adaptPreviewUrl(rawUrl);
    if (!url) { notify('Endereço inválido. Use http://localhost:PORTA, https://… ou uma página do projeto.', true); return; }
    const orig = /^https?:\/\//i.test(url) ? url : '';   // (era /^https?:///i: o // virava comentário e orig saía vazio)   // endereço real (antes do proxy local), para abrir também no Chrome
    // Se for porta local (localhost/127.0.0.1/IP local), usa o proxy local seguro /lp/:porta/:token/ para evitar X-Frame-Options: deny e funcionar no celular!
    if (!url.startsWith('/')) {
      try {
        const u = new URL(url);
        const portNum = Number(u.port);
        if (portNum >= 1024 && portNum !== Number(location.port || 4780) && (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === location.hostname)) {
          const tok = await api(`browser/proxy-token?port=${portNum}`).catch(() => null);
          // Porta que aceita moldura (ex.: HyperFrames Studio): abre direto, porque apps que chamam a própria API
          // por /api/... não funcionam pelo proxy. As demais (ou pelo celular) seguem pelo proxy /lp.
          if (tok?.direct) url = `http://127.0.0.1:${portNum}${u.pathname || '/'}${u.search || ''}${u.hash || ''}`;
          else {
            const hit = localPorts.find(x => x.port === portNum && x.proxyUrl);
            const base = (tok?.proxyUrl || hit?.proxyUrl || '').replace(/\/$/, '');
            if (base) url = `${base}${u.pathname || '/'}${u.search || ''}${u.hash || ''}`;
          }
        }
      } catch {}
    }
    if (pid !== projectId()) return;
    if (openDock) open = true;
    let t = activeTab();
    if (newTab && tabs.length < MAX_TABS && t?.url) {
      t = { id: 'b' + (seq++), title: title || labelFromUrl(url), url, orig, projectId: projectId(), viewport: viewport || 'desktop', autoReload: true };
      tabs.push(t);
      activeId = t.id;
    } else {
      if (t.url !== url) t.revision = undefined;
      t.url = url; t.orig = orig; t.projectId = projectId();
      t.title = title || labelFromUrl(url);
      if (viewport) t.viewport = viewport;
    }
    onStateChange();
    mountAll();
    scheduleRevisionCheck(0);
  }

  function labelFromUrl(url) {
    if (url.startsWith('/live/')) {
      const name = decodeURIComponent(url.split('/').slice(4).join('/')) || 'index.html';
      return name.length > 24 ? '…' + name.slice(-22) : name;
    }
    if (url.startsWith('/lp/')) {
      const parts = url.split('/');
      const rest = parts.slice(4).join('/');
      return `:${parts[2]}${rest ? '/' + rest : ''}`.slice(0, 26);
    }
    try { const u = new URL(url); return (u.host + (u.pathname !== '/' ? u.pathname : '')).slice(0, 26); } catch { return 'Navegador'; }
  }

  function addTab() {
    if (tabs.length >= MAX_TABS) { notify(`Limite de ${MAX_TABS} abas abertas no navegador interno.`); return; }
    const id = 'b' + (seq++);
    tabs.push({ id, title: 'Nova guia', url: '', viewport: 'desktop', autoReload: true });
    activeId = id;
    void refreshSources(true);
    mountAll();
  }

  function closeTab(id) {
    if (tabs.length <= 1) {
      tabs[0] = { ...tabs[0], title: 'Nova guia', url: '' };
      mountAll();
      return;
    }
    const idx = tabs.findIndex(t => t.id === id);
    tabs = tabs.filter(t => t.id !== id);
    if (activeId === id) activeId = tabs[Math.max(0, idx - 1)].id;
    mountAll();
  }

  function reloadTab(id = activeId, url = null) {
    const t = tabs.find(x => x.id === id); if (!t || !t.url) return;
    if (url) t.url = url;
    document.querySelectorAll(`iframe[data-btab="${t.id}"]`).forEach(ifr => {
      const next = new URL(frameUrl(t.url), location.origin);
      next.searchParams.set('_cr', Date.now());
      ifr.src = next.href;
      ifr.dataset.loadedUrl = t.url;
    });
  }

  const pageIdentity = tab => (tab?.url || '').replace(/^(\/live\/[^/]+)\/[^/]+\//, '$1/');

  async function reloadActiveTab() {
    const t = activeTab(), url = t?.url;
    const match = /^\/live\/([^/]+)\/[^/]+(\/.*)$/.exec(url || '');
    if (!match) return reloadTab();
    const [, pid, path] = match;
    const info = await api(`projects/${encodeURIComponent(pid)}/preview-info?revision=1`).catch(() => null);
    if (t !== activeTab() || t.url !== url) return;
    if (!info?.baseUrl) return notify('Não foi possível renovar o link da prévia.', true);
    t.revision = info.revision;
    reloadTab(t.id, info.baseUrl + path);
  }

  function notifyProjectUpdated(projectId) {
    for (const t of tabs) {
      if (!t.autoReload || !t.url || !projectId || t.projectId !== projectId) continue;
      if (t.url.startsWith('/lp/') || /^https?:\/\/(127\.0\.0\.1|localhost|100\.|192\.168\.)/i.test(t.url)) {
        reloadTab(t.id);
      }
    }
  }

  function scheduleRevisionCheck(delay = 1600) {
    if (typeof delay !== 'number') delay = 1600;
    clearTimeout(revisionTimer);
    revisionTimer = null;
    const t = activeTab(), url = t?.url;
    const match = /^\/live\/([^/]+)\/[^/]+(\/.*)$/.exec(url || '');
    if (!match || !t.autoReload || document.hidden || revisionBusy) return;
    if (!document.querySelector('#browser-dock:not([hidden]), #browser-room-slot')) return;
    revisionTimer = setTimeout(async () => {
      revisionTimer = null;
      revisionBusy = true;
      try {
        const [, pid, path] = match;
        const info = await api(`projects/${encodeURIComponent(pid)}/preview-info?revision=1`);
        if (t !== activeTab() || t.url !== url || !t.autoReload || !info?.revision || !info.baseUrl) return;
        if (t.revision !== undefined && t.revision !== info.revision) reloadTab(t.id, info.baseUrl + path);
        t.revision = info.revision;
      } catch {
        // Retoma a consulta quando o serviço voltar.
      } finally {
        revisionBusy = false;
        scheduleRevisionCheck();
      }
    }, delay);
  }
  document.addEventListener('visibilitychange', scheduleRevisionCheck);

  function toggleDock(forceVal, { openIndex = false } = {}) {
    open = typeof forceVal === 'boolean' ? forceVal : !open;
    if (open) {
      if (openIndex && !activeTab()?.url) defaultPageRequest = { tab: activeTab(), pid: projectId() };
      void refreshSources(true);
    } else {
      defaultPageRequest = null;
      expanded = false;
    }
    onStateChange();
    mountAll();
  }

  function emptyTabHtml() {
    const pages = projectPreview?.pages || [], tokenUrl = p => projectPreview?.baseUrl ? `${projectPreview.baseUrl}/${p.path.split('/').map(encodeURIComponent).join('/')}` : '';
    const ctx = getCtx?.() || {}, pj = (ctx.state?.projects || []).find(p => p.id === ctx.project);
    return `<div class="bd-start">
      <div class="bd-start-h">
        <b>Navegador interno · Preview ao vivo</b>
        <p class="small muted">Abra o seu localhost ou qualquer site aqui dentro e acompanhe enquanto os agentes editam. Prefere o Chrome? Use “Abrir no Chrome”.</p>
      </div>
      ${pj ? `<div class="bd-sec">
        <div class="bd-sec-h"><b class="small">Projeto em foco: ${esc(pj.name)}</b><button type="button" class="btn ghost sm" data-bd="refresh-sources">${icon('refresh', 14)} Atualizar lista</button></div>
        ${projectPreview?.financeiro ? '<p class="small muted">Projetos da área Financeiro não abrem no navegador por segurança.</p>'
          : pages.length ? `<div class="bd-cards">${pages.map(p => `<button type="button" class="bd-card" data-bd="open-page" data-url="${esc(tokenUrl(p))}" data-vp="${p.kind === 'hyperframes' ? 'vertical' : 'desktop'}" data-title="${esc(p.path)}"><span class="bd-kind ${p.kind}">${p.kind === 'hyperframes' ? '🎬 HyperFrames' : '🌐 HTML'}</span><b>${esc(p.name)}</b><small>${esc(p.path)}</small></button>`).join('')}</div>`
          : '<p class="small muted">Nenhum arquivo .html encontrado ainda na pasta deste projeto. Peça ao agente para criar ou escolha uma porta local abaixo.</p>'}
      </div>` : ''}
      <div class="bd-sec">
        <div class="bd-sec-h"><b class="small">Portas locais ativas neste computador</b></div>
        ${localPorts.length ? `<div class="bd-cards">${localPorts.map(p => `<button type="button" class="bd-card" data-bd="open-page" data-url="${esc(p.localUrl ? adaptPreviewUrl(p.localUrl) : p.proxyUrl)}" data-title=":${p.port} · ${esc(p.label)}"><span class="bd-kind port">⚡ :${p.port}</span><b>${esc(p.label)}</b><small>127.0.0.1:${p.port} (ao vivo)</small></button>`).join('')}</div>`
        : '<p class="small muted">Nenhum servidor dev detectado nas portas comuns (3000, 3210, 5173, 8080…). Você pode digitar qualquer porta ou endereço na barra acima.</p>'}
      </div>
      ${['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) && pj?.area !== 'Financeiro' ? `
      <div class="bd-sec"><details><summary>Conectar porta remota (SSH)</summary>
        <form class="bd-ssh">
          <label>Servidor <input name="host" maxlength="320" placeholder="usuario@servidor" required></label>
          <label>Porta local <input name="local" type="number" min="1024" max="65535" required></label>
          <label>Porta remota <input name="remote" type="number" min="1" max="65535" required></label>
          <button class="btn sm">Gerar comando</button>
          <p class="small muted">Execute no terminal e mantenha a sessão aberta. A prévia usa a porta local.</p>
          <input name="command" aria-label="Comando SSH" readonly hidden>
          <button type="button" class="btn sm outline" data-bd="copy-tunnel" hidden>Copiar comando</button>
          <button type="button" class="btn sm outline" data-bd="open-tunnel" hidden>Abrir porta local</button>
        </form>
      </details></div>` : ''}
    </div>`;
  }

  function renderHost(host, isDock) {
    if (!host) return;
    const ctx = getCtx?.() || {};
    if (ctx.project !== lastProjectLoaded && (open || !isDock)) void refreshSources();
    const cur = activeTab();
    if (!host.dataset.bdInit) {
      host.dataset.bdInit = '1';
      host.innerHTML = `<div class="bd-shell">
        <div class="bd-tabs-bar">
          <div class="bd-tabs" role="tablist"></div>
          <button type="button" class="iconbtn sm" data-bd="new-tab" title="Nova aba de navegador" aria-label="Nova aba">+</button>
          <span class="grow"></span>
          <button type="button" class="btn ghost sm" data-bd="restore-review" hidden>Retomar revisão</button>
          ${isDock ? `<button type="button" class="btn ghost sm" data-act="chat-open" data-bd-attention hidden>Nico</button><button type="button" class="btn ghost sm" data-bd="expand" title="Dar espaço à prévia e recolher os painéis laterais">Modo Foco</button><button type="button" class="iconbtn sm" data-bd="close-dock" title="Fechar navegador lateral" aria-label="Fechar navegador">×</button>` : ''}
        </div>
        <form class="bd-bar">
          <button type="button" class="iconbtn sm" data-bd="reload" title="Recarregar aba atual" aria-label="Recarregar">${icon('refresh', 16)}</button>
          <input class="bd-url" name="url" type="text" spellcheck="false" autocomplete="off" placeholder="Digite http://localhost:3000, /live/… ou escolha abaixo…">
          <button type="submit" class="btn sm">Ir</button>
          <div class="seg bd-vp" role="group" aria-label="Tamanho da tela">
            <button type="button" data-bd="vp" data-vp="desktop" title="Desktop (largura total)">🖥</button>
            <button type="button" data-bd="vp" data-vp="mobile" title="Celular (390×844)">📱</button>
            <button type="button" data-bd="vp" data-vp="vertical" title="Tela vertical 9:16">9:16</button>
          </div>
          <button type="button" class="chip bd-auto" data-bd="auto" title="Atualizar páginas do projeto ao salvar. Servidores locais usam a atualização própria e recarregam ao concluir a tarefa.">↻ Auto</button>
          <button type="button" class="btn outline sm bd-tweak-btn" data-bd="tweak" title="Pedir ajuste visual direto sobre a tela aberta agora">🎯 Ajustar</button>
          <button type="button" class="btn outline sm bd-chrome" data-bd="chrome" title="Abrir este endereço no Chrome (ou no navegador padrão) fora do Code Room">Abrir no Chrome</button>
          <a class="iconbtn sm bd-ext" target="_blank" rel="noopener noreferrer" title="Abrir em guia externa do navegador" aria-label="Abrir em guia externa">${icon('external', 16)}</a>
        </form>
        <form class="bd-tweak" hidden>
          <div class="bd-review-fields">
            <label>Cena ou tela<input name="scene" maxlength="100" placeholder="Abertura"></label>
            <label>Tempo<input name="time" maxlength="24" placeholder="00:08"></label>
            <label>Região<input name="region" maxlength="100" placeholder="Legenda inferior"></label>
          </div>
          <input class="bd-tweak-in" name="note" type="text" maxlength="600" autocomplete="off" aria-label="O que ajustar" placeholder="O que ajustar nesta prévia?">
          <button type="button" class="btn ghost sm" data-bd="save-review">Guardar ponto</button>
          <button type="submit" class="btn sm">Preparar no Nico</button>
        </form>
        <div class="bd-stage">
          <div class="bd-empty-slot"></div>
          <div class="bd-frames"></div>
        </div>
      </div>`;
    }

    const tabsEl = host.querySelector('.bd-tabs');
    const tabsHtml = tabs.map(t => `<div class="bd-tab${t.id === activeId ? ' on' : ''}"><button type="button" role="tab" aria-selected="${t.id === activeId}" data-bd="sel-tab" data-id="${esc(t.id)}">${esc(t.title || 'Nova guia')}</button><button type="button" class="bd-tab-x" data-bd="close-tab" data-id="${esc(t.id)}" aria-label="Fechar aba ${esc(t.title)}">×</button></div>`).join('');
    if (tabsEl._sig !== tabsHtml) { tabsEl._sig = tabsHtml; tabsEl.innerHTML = tabsHtml; }

    const expBtn = host.querySelector('[data-bd="expand"]');
    if (expBtn) {
      expBtn.textContent = expanded ? 'Sair do foco' : 'Modo Foco';
      expBtn.setAttribute('aria-pressed', String(expanded));
    }
    const attention = host.querySelector('[data-bd-attention]');
    if (attention) {
      const label = getCtx?.()?.focusAttention?.();
      attention.hidden = !expanded || !label;
      attention.textContent = label || 'Nico';
    }

    const urlInp = host.querySelector('.bd-url');
    if (urlInp && document.activeElement !== urlInp) urlInp.value = cur?.url || '';

    host.querySelectorAll('[data-bd="vp"]').forEach(b => {
      const on = (cur?.viewport || 'desktop') === b.dataset.vp;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });

    const autoBtn = host.querySelector('.bd-auto');
    if (autoBtn) { autoBtn.classList.toggle('on', !!cur?.autoReload); autoBtn.setAttribute('aria-pressed', String(!!cur?.autoReload)); }

    const canReview = !!cur?.url && cur.projectId === projectId() && !!projectId();
    const restoreBtn = host.querySelector('[data-bd="restore-review"]');
    restoreBtn.hidden = !savedReview();
    const tweakBtn = host.querySelector('.bd-tweak-btn');
    if (tweakBtn) { tweakBtn.disabled = !canReview; tweakBtn.classList.toggle('on', tweakOpen && canReview); }
    const chromeBtn = host.querySelector('.bd-chrome'); if (chromeBtn) chromeBtn.disabled = !cur?.url;
    const tweakBox = host.querySelector('.bd-tweak');
    if (tweakBox) {
      tweakBox.hidden = !(tweakOpen && canReview);
      const reviewTab = cur ? `${cur.id}:${pageIdentity(cur)}` : '';
      if (tweakBox.dataset.tab !== reviewTab) {
        tweakBox.reset();
        tweakBox.dataset.tab = reviewTab;
      }
      tweakBox.querySelector('[data-bd="save-review"]').disabled = !previewReference(cur);
    }

    const extLink = host.querySelector('.bd-ext');
    if (extLink) {
      if (cur?.url) { extLink.href = cur.orig || cur.url; extLink.hidden = false; }
      else extLink.hidden = true;
    }

    const emptySlot = host.querySelector('.bd-empty-slot');
    const framesBox = host.querySelector('.bd-frames');
    framesBox.dataset.vp = cur?.viewport || 'desktop';

    if (!cur?.url) {
      emptySlot.hidden = false;
      const eh = emptyTabHtml();
      if (emptySlot._sig !== eh) { emptySlot._sig = eh; emptySlot.innerHTML = eh; }
    } else {
      emptySlot.hidden = true;
    }

    // Reconcilia os iframes sem destruir os que já estão carregados!
    const validIds = new Set(tabs.filter(t => t.url).map(t => t.id));
    for (const ifr of [...framesBox.querySelectorAll('iframe[data-btab]')]) {
      if (!validIds.has(ifr.dataset.btab)) ifr.remove();
    }
    for (const t of tabs) {
      if (!t.url) continue;
      let ifr = framesBox.querySelector(`iframe[data-btab="${t.id}"]`);
      if (!ifr) {
        ifr = document.createElement('iframe');
        ifr.dataset.btab = t.id;
        ifr.className = 'bd-iframe';
        ifr.setAttribute('allow', 'autoplay; clipboard-write; fullscreen');
        ifr.setAttribute('sandbox', SANDBOX);
        ifr.setAttribute('referrerpolicy', 'no-referrer');
        ifr.title = `Navegador interno: ${t.title}`;
        ifr.src = frameUrl(t.url);
        ifr.dataset.loadedUrl = t.url;
        framesBox.appendChild(ifr);
      } else if (ifr.dataset.loadedUrl !== t.url) {
        ifr.src = frameUrl(t.url);
        ifr.dataset.loadedUrl = t.url;
      }
      ifr.hidden = !(t.id === activeId && cur?.url);
    }
  }

  function mountAll() {
    const ctx = getCtx?.() || {}, authed = !!ctx.authed;
    let dock = document.getElementById('browser-dock');
    if (!dock) {
      dock = document.createElement('aside');
      dock.id = 'browser-dock';
      dock.className = 'browser-dock';
      dock.setAttribute('aria-label', 'Navegador interno');
      document.getElementById('shell')?.appendChild(dock);
    }
    const showDock = authed && open && !(ctx.view === 'room' && ctx.viewMode?.() === 'browser');
    dock.hidden = !showDock;
    dock.classList.toggle('expanded', expanded);
    document.getElementById('shell')?.classList.toggle('browser-open', showDock);
    if (showDock) renderHost(dock, true);

    const roomSlot = document.getElementById('browser-room-slot');
    if (roomSlot && authed) renderHost(roomSlot, false);
    if (authed && (showDock || roomSlot)) {
      if (!revisionTimer && !revisionBusy) scheduleRevisionCheck();
    } else {
      clearTimeout(revisionTimer);
      revisionTimer = null;
    }
  }

  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-bd]'); if (!b) return;
    const act = b.dataset.bd;
    if (act === 'new-tab') addTab();
    else if (act === 'sel-tab') { activeId = b.dataset.id; mountAll(); scheduleRevisionCheck(); }
    else if (act === 'close-tab') { closeTab(b.dataset.id); scheduleRevisionCheck(); }
    else if (act === 'reload') void reloadActiveTab();
    else if (act === 'copy-tunnel') {
      const cmd = b.form?.elements?.command?.value || '';
      if (!cmd) return;
      navigator.clipboard?.writeText(cmd).then(() => notify('Comando SSH copiado. Cole no terminal.')).catch(() => { b.form?.elements?.command?.select(); notify('Não foi possível copiar automaticamente: use Ctrl+C.', true); });
    }
    else if (act === 'open-tunnel' && b.dataset.port) void openUrl(`http://127.0.0.1:${b.dataset.port}/`);
    else if (act === 'close-dock') toggleDock(false);
    else if (act === 'expand') { expanded = !expanded; mountAll(); }
    else if (act === 'vp') { const cur = activeTab(); if (cur) { cur.viewport = b.dataset.vp; mountAll(); } }
    else if (act === 'chrome') { const cur = activeTab(); const target = cur?.orig || (cur?.url ? new URL(cur.url, location.href).href : ''); if (!target) return; api('open', { alvo: target, navegador: 'chrome' }).catch(() => api('open', { alvo: target })).then(r => r?.result && notify(r.result)).catch(e => notify(e.message, true)); }
    else if (act === 'auto') { const cur = activeTab(); if (cur) { cur.autoReload = !cur.autoReload; mountAll(); scheduleRevisionCheck(); } }
    else if (act === 'tweak') { tweakOpen = !tweakOpen; mountAll(); if (tweakOpen) b.closest('.bd-shell')?.querySelector('.bd-tweak-in')?.focus(); }
    else if (act === 'restore-review') void restoreReview();
    else if (act === 'save-review') {
      const cur = activeTab(), reference = previewReference(cur);
      if (!reference || cur.projectId !== projectId() || !projectId()) return;
      try {
        localStorage.setItem(reviewKey(), JSON.stringify({ ...reference, ...reviewFields(b.form), viewport: cur.viewport }));
        notify('Ponto de revisão guardado neste projeto.');
        mountAll();
      } catch { notify('Não foi possível guardar o ponto de revisão.', true); }
    }
    else if (act === 'refresh-sources') void refreshSources(true);
    else if (act === 'open-page') openUrl(b.dataset.url, { title: b.dataset.title || '', viewport: b.dataset.vp || null, openDock: !b.closest('#browser-room-slot') });
  });

  document.addEventListener('submit', async e => {
    const tunnel = e.target.closest?.('.bd-ssh');
    if (tunnel) {
      e.preventDefault(); e.stopImmediatePropagation();
      const fields = Object.fromEntries(new FormData(tunnel));
      const command = sshTunnelCommand(fields);
      const pvOrigin = getCtx?.()?.state?.previewOrigin || '';
      const pvPort = (() => { try { return Number(new URL(pvOrigin).port) || 0; } catch { return 0; } })();
      const localNum = Number(fields.local);
      if (!command || localNum === Number(location.port || 80) || (pvPort && localNum === pvPort)) return notify('Confira o servidor e escolha outra porta local (entre 1024 e 65535, fora das portas do Code Room).', true);
      tunnel.elements.command.value = command;
      tunnel.elements.command.hidden = false;
      tunnel.elements.command.select();
      const copyBtn = tunnel.querySelector('[data-bd="copy-tunnel"]');
      if (copyBtn) copyBtn.hidden = false;
      const button = tunnel.querySelector('[data-bd="open-tunnel"]');
      button.dataset.port = fields.local; button.hidden = false;
      return;
    }
    const tw = e.target.closest?.('.bd-tweak');
    if (tw) {
      e.preventDefault(); e.stopImmediatePropagation();
      const inp = tw.querySelector('.bd-tweak-in'), note = inp?.value.trim() || '';
      const cur = activeTab();
      if (!note || !cur?.url || cur.projectId !== projectId()) return;
      const review = reviewFields(tw), pid = projectId(), tabPage = pageIdentity(cur);
      const button = tw.querySelector('[type=submit]');
      button.disabled = true;
      const studio = await readStudioSelection(cur).catch(() => null);
      button.disabled = false;
      if (pid !== projectId() || activeTab() !== cur || pageIdentity(cur) !== tabPage || !tw.isConnected || tw.hidden) return;
      if (!onTweak?.({ page: studio?.composition || previewReference(cur)?.page, title: cur.title, viewport: cur.viewport || 'desktop', note,
        scene: review.scene || studio?.target, time: review.time || (studio ? `${studio.time.toFixed(3)} s (seleção do HyperFrames)` : ''), region: review.region })) return;
      tweakOpen = false; if (inp) inp.value = ''; mountAll();
      return;
    }
    const form = e.target.closest?.('.bd-bar'); if (!form) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const raw = form.querySelector('.bd-url')?.value || '';
    openUrl(raw, { openDock: !form.closest('#browser-room-slot') });
  }, true);

  return {
    isOpen: () => open,
    isFocused: () => open && expanded,
    exitFocus: () => { if (!expanded) return false; expanded = false; mountAll(); return true; },
    toggleDock,
    openUrl,
    refreshSources,
    notifyProjectUpdated,
    render: mountAll,
  };
}
