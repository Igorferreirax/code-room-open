// Janela de chat única (estilo mensageiro): cabeçalho com foto e conversas, corpo conforme com quem se fala e balão minimizado. Funções puras.
import { esc, idx, targetOf } from './views.js';
import { agentAv, avatar } from './art.js';
import { mascot, moodOf, sayOf, MOODS } from './mascot.js';
import { activityEvents } from './activity.js';
import { PROV } from './assistant-ui.js';
import { liveHtml } from './live-ui.js';
import { icon } from './icons.js';

const DOT = { running: 'run', queued: 'warn', waiting_dependency: 'warn', completed: 'ok', failed: 'bad', timeout: 'bad', blocked: 'bad', cancelled: 'idle', interrupted: 'idle' };
const VERB = { running: 'trabalhando em', queued: 'na fila:', waiting_dependency: 'esperando a vez:', completed: 'concluiu', failed: 'falhou em', cancelled: 'cancelado:', interrupted: 'interrompido:', timeout: 'estourou o tempo em', blocked: 'bloqueado:' };
const provLabel = (a, p) => a?.providerNames?.[p] || PROV[p] || p || 'IA';

// Com quem a pessoa está falando agora: foto, título e subtítulo.
export function whoIs(ctx) {
  const t = targetOf(ctx), a = ctx.asst, st = ctx.state || {};
  if (t === 'assistant') { const th = a?.threads?.find(x => x.active), scope = th?.projectName ? ` · ${th.projectName}` : ''; return { kind: 'assistant', face: mascot(moodOf(a), 38), title: a?.name || 'Assistente', sub: moodOf(a) === 'pensando' ? `pensando…${scope}` : a?.briefed ? `${provLabel(a, a.provider)} · ${a.autonomy === 'pilot' ? 'piloto' : 'conversa'}${scope}` : `dormindo: apresente o Code Room a ele${scope}` }; }
  if (t.startsWith('a:')) { const ag = (st.agents || []).find(x => x.id === t.slice(2)); if (ag) return { kind: 'agent', face: agentAv(ag, idx(ctx, ag), 36), title: ag.name, sub: `${ag.role} · missão direta`, agent: ag }; }
  if (t.startsWith('t:')) { const tm = (st.teams || []).find(x => x.id === t.slice(2)); if (tm) { const first = (st.agents || []).find(x => x.id === tm.members?.[0]?.agentId); return { kind: 'team', face: first ? agentAv(first, idx(ctx, first), 36) : avatar(3, 36), title: `${/^equipe /i.test(tm.name) ? '' : 'Equipe '}${tm.name}`, sub: 'desenvolvedor → revisor · missão direta', team: tm }; } }
  if (t === 's') { const sup = ctx.supervisorAgent?.(); return { kind: 'supervisor', face: sup ? agentAv(sup, idx(ctx, sup), 36) : avatar(3, 36), title: 'Supervisor', sub: 'propõe um plano para você aceitar', agent: sup }; }
  return { kind: 'none', face: mascot('feliz', 38), title: 'Chat', sub: '' };
}

// Cabeçalho limpo: menu (☰) à esquerda com as conversas e os ajustes, rosto e nome no meio, minimizar à direita.
// Seletor de IA, modelo e esforço do Nico, à vista no topo do chat (antes a IA ficava escondida no menu e o modelo não dava para trocar).
const EFFORT_NAME = { low: 'baixo', medium: 'médio', high: 'alto', xhigh: 'máximo', max: 'máximo', minimal: 'mínimo' };
export function aiButton(ctx) {
  const a = ctx.asst || {}, scope = a.threads?.find(x => x.active)?.projectName;
  return `<button type="button" class="cw-ai-btn" data-act="asst-ai" aria-expanded="${!!ctx.ui?.aiOpen}" aria-controls="cw-ai" title="Trocar a IA, o modelo e o esforço do ${esc(a.name || 'Assistente')}">${esc(provLabel(a, a.provider))} · ${esc(a.model || 'modelo padrão')}${a.effort ? ` · ${esc(EFFORT_NAME[a.effort] || a.effort)}` : ''} ▾</button> · ${a.autonomy === 'pilot' ? 'piloto' : 'conversa'}${scope ? ` · ${esc(scope)}` : ''}`;
}
// Atalhos de modo: em vez de escolher modelo + esforço + autonomia toda vez.
export function presetOf(a = {}) { return a.autonomy === 'pilot' && a.unrestricted ? 'pilot' : a.effort === 'low' && a.autonomy !== 'pilot' ? 'fast' : 'std'; }
export function presetBar(ctx) {
  const a = ctx.asst || {}, cur = presetOf(a), dis = a.pending ? ' disabled' : '';
  const P = [['fast', 'Rápido', 'Conversa e consulta com o modelo mais leve e esforço baixo (gasta menos cota)'], ['std', 'Padrão', 'Modo piloto com modelo equilibrado e esforço médio: age nos arquivos do projeto'], ['pilot', 'Piloto autônomo', 'Roda comandos e altera arquivos sem perguntar; ponto de restauração antes de cada tarefa']];
  const label = P.find(([id]) => id === cur)[1];
  return `<details class="cw-presets"><summary class="cw-preset p-${cur} on" aria-label="Modo do ${esc(a.name || 'Assistente')}: ${label}"><i aria-hidden="true"></i>${label} ${icon('down', 12)}</summary><div class="cw-preset-options" role="group" aria-label="Escolher modo">${P.map(([id, name, tip]) => `<button type="button" aria-pressed="${cur === id}" class="cw-preset p-${id}${cur === id ? ' on' : ''}" data-act="asst-preset" data-id="${id}" title="${esc(tip)}"${dis}><i aria-hidden="true"></i>${name}</button>`).join('')}</div></details>`;
}
export function aiPanel(ctx) {
  if (!ctx.ui?.aiOpen) return '';
  const a = ctx.asst || {}, prov = ctx.ui.aiProv || a.provider, info = ctx.ui.aiModels?.[prov], same = prov === a.provider;
  const models = info?.models || [], efforts = info?.efforts || [];
  const curModel = a.models?.[prov] ?? (same ? a.model || '' : ''), curEffort = a.efforts?.[prov] ?? (same ? a.effort || '' : '');
  const hasPick = models.some(m => m.id === curModel), pickVal = hasPick ? curModel : (curModel ? `__custom__:${curModel}` : '');
  const customOption = !hasPick && curModel ? `<option value="${esc(pickVal)}" selected>Personalizado (${esc(curModel)})</option>` : '';
  return `<div class="cw-ai" id="cw-ai" role="group" aria-label="IA, modelo e esforço do Assistente">
    <label class="f small">IA<select id="asst-ai-prov">${(a.connected || []).map(p => `<option value="${esc(p)}" ${p === prov ? 'selected' : ''}>${esc(provLabel(a, p))}</option>`).join('')}</select></label>
    ${efforts.length ? `<label class="f small">Esforço<select id="asst-ai-effort"><option value="">padrão</option>${efforts.map(e => `<option value="${esc(e.id)}" ${e.id === curEffort ? 'selected' : ''}>${esc(e.label || e.id)}</option>`).join('')}</select></label>` : '<span></span>'}
    <div class="f small cw-ai-model-box"><label for="asst-ai-model">Modelo</label>${models.length ? `<select id="asst-ai-model-pick" aria-label="Escolher modelo da lista"><option value="" ${!pickVal ? 'selected' : ''}>Padrão da conta</option>${customOption}${models.map(m => `<option value="${esc(m.id)}" ${m.id === pickVal ? 'selected' : ''}>${esc(m.label || m.id)}</option>`).join('')}</select>` : ''}<input id="asst-ai-model" data-prov="${esc(prov)}" list="asst-ai-models" value="${esc(curModel)}" placeholder="${models.length ? 'ou digite outro ID (vazio = padrão)' : 'padrão da conta'}" autocomplete="off" spellcheck="false"><datalist id="asst-ai-models">${models.map(m => `<option value="${esc(m.id)}">${esc(m.label || m.id)}</option>`).join('')}</datalist></div>
    <p class="small muted">${info ? (models.length ? 'Escolha um modelo da lista acima ou escreva outro ID; vazio usa o padrão da conta.' : 'Não achei a lista de modelos desta IA; escreva o nome ou deixe vazio.') : 'Carregando os modelos…'} Vale a partir da próxima mensagem; esforço maior gasta mais cota.</p>
    <label class="f check small cw-free"><input type="checkbox" id="asst-ai-free" ${a.unrestricted ? 'checked' : ''}> Executar sem perguntar (modo irrestrito, só no Piloto)</label>
    <div class="btn-row"><button type="button" class="btn sm" data-act="asst-ai-save">Usar</button><button type="button" class="btn ghost sm" data-act="asst-ai">Cancelar</button></div></div>`;
}
export function chatHeaderHtml(ctx) {
  const w = whoIs(ctx), a = ctx.asst, threads = w.kind === 'assistant' ? (a?.threads || []) : [], menuOpen = !!ctx.ui.cwMenu && w.kind === 'assistant';
  if (ctx.whoami === 'device') return `<div class="cw-top"><button type="button" class="iconbtn" data-act="cw-menu" aria-expanded="${menuOpen}" aria-label="Conversas">${icon('menu', 20)}</button><span class="cw-face">${w.face}</span><div class="cw-who"><b id="chat-title">${esc(w.title)}</b><small>${a?.pending ? 'Respondendo…' : 'Assistente'}</small></div><button type="button" class="iconbtn" data-act="chat-min" aria-label="Fechar Nico">${icon('x', 22)}</button></div>${menuOpen ? `<div class="cw-drawer" aria-label="Conversas"><div class="cw-dr-h"><b>Conversas</b><button type="button" class="btn sm" data-act="asst-new-thread">Nova</button></div><ul class="cw-dr-list">${threads.map(t => `<li><button type="button" class="cw-dr-item" data-act="asst-thread" data-id="${esc(t.id)}" aria-current="${t.active ? 'true' : 'false'}">${esc(t.title)}</button></li>`).join('')}</ul></div><button type="button" class="cw-scrim" data-act="cw-menu" aria-label="Fechar conversas" tabindex="-1"></button>` : ''}`;
  const list = threads.length ? `<ul class="cw-dr-list" role="list">${threads.map(t => `<li class="${t.active ? 'on' : ''}">${ctx.ui.renameId === t.id ? `<input class="cw-rename" data-rename="${esc(t.id)}" value="${esc(t.title)}" maxlength="40" aria-label="Nome da conversa">` : `<button type="button" class="cw-dr-item" data-act="asst-thread" data-id="${esc(t.id)}" aria-current="${t.active ? 'true' : 'false'}" title="${esc(t.title)}">${icon('chat', 16)}<span>${esc(t.title)}</span>${t.waiting ? '<i class="cw-wait" aria-label="esperando resposta"></i>' : ''}</button>`}${ctx.ui.renameId !== t.id ? `<button type="button" class="cw-x" data-act="asst-thread-rename" data-id="${esc(t.id)}" aria-label="Renomear a conversa ${esc(t.title)}" title="Renomear">✎</button>` : ''}${threads.length > 1 ? `<button type="button" class="cw-x" data-act="asst-thread-del" data-id="${esc(t.id)}" aria-label="Apagar a conversa ${esc(t.title)}" title="Apagar">×</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted small">Nenhuma conversa ainda.</p>';
  const asstOn = w.kind === 'assistant' && a?.briefed, pilot = a?.autonomy === 'pilot';
  const modeBtn = asstOn ? `<button type="button" class="cw-mode${pilot ? ' on' : ''}" role="switch" aria-checked="${pilot}" data-act="asst-autonomy" data-id="${pilot ? 'ask' : 'pilot'}" title="${pilot ? 'Modo piloto ligado: o Assistente trabalha como a sua IA no terminal. Clique para voltar à conversa.' : 'Modo conversa: o Assistente só conversa e propõe. Clique para ligar o modo piloto.'}" ${a.pending ? 'disabled' : ''}><span class="cw-sw" aria-hidden="true"></span><span>${pilot ? 'Piloto' : 'Conversa'}</span></button>` : '';
  const voiceBtn = asstOn && ctx.voice?.tts ? `<button type="button" class="cw-mode cw-voice${ctx.prefs?.voiceReply ? ' on' : ''}" role="switch" aria-checked="${!!ctx.prefs?.voiceReply}" data-act="voice-toggle" title="${ctx.prefs?.voiceReply ? 'Lendo um resumo das respostas em voz alta. Clique para desligar.' : 'Ler um resumo das respostas em voz alta.'}"><span class="cw-sw" aria-hidden="true"></span><span>Voz</span></button>` : '';
  const notify = w.kind === 'assistant' ? `<button type="button" class="cw-mode${ctx.prefs?.desktopNotify ? ' on' : ''}" role="switch" aria-checked="${!!ctx.prefs?.desktopNotify}" data-act="notify-toggle" title="Avisos do Windows: lote concluído, falha ou resposta do Assistente com o app em segundo plano"><span class="cw-sw" aria-hidden="true"></span><span>Avisos do Windows</span></button>` : '';
  const reset = asstOn ? `<button type="button" class="btn ghost sm cw-dr-reset" data-act="asst-reset">${icon('trash', 16)} Limpar esta conversa</button>` : '';
  const drawer = menuOpen ? `<div class="cw-drawer" id="cw-drawer" role="dialog" aria-label="Conversas e ajustes"><div class="cw-dr-h"><b>Conversas</b><button type="button" class="btn sm" data-act="asst-new-thread">${icon('plus', 16)} Nova</button></div>${list}
    ${asstOn ? `<div class="cw-dr-h"><b>Ajustes</b></div><div class="cw-dr-set">${modeBtn}${voiceBtn}${notify}${reset}</div>` : `<div class="cw-dr-set">${notify}</div>`}</div><button type="button" class="cw-scrim" data-act="cw-menu" aria-label="Fechar o menu" tabindex="-1"></button>` : '';
  const menuBtn = w.kind === 'assistant' ? `<button type="button" class="iconbtn cw-menu-btn" data-act="cw-menu" aria-expanded="${menuOpen}" aria-controls="cw-drawer" aria-label="Conversas e ajustes" title="Conversas e ajustes">${icon('menu', 20)}${threads.some(t => t.waiting && !t.active) ? '<i class="cw-wait" aria-hidden="true"></i>' : ''}</button>` : '';
  const pipBtn = w.kind === 'assistant' ? `<button type="button" class="iconbtn" data-act="nico-pip" aria-label="Destacar Nico flutuante" title="Destacar Nico flutuante (continua visível mesmo com o Code Room minimizado)">⧉</button>` : '';
  return `<div class="cw-top">${menuBtn}<span class="cw-face">${w.face}</span><div class="cw-who"><b id="chat-title">${esc(w.title)}${w.kind === 'assistant' ? ` <button type="button" class="cw-rename-btn" data-act="asst-rename" aria-label="Mudar o nome do Assistente" title="Mudar o nome do Assistente">✎</button>` : ''}</b><small>${w.kind === 'assistant' && asstOn ? `<span class="cw-online${a.pending ? ' busy' : ''}" aria-hidden="true"></span>` : ''}${w.kind === 'assistant' && asstOn && !a.pending ? aiButton(ctx) : esc(w.sub)}</small></div>${pipBtn}<button type="button" class="iconbtn cw-dock" data-act="ws-nico-dock" aria-pressed="${ctx.ui.wsDocked}" aria-label="${ctx.ui.wsDocked ? 'Soltar o Nico (janela flutuante)' : 'Encaixar o Nico à direita'}" title="${ctx.ui.wsDocked ? 'Soltar (flutuante)' : 'Encaixar à direita'}">${ctx.ui.wsDocked ? '⇱' : '⇥'}</button><button type="button" class="iconbtn" data-act="chat-min" aria-label="Minimizar o chat" title="Minimizar">–</button></div>${w.kind === 'assistant' && asstOn && !ctx.ui.aiOpen ? presetBar(ctx) : ''}${w.kind === 'assistant' && asstOn ? aiPanel(ctx) : ''}${drawer}`;
}

// Simulação da missão de equipe (não cria nada, não chama IA): mostra o que bloqueia, o que merece atenção e o que cada agente poderá fazer.
export function simHtml(ctx) {
  const r = ctx.sim, btn = '<button type="button" class="btn ghost sm" data-act="sim-flow">Simular antes de rodar</button>';
  if (!r) return `<div class="cw-sim"><div class="btn-row">${btn}</div><p class="muted small">Escreva a missão abaixo e simule: o Code Room confere equipe, agentes, IA instalada e permissões sem gastar cota.</p></div>`;
  if (r === 'busy') return '<div class="cw-sim"><p class="muted small" role="status">Conferindo…</p></div>';
  if (r.error) return `<div class="cw-sim"><p class="upd-err small" role="alert">${esc(r.error)}</p><div class="btn-row">${btn}</div></div>`;
  return `<div class="cw-sim"><div class="cw-sim-h"><span class="pill ${r.ok ? 'ok' : 'bad'}">${r.ok ? 'Pode rodar' : 'Há problemas'}</span> <small class="muted">${esc(r.tasks.min === r.tasks.max ? r.tasks.min : `${r.tasks.min} a ${r.tasks.max}`)} tarefa(s)</small></div>
    ${r.problems.length ? `<ul class="plain sim-bad">${r.problems.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${r.warnings.length ? `<ul class="plain sim-warn">${r.warnings.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${r.steps.map(s => `<p class="small"><b>${esc(s.role)}: ${esc(s.agent)}</b>${s.provider ? ` <span class="muted">(${esc(s.provider)})</span>` : ''}<br><span class="muted">${s.grants.length ? esc(s.grants.join(' · ')) : ''}</span></p>`).join('')}
    <p class="muted small">${esc(r.note)}</p><div class="btn-row">${btn}</div></div>`;
}

// O que você pediu a esta equipe ou agente pelo chat, com o andamento. Antes, depois de enviar a missão o texto sumia da tela.
const RUNNING = ['running', 'queued', 'waiting_dependency', 'starting', 'cancelling'], STOPPED = ['failed', 'interrupted', 'blocked'];
export function sentHtml(ctx, key) {
  const list = (ctx.ui?.sent || {})[key] || []; if (!list.length) return '';
  const runs = ctx.state?.runs || [], hmTxt = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const stat = m => {
    const mine = m.flowId ? runs.filter(r => r.flowId === m.flowId) : m.taskId ? runs.filter(r => r.id === m.taskId) : []; if (!mine.length) return ['Enviada', null];
    const act = mine.find(r => RUNNING.includes(r.status)); if (act) return [`Em andamento: ${esc(act.agent?.name || '')}`, act.id];
    const bad = mine.find(r => STOPPED.includes(r.status)); if (bad) return ['Parou: abra para ver o motivo', bad.id];
    const last = mine[mine.length - 1]; if ((last.unblock || []).some(u => u.kind !== 'never')) return ['Concluída, mas o agente foi bloqueado: abra para liberar', last.id];
    return ['Concluída', last.id];
  };
  return `<div class="cw-sent"><h3 class="small">Você pediu</h3>${list.map((m, i) => { const [label, id] = stat(m); return `<div class="cw-sent-item"><p>${esc(m.text)}</p><small class="muted">${hmTxt(m.at)} · ${label}</small>${id ? ` <button type="button" class="link" data-act="task" data-id="${esc(id)}">Abrir</button>` : ''} <button type="button" class="link" data-act="routine-from-sent" data-id="${esc(key)}" data-i="${i}" title="Cria uma rotina que repete este pedido todo dia">Repetir todo dia</button></div>`; }).join('')}</div>`;
}

// Corpo para quem não é o Assistente: estado e atividade do agente ou da equipe (o resultado de verdade aparece em Tarefas).
export function targetBodyHtml(ctx) {
  const w = whoIs(ctx), st = ctx.state || {};
  if (w.kind === 'none') return '<p class="muted">Crie um agente em <button type="button" class="linkbtn" data-nav="agents">Agentes</button> para dar missões, ou fale com o Assistente.</p>';
  const ids = w.kind === 'agent' || w.kind === 'supervisor' ? (w.agent ? [w.agent.id] : []) : (w.team?.members || []).map(m => m.agentId);
  const ev = ids.length ? activityEvents(ctx, { agentIds: ids, limit: 8 }) : [];
  const status = w.agent ? `<p class="small">${esc(ctx.agentStatus(w.agent).label)}</p>` : '';
  const rows = ev.map(e => `<li><span class="dot d-${DOT[e.status] || 'idle'}"></span><button type="button" class="link" data-act="task" data-id="${esc(e.id)}"><b>${esc(e.agent)}</b> ${esc(VERB[e.status] || e.status)} <span class="muted">“${esc(e.text)}”</span></button><small class="muted"> ${esc(e.ago)}</small></li>`).join('');
  const live = w.kind === 'agent' || w.kind === 'supervisor' ? liveHtml(ctx.live) : '';
  return `<div class="cw-direct"><p><b>Missão direta.</b> Escreva abaixo o que ${w.kind === 'team' ? 'a equipe' : 'o agente'} deve fazer. Use <code>/skill</code> para anexar uma skill (agente) e o clipe para critérios de conclusão. O resultado aparece em <button type="button" class="linkbtn" data-nav="tasks">Tarefas</button>.</p>${status}
    ${w.kind === 'team' ? simHtml(ctx) : ''}${sentHtml(ctx, String(targetOf(ctx)))}${live}
    <h3 class="small">Atividade recente</h3>${rows ? `<ul class="dots-list activity-list">${rows}</ul>` : '<p class="muted small">Ainda sem atividade.</p>'}</div>`;
}

export const bubbleHtml = (ctx, { unread = false, busy = false, alert = false, say = '' } = {}) => `${say ? `<span class="cb-say" role="status">${esc(say)}</span>` : ''}<span class="cb-face" data-mood="${moodOf(ctx.asst, { unread })}">${mascot(moodOf(ctx.asst, { unread }), 48)}</span>${busy ? '<span class="cb-busy" aria-hidden="true"></span>' : ''}${unread ? '<span class="cb-dot" role="status" aria-label="Resposta nova"></span>' : alert ? '<span class="cb-dot cb-alert" role="status" aria-label="O Assistente notou algo"></span>' : ''}`;
