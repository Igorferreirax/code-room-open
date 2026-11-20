import { esc, pill, needsDeliveryApproval } from './views.js';
import { icon } from './icons.js';
import { deliveryList, deliveryTitle } from './views2.js';

export const mobilePages = ['home', 'tasks', 'exec', 'deliveries'];
const active = ['queued', 'waiting_dependency', 'running', 'cancelling'];
const attention = ['failed', 'blocked', 'interrupted', 'timeout', 'needs_decision'];
const scoped = ctx => ctx.state.runs.filter(t => !ctx.project || t.project?.id === ctx.project);

export function mobileNav(ctx) {
  const page = ctx.ui.asstOpen ? 'nico' : ctx.view === 'exec' ? 'tasks' : ctx.view;
  return [['home', 'home', 'Hoje'], ['tasks', 'clock', 'Tarefas'], ['deliveries', 'file', 'Entregas'], ['nico', 'chat', 'Nico']]
    .map(([id, glyph, label]) => `<button type="button" ${id === 'nico' ? 'data-act="device-nico"' : `data-nav="${id}"`} ${page === id ? 'class="on" aria-current="page"' : ''}>${icon(glyph, 20)}<span>${label}</span></button>`).join('');
}

function taskRows(tasks, fallback) {
  return tasks.length ? `<div class="mobile-rows">${tasks.map(t => `<button class="mobile-row" type="button" data-act="task" data-id="${esc(t.id)}"><span><b>${esc(deliveryTitle(t) || 'Tarefa')}</b><small class="muted">${esc(t.agent?.name || '')}</small></span>${pill(t.status)}</button>`).join('')}</div>` : `<p class="muted">${fallback}</p>`;
}

export function mobileHome(ctx) {
  const runs = scoped(ctx);
  const pending = new Set(deliveryList(ctx).filter(i => i.task.status === 'completed' && !i.task.review && needsDeliveryApproval(ctx, i.task)).map(i => i.task.id)).size;
  const running = runs.filter(t => active.includes(t.status));
  const issues = runs.filter(t => attention.includes(t.status));
  return `<div class="page mobile-page"><h1>Hoje</h1>
  <section class="card"><h2>Para revisar</h2>${pending ? `<button class="btn outline" type="button" data-act="device-review">Ver ${pending} ${pending === 1 ? 'entrega' : 'entregas'} para revisar</button>` : '<p class="muted">Nenhuma entrega esperando sua revisão.</p>'}</section>
  <section class="card"><h2>Em andamento</h2>${taskRows(running.slice(0, 5), 'Nenhuma tarefa em andamento.')}${running.length > 5 ? '<button class="linkbtn" data-nav="tasks">Ver todas as tarefas</button>' : ''}</section>
  ${issues.length ? `<section class="card"><h2>Precisa de atenção</h2>${taskRows(issues.slice(0, 3), '')}</section>` : ''}</div>`;
}

export function mobileTasks(ctx) {
  const runs = scoped(ctx);
  return `<div class="page mobile-page"><h1>Tarefas</h1><section class="card"><h2>Em andamento</h2>${taskRows(runs.filter(t => active.includes(t.status)), 'Nenhuma tarefa em andamento.')}</section><section class="card"><h2>Recentes</h2>${taskRows(runs.filter(t => !active.includes(t.status)), 'Nenhuma tarefa recente neste projeto.')}</section></div>`;
}

export function mobileExecution(ctx) {
  const t = ctx.detail;
  if (!t) return mobileTasks(ctx);
  return `<div class="page mobile-page"><button class="linkbtn" data-nav="tasks">Voltar a tarefas</button><h1>Tarefa</h1><section class="card"><h2>${esc(deliveryTitle(t) || 'Tarefa')}</h2><p class="muted">${esc(t.agent?.name || '')} · ${esc(t.project?.name || '')}</p>${pill(t.status)}
  ${t.error || t.reason ? `<p>${esc(t.error?.message || t.reason || (typeof t.error === 'string' ? t.error : 'Confira os detalhes no computador.'))}</p>` : ''}
  <div class="btn-row">${active.includes(t.status) && t.status !== 'cancelling' ? `<button type="button" class="btn outline" data-act="device-cancel" data-id="${esc(t.id)}">Cancelar tarefa</button>` : ''}${t.deliverables?.files?.some(f => f.url) ? `<button type="button" class="btn outline" data-act="device-task-delivery" data-id="${esc(t.id)}">Ver entrega</button>` : ''}</div></section></div>`;
}

export function mobileComposer() {
  return `<form id="composer" class="composer-bar" aria-label="Conversar com o Nico"><div class="composer composer-nico mobile-composer"><input type="hidden" id="target" value="assistant"><label class="sr-only" for="mission">Mensagem para o Nico</label><textarea id="mission" rows="2" maxlength="4000" placeholder="Conte o que você quer fazer…"></textarea><button class="btn send" type="submit" id="send" aria-label="Enviar mensagem">${icon('send', 19)}</button></div></form>`;
}
