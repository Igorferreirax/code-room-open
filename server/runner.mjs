import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { command, normalize, classifyFailure, deniedTool, labelUsage, quietStderr } from './connectors.mjs';
import { scanSkills } from './skills.mjs';
import { transition, settleDependents } from './tasks.mjs';
import { snapshot, diffSnapshots } from './deliverables.mjs';
import { buildFolderUndo } from './folder-undo.mjs';
import { captureTaskCheckpoint, captureFileBackup } from './task-checkpoint.mjs';
import { pickFallbackProvider } from './alethe-playbook.mjs';
import { validateTaskArtifacts } from './quality-gates.mjs';
import { killTree, alive, processIdentity } from './procs.mjs';
import { buildPrompt, emptyContext } from './context.mjs';
import { blockFor as obsidianBlock } from './obsidian.mjs';
import { prepareReferences } from './referencias.mjs';
import { createWorktree } from './worktree.mjs';
import { claudeFromEvent, invalidateCodexLimits } from './usage.mjs';
import { browserNote } from './browseruse.mjs';
import { suggestUnblocks } from './unblock.mjs';
import { tokenBudget } from './economy.mjs';
import { getSpec, isCustom } from './providers.mjs';
import { approvals } from './approvals.mjs';
import { liveWorkDirs, workDirsBlock } from './workdirs.mjs';

export const DEFAULT_CONCURRENCY = { global: 1, provider: { codex: 1, claude: 1, agy: 1, hermes: 1 }, video: 1 };
const overlap = (a, b) => a === b || a.startsWith(b + sep) || b.startsWith(a + sep);
const now = () => new Date().toISOString();
const fail = (failureKind, message) => Object.assign(new Error(message), { failureKind });
export const isAssistantTask = t => String(t?.agent?.id || '').startsWith('assistant-');

export class Runner {
  // hooks.handoffsFor(task) → mensagens de passagem; hooks.onFinal(task) → orquestração depois do estado final.
  constructor(store, { launch = spawn, buildCommand = command, executorId = `exec-${randomUUID().slice(0, 8)}`, extraEnv = {}, heartbeatMs = 5000, staleMs = 30000, cancelDeadlineMs = 10000, hooks = {}, worktreeDir = null, backupDir = null, availableProviders = () => new Set(), scanSkillsFn = scanSkills } = {}) {
    Object.assign(this, { store, launch, buildCommand, executorId, extraEnv, heartbeatMs, staleMs, cancelDeadlineMs, hooks, worktreeDir, backupDir, availableProviders, scanSkillsFn });
    this.active = new Map(); this.pumping = false; this.again = false; this.timer = null;
  }
  // Cópias de segurança do modo irrestrito: ficam 7 dias (depois disso, só o Git restaura).
  async pruneBackups(days = 7) {
    const { readdir, stat } = await import('node:fs/promises'); let names = []; try { names = await readdir(this.backupDir); } catch { return; }
    for (const n of names) { const p = join(this.backupDir, n); try { if (Date.now() - (await stat(p)).mtimeMs > days * 86400000) await rm(p, { recursive: true, force: true }); } catch {} }
  }
  async start() {
    await this.recover({ force: true });
    this.timer = setInterval(() => { this.store.heartbeat(this.executorId); this.recover({ force: false }).catch(() => {}); }, this.heartbeatMs);
    this.timer.unref?.();
    return this.pump();
  }
  stop() { clearInterval(this.timer); }

  concurrency() { return { ...DEFAULT_CONCURRENCY, ...(this.store.get('settings', 'concurrency') || {}), provider: { ...DEFAULT_CONCURRENCY.provider, ...(this.store.get('settings', 'concurrency')?.provider || {}) } }; }
  paused() { return !!this.store.get('settings', 'queue')?.paused; }
  // Orçamento local sobre o custo REPORTADO pelos provedores (referência de API, não é fatura): não garante teto de cobrança externa.
  budget() {
    const l = this.store.get('settings', 'limits') || {}, since = Date.now() - (l.budgetDays || 30) * 86400000;
    const spent = this.store.list('tasks').filter(t => t.usage?.cost != null && Date.parse(t.updatedAt) >= since).reduce((n, t) => n + t.usage.cost, 0);
    return { enabled: !!l.budgetEnabled, usd: l.budgetUsd ?? null, days: l.budgetDays || 30, spentUsd: spent, reached: !!l.budgetEnabled && l.budgetUsd != null && spent >= l.budgetUsd, tokens: tokenBudget(this.store) };
  }
  event(id, event) { return this.store.event(id, { ...event, text: event.text?.slice(0, 24000), at: now() }); }

  // Executor perdido: claim de outro executor com heartbeat vencido (ou qualquer claim antigo na partida, quando "force").
  async recover({ force }) {
    for (const claim of this.store.claims()) {
      if (claim.executorId === this.executorId) continue;
      if (!force && Date.now() - claim.heartbeat < this.staleMs) continue;
      await this.recoverClaim(claim);
    }
    for (const t of this.store.list('tasks')) {
      if (['running', 'cancelling'].includes(t.status) && !this.active.has(t.id) && !this.store.claims().some(c => c.taskId === t.id)) {
        transition(this.store, t, 'interrupted', { reason: 'Executor perdido: nenhuma execução responsável por esta tarefa.' });
        settleDependents(this.store, t.id); this.hooks.onFinal?.(t);
      }
    }
  }
  async recoverClaim(claim) {
    const attempt = this.store.get('runs', claim.attemptId), task = this.store.get('tasks', claim.taskId);
    let orphan = null;
    // Só encerra um processo órfão se o PID ainda for o mesmo que iniciamos (nome e hora de criação conferem).
    if (attempt?.pid && alive(attempt.pid)) {
      const id = await processIdentity(attempt.pid);
      const created = id?.createdAt ? Date.parse(id.createdAt) : NaN;
      if (id && Math.abs(created - attempt.spawnedAt) < 15000) orphan = { pid: attempt.pid, ...(await killTree(attempt.pid, { deadlineMs: this.cancelDeadlineMs })) };
      else orphan = { pid: attempt.pid, skipped: 'PID reaproveitado por outro processo; nada foi encerrado.' };
    }
    const reason = 'Serviço reiniciado durante a execução. Os efeitos no projeto são incertos: confira os arquivos antes de repetir.';
    if (attempt && ['running', 'starting'].includes(attempt.status)) {
      Object.assign(attempt, { status: 'interrupted', endedAt: now(), failureKind: 'interrupted', error: reason, orphan });
      this.store.put('runs', attempt); this.event(attempt.id, { type: 'status', text: 'interrupted', orphan });
    }
    this.store.release(claim.taskId);
    if (task && ['running', 'cancelling'].includes(task.status)) {
      transition(this.store, task, 'interrupted', { reason });
      settleDependents(this.store, task.id); this.hooks.onFinal?.(task);
    }
  }

  canStart(task, limits) { return !this.blockReason(task, limits); }
  // Por que a tarefa ainda não começou ('' = pode começar). A mesma regra que a fila usa, em texto para a tela.
  // O Nico tem uma via própria: não entra no limite de tarefas simultâneas nem por IA (antes, uma tarefa de agente
  // rodando deixava o Nico em "pensando…" sem dizer por quê), e também não ocupa vaga das tarefas dos agentes.
  blockReason(task, limits = this.concurrency()) {
    const label = e => isAssistantTask(e.task) ? 'o Nico' : `“${String(e.task.objective || '').replace(/\s+/g, ' ').slice(0, 50)}” (${e.task.agent.name})`;
    const all = [...this.active.values()];
    if (isAssistantTask(task)) {
      const other = all.find(e => isAssistantTask(e.task));
      return other ? 'O Nico ainda está terminando a resposta anterior.' : '';
    }
    const entries = all.filter(e => !isAssistantTask(e.task));
    if (entries.length >= limits.global) return `Limite de ${limits.global} tarefa(s) ao mesmo tempo: esperando ${label(entries[0])} terminar. Dá para aumentar em Consumo e limites.`;
    const provider = task.agent.provider, same = entries.filter(e => e.task.agent.provider === provider);
    if (same.length >= (limits.provider[provider] ?? 1)) return `Limite de ${limits.provider[provider] ?? 1} tarefa(s) por vez nesta IA: esperando ${label(same[0])} terminar.`;
    const writer = task.agent.mode === 'write';
    // Tarefa isolada em worktree trabalha numa cópia própria: não trava nem é travada pela pasta do projeto.
    if (!task.isolate) for (const e of all) if (!e.task.isolate && overlap(e.task.project.path, task.project.path) && (writer || e.task.agent.mode === 'write')) return `Outra tarefa está mexendo na mesma pasta: esperando ${label(e)} terminar (ou use “Isolar em worktree”).`;
    if (task.agent.capabilities?.includes('video.render') && entries.filter(e => e.task.agent.capabilities?.includes('video.render')).length >= limits.video) return 'Só um render de vídeo por vez: esperando o anterior terminar.';
    return '';
  }
  // Motivo de espera de uma tarefa na fila (pausa, orçamento ou limite).
  whyWaiting(task) {
    if (!task || task.status !== 'queued') return '';
    if (this.paused() && !isAssistantTask(task)) return 'Novas tarefas estão pausadas. Retome em Tarefas › Retomar novas tarefas.';
    if ((b => b.reached || b.tokens.reached)(this.budget())) return 'O limite de gasto configurado foi atingido (Consumo e limites).';
    return this.blockReason(task);
  }
  async pump() {
    if (this.pumping) { this.again = true; return; }
    this.pumping = true;
    try {
      do {
        this.again = false;
        if ((b => b.reached || b.tokens.reached)(this.budget())) break;
        const limits = this.concurrency(), paused = this.paused();   // pausado: só o Nico continua respondendo (conversa, não tarefa nova de agente)
        const queued = this.store.list('tasks').filter(t => t.status === 'queued' && (!paused || isAssistantTask(t))).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt));
        for (const t of queued) if (this.canStart(t, limits)) this.begin(t);
      } while (this.again);
    } finally { this.pumping = false; }
  }

  // Parte síncrona: claim, tentativa e estado "running" ficam registrados antes de qualquer espera.
  begin(task) {
    const attempt = { id: randomUUID(), taskId: task.id, n: task.attemptCount + 1, status: 'starting', executorId: this.executorId, provider: task.agent.provider, modelRequested: task.agent.model || null, modelReported: null, sessionId: null, pid: null, spawnedAt: null, startedAt: now(), endedAt: null, durationMs: null, exitCode: null, failureKind: null, error: null, answer: '', usage: null };
    if (!this.store.claim(task.id, attempt.id, this.executorId)) return;
    this.store.put('runs', attempt);
    transition(this.store, task, 'running', { attempts: [...task.attempts, attempt.id], attemptCount: attempt.n, currentAttemptId: attempt.id, reason: null, error: null });
    const entry = { task, attempt, child: null, cancelled: false, timedOut: false, timer: null, killed: null };
    this.active.set(task.id, entry);
    this.execute(entry).catch(e => this.settle(entry, { error: e }));
  }
  save(attempt) { this.store.put('runs', attempt); }

  async execute(entry) {
    const { task, attempt } = entry;
    let root;
    try { root = await realpath(task.project.path); } catch { throw fail('invalid_directory', 'A pasta do projeto não existe ou não está acessível.'); }
    if (root !== task.project.path) throw fail('invalid_directory', 'O caminho do projeto mudou. Cadastre-o novamente antes de executar.');
    if (task.extraDir) {
      let current; try { current = await realpath(task.extraDir); } catch { throw fail('invalid_directory', 'A pasta extra autorizada não está mais acessível.'); }
      if (current !== task.extraDir) throw fail('invalid_directory', 'A pasta extra autorizada mudou de destino. Envie a tarefa novamente para autorizar o novo caminho.');
    }
    const agent = task.agent;
    if (task.isolate) {
      if (!this.worktreeDir) throw fail('worktree_unavailable', 'Isolamento por worktree não está configurado neste executor.');
      const wt = await createWorktree(root, task.id, this.worktreeDir);
      entry.isolation = { branch: wt.branch, worktree: wt.worktree, repo: wt.repo };
      this.event(attempt.id, { type: 'diagnostic', text: `Executando em worktree isolado, branch ${wt.branch}. Nada é mesclado sozinho; revise e integre a branch.` });
      root = wt.dir;
    }
    // Skills do agente + as que você chamou com "/" nesta missão. Qualquer skill vale para qualquer agente: o texto entra no prompt.
    const wantIds = [...new Set([...(agent.skillIds || []), ...(task.extraSkillIds || [])])];
    const selected = wantIds.length ? (await this.scanSkillsFn(root, { extraRoots: this.store.get('settings', 'skillRoots')?.roots || [] })).filter(s => wantIds.includes(s.id)) : [];
    if (selected.length !== wantIds.length) throw fail('skill_unavailable', 'Uma skill escolhida não está mais disponível. Edite o agente ou escolha outra.');
    const obs = await obsidianBlock(this.store, task, agent);   // notas do Obsidian da pessoa (só se ela ligou o vínculo)
    const refs = await prepareReferences(this.store, task, root);   // cópia somente leitura das pastas de referência do projeto (antes do snapshot: não conta como entrega)
    // Pastas liberadas do projeto (uso direto, como no terminal). Hermes é remoto e projetos Financeiro não usam pastas externas.
    const wdl = (agent.provider === 'hermes' || task.project?.area === 'Financeiro') ? { ok: [], missing: [] } : await liveWorkDirs(this.store.get('projects', task.project?.id)?.workDirs);
    if (wdl.missing.length) this.event(attempt.id, { type: 'diagnostic', text: `Pasta liberada não encontrada (ignorada): ${wdl.missing.join(', ')}` });
    const maxChars = isCustom(agent.provider) && getSpec(agent.provider)?.promptVia === 'arg' ? 23000 : Infinity;
    const { prompt, warnings } = await buildPrompt({ task, agent, projectContext: this.store.get('contexts', task.project.id) || emptyContext(task.project.id), skills: selected, handoffs: this.hooks.handoffsFor?.(task) ?? [], workRoot: root, extra: [obs.text, refs.text, workDirsBlock(wdl.ok)].filter(Boolean).join('\n\n'), maxChars });
    this.event(attempt.id, { type: 'context', text: `Prompt de ${prompt.length} caracteres. Skills incluídas: ${selected.map(s => s.name).join(', ') || 'nenhuma'}. Contexto do projeto: ${prompt.includes('# Contexto do projeto') ? 'sim' : 'não'}. Material de outros agentes: ${prompt.includes('# Material recebido') ? 'sim' : 'não'}.${obs.n ? ` Obsidian: ${obs.n} nota(s) de referência.` : ''}${refs.n ? ` Pastas de referência: ${refs.n}.` : ''}${browserNote(task.agent?.browser)}` });
    for (const w of warnings) this.event(attempt.id, { type: 'diagnostic', text: `Aviso de contexto: ${w}` });
    if (entry.cancelled) throw fail('cancelled', 'Cancelada antes de iniciar o processo.');
    if (task.project?.area === 'Financeiro') {
      if (agent.web || (agent.browser && agent.browser !== 'off') || (agent.mcpTools || []).length || agent.provider === 'agy' || agent.provider === 'hermes' || isCustom(agent.provider) || agent.unrestricted) {
        throw fail('finance_policy', 'Projeto financeiro: ferramenta, navegador, MCP, IA externa ou modo irrestrito bloqueado por segurança.');
      }
    }
    if (agent.browser === 'isolado') entry.browserOutputDir = await mkdtemp(join(tmpdir(), 'code-room-browser-'));
    if (task.extraDir && agent.mode === 'write') entry.opsLog = join(tmpdir(), `code-room-ops-${attempt.id}.jsonl`);
    const allowFree = !!agent.unrestricted && agent.mode === 'write' && task.project?.area !== 'Financeiro' && task.project?.id !== 'assistant-internal';
    const cmd = this.buildCommand(agent, prompt, { resumeId: task.resume?.sessionId || null, cwd: root, extraDir: task.extraDir, imagePath: task.imagePath || null, browserOutputDir: entry.browserOutputDir || null, opsLog: entry.opsLog || null, timeoutMs: task.limits.timeoutMs, approvalTask: task.project?.area === 'Financeiro' ? null : task.id, workDirs: wdl.ok, unrestricted: allowFree });
    if (task.resume) this.event(attempt.id, { type: 'diagnostic', text: `Continuando a conversa: sessão ${task.resume.sessionId.slice(0, 8)}… da tarefa ${task.resume.fromTask.slice(0, 8)}… (mesmo provedor).` });
    const before = await snapshot(root);
    if (agent.mode === 'write' && !task.isolate && task.project?.id !== 'assistant-internal') {
      const free = !!agent.unrestricted && task.project?.area !== 'Financeiro';
      entry.checkpoint = await captureTaskCheckpoint(root);
      // Modo irrestrito sem Git (ou com o Git falhando): cópia dos arquivos antes de começar.
      let why = entry.checkpoint ? '' : 'o ponto de restauração do Git não pôde ser gravado';
      if (!entry.checkpoint && free) {
        if (!this.backupDir) why = 'a pasta de cópias de segurança não está configurada';
        else {
          await this.pruneBackups().catch(() => {});
          const cp = await captureFileBackup(root, join(this.backupDir, task.id)).catch(e => ({ available: false, kind: 'copy', reason: `a cópia de segurança falhou (${e.message})` }));
          if (cp?.available) entry.checkpoint = cp;
          else { why = cp?.reason || 'a cópia de segurança falhou'; await rm(join(this.backupDir, task.id), { recursive: true, force: true }).catch(() => {}); }
        }
      }
      // O ponto cobre só a pasta do projeto. Pastas liberadas e a pasta extra ficam de fora: dizer isso claramente.
      const outside = [...(wdl.ok || []).map(w => w.path || w), task.extraDir].filter(Boolean);
      if (entry.checkpoint) entry.checkpoint = { ...entry.checkpoint, covers: [root], notCovered: outside };
      if (free && !entry.checkpoint) {
        throw fail('checkpoint_unavailable', `Modo irrestrito bloqueado: ${why}. Sem ponto de restauração a IA não começa. Pasta que precisava ser coberta: ${root}. Saídas: use um projeto com Git, uma pasta menor, a opção "Executar em worktree isolado" (o agente trabalha numa cópia do repositório e nada é mesclado sozinho) ou desligue o modo irrestrito deste agente.`);
      }
      if (free) this.event(attempt.id, { type: 'diagnostic', text: `Modo irrestrito: ${entry.checkpoint.kind === 'copy' ? `cópia de segurança de ${entry.checkpoint.files} arquivo(s)` : 'ponto de restauração do Git'} gravado antes de começar. Coberto: ${root}.${outside.length ? ` Fora do ponto de restauração (Reverter não desfaz): ${outside.join(', ')}.` : ''}` });
    }
    let externalBefore = task.extraDir ? await snapshot(task.extraDir, { strict: true }) : null;
    if (externalBefore && !externalBefore.complete) {   // pasta grande (ex.: Área de Trabalho): acompanha o primeiro nível em vez de recusar a tarefa
      const top = await snapshot(task.extraDir, { strict: true, shallow: true });
      if (top.complete) { this.event(attempt.id, { type: 'diagnostic', text: `A pasta extra é grande (${externalBefore.reason || 'leitura incompleta'}). Nesta execução o Code Room registra só os arquivos e pastas do primeiro nível dela; mudanças dentro das subpastas não aparecem na lista.` }); externalBefore = top; }
    }
    if (externalBefore && !externalBefore.complete) throw fail('external_snapshot_unavailable', `Não foi possível acompanhar as mudanças na pasta extra: ${externalBefore.reason || 'leitura incompleta'}. Escolha uma pasta menor ou mais específica.`);
    attempt.spawnedAt = Date.now();
    const child = this.launch(cmd.file, cmd.args, { cwd: root, env: { ...process.env, ...this.extraEnv }, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    entry.child = child; attempt.pid = child.pid ?? null; attempt.status = 'running'; this.save(attempt);
    this.event(attempt.id, { type: 'status', text: 'running', pid: attempt.pid });
    entry.timer = setTimeout(() => { entry.timedOut = true; this.terminate(entry); }, task.limits.timeoutMs);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    let buffer = '', stderr = '', line = 0, errorText = null;
    const consume = text => {
      let raw;
      if (agent.provider.startsWith('x-')) {   // IA conectada pela pessoa: a saída é texto puro, cada linha é parte da resposta
        const t = text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').trimEnd(); if (!t.trim()) return;
        this.event(attempt.id, { type: 'answer', text: t, eventId: `${attempt.id}:${++line}` }); attempt.answer = (attempt.answer + String.fromCharCode(10) + t).trim().slice(-200000); return;
      }
      try { raw = JSON.parse(text); } catch { return; }
      if (raw.type === 'rate_limit_event' && agent.provider === 'claude') { const v = claudeFromEvent(raw.rate_limit_info); if (v) this.store.put('settings', { id: 'limits:claude', windows: v.windows, observedAt: v.observedAt, source: 'última execução do Claude Code' }); return; }
      for (const e of [].concat(normalize(agent.provider, raw) || [])) {  // um evento do provedor pode virar vários (sessão, resposta, uso)
        this.event(attempt.id, { ...e, eventId: `${attempt.id}:${++line}` });
        if (e.type === 'error') errorText = e.text;
        if (['answer', 'result'].includes(e.type)) attempt.answer = (attempt.answer + '\n' + e.text).trim().slice(-200000);
        if (e.type === 'session') attempt.sessionId = e.text;
        if (e.model) attempt.modelReported = e.model;
        if (e.usage) attempt.usage = labelUsage(agent.provider, e.usage);
        if (e.denials) attempt.denials = e.denials;   // o que o Claude negou por falta de liberação (vira sugestão “Liberar”)
        if (['session', 'usage', 'error', 'result'].includes(e.type)) this.save(attempt);
      }
    };
    const finished = new Promise(resolve => {
      child.stdout.on('data', chunk => { buffer += chunk; if (buffer.length > 2000000) { errorText = 'Evento excedeu o limite de tamanho.'; this.terminate(entry); return; } const lines = buffer.split('\n'); buffer = lines.pop(); lines.forEach(consume); });
      child.stderr.on('data', c => { stderr = (stderr + c).slice(-16000); });
      child.stdin.on('error', () => {});
      child.on('error', error => resolve({ spawnError: error }));
      // "close" espera todos os pipes; um neto de processo pode segurá-los. Encerramos no "exit", com tolerância para drenar a saída.
      const done = (code, signal) => { if (buffer) { const rest = buffer; buffer = ''; consume(rest); } resolve({ code, signal }); };
      child.on('close', done);
      child.on('exit', (code, signal) => setTimeout(() => done(code, signal), 1500));
    });
    child.stdin.end(cmd.input);
    const outcome = await finished;
    await this.settle(entry, { ...outcome, errorText, stderr, root, before, externalBefore });
  }

  // Fecha a tentativa e a tarefa. Falhas ficam com um failureKind que explica o que corrigir.
  async settle(entry, o) {
    const { task, attempt } = entry;
    clearTimeout(entry.timer);
    if (!this.active.has(task.id)) return;
    // Outro executor já recuperou esta tarefa (ex.: serviço reiniciado): não sobrescrever o estado dele.
    if (!['running', 'cancelling'].includes(this.store.get('tasks', task.id)?.status)) { this.active.delete(task.id); return; }
    if (entry.killPromise) await entry.killPromise;
    let status = 'completed', failureKind = null, error = null;
    const stderr = quietStderr(o.stderr || '');
    if (o.error) { status = entry.cancelled ? 'cancelled' : 'failed'; failureKind = o.error.failureKind || 'internal'; error = o.error.message; }
    else if (entry.cancelled && !entry.timedOut) status = 'cancelled';
    else if (entry.timedOut) { status = 'failed'; failureKind = 'timeout'; error = `Tempo máximo de ${Math.round(task.limits.timeoutMs / 1000)} s atingido.`; }
    else if (o.spawnError) { status = 'failed'; failureKind = o.spawnError.code === 'ENOENT' ? 'executable_missing' : 'spawn_error'; error = o.spawnError.message; }
    else if (o.errorText || o.code !== 0) {
      status = 'failed'; error = o.errorText || stderr || `Processo terminou com código ${o.code}.`;
      failureKind = classifyFailure(error) || (o.code == null ? 'killed_unexpectedly' : o.code !== 0 ? 'exit_code' : 'provider_error');
    } else if (!attempt.answer) {
      const denied = deniedTool(stderr); status = 'failed';
      if (denied) { failureKind = 'tool_denied'; error = `O agente tentou usar ${denied === 'command' ? 'um programa do computador (permissão “command”)' : `a ferramenta “${denied}”`} e a execução sem tela negou, porque não há como pedir a sua aprovação no meio da tarefa. Por isso não veio resposta. Repita o pedido ou, se a tarefa precisa rodar programas, use um agente do Claude Code com o programa liberado.`; }
      else { failureKind = 'no_output'; error = 'O provedor terminou sem devolver resposta.' + (stderr.trim() ? ` A CLI informou: ${stderr.trim().replace(/\s+/g, ' ').slice(0, 300)}` : ''); }
    }
    if (stderr) this.event(attempt.id, { type: 'diagnostic', text: stderr });
    let deliverables = { available: false, files: [] };
    if (o.root && o.before) {
      try { deliverables = await diffSnapshots(o.root, o.before, await snapshot(o.root)); } catch (e) { deliverables = { available: false, reason: e.message, files: [] }; }
    }
    let externalDeliverables = null, folderUndo = null;
    if (task.extraDir) {
      externalDeliverables = { available: false, files: [], reason: 'A execução terminou antes de registrar a pasta extra.' };
      if (o.externalBefore) try {
        const current = await realpath(task.extraDir);
        if (current !== task.extraDir) throw new Error('A pasta extra mudou de destino durante a execução. Confira-a manualmente.');
        externalDeliverables = await diffSnapshots(task.extraDir, o.externalBefore, await snapshot(task.extraDir, { strict: true, shallow: !!o.externalBefore.shallow }));
        if (o.externalBefore.shallow) externalDeliverables.shallow = true;
        if (task.agent.mode === 'write') {
          folderUndo = buildFolderUndo(task.extraDir, o.externalBefore, entry.opsLog || null);
          if (folderUndo?.movedFiles?.length && externalDeliverables.available) {
            const seen = new Set(externalDeliverables.files.map(f => f.path));
            for (const mf of folderUndo.movedFiles) if (!seen.has(mf.path)) { externalDeliverables.files.push(mf); seen.add(mf.path); }
          }
        }
      } catch (e) { externalDeliverables = { available: false, files: [], reason: e.message }; }
      if (entry.opsLog) await rm(entry.opsLog, { force: true }).catch(() => {});
    }
    const changed = [...deliverables.files.map(f => f.path), ...(externalDeliverables?.files || []).map(f => `Pasta extra: ${f.path}`)];
    const violation = task.agent.mode === 'read' && changed.length ? changed : null;
    if (violation) this.event(attempt.id, { type: 'diagnostic', text: `Agente somente leitura alterou arquivos: ${violation.join(', ')}` });
    if (entry.browserOutputDir) {
      try {
        const tempRoot = resolve(tmpdir()), dir = resolve(entry.browserOutputDir);
        if (!dir.startsWith(tempRoot + sep)) throw new Error('Pasta temporária do navegador fora de TEMP.');
        await rm(dir, { recursive: true, force: true, maxRetries: 2 });
      } catch (e) { this.event(attempt.id, { type: 'diagnostic', text: `Não foi possível limpar os arquivos temporários do navegador: ${e.message}` }); }
    }
    Object.assign(attempt, { status, endedAt: now(), durationMs: Date.parse(now()) - Date.parse(attempt.startedAt), exitCode: o.code ?? null, signal: o.signal ?? null, failureKind, error, killResult: entry.killed, readOnlyViolation: violation });
    this.save(attempt); this.event(attempt.id, { type: 'status', text: status, failureKind });
    const fresh = this.store.get('tasks', task.id);
    const taskStatus = status === 'completed' && fresh.status === 'cancelling' ? 'cancelled' : status;
    const checkpoint = entry.checkpoint && deliverables.files?.length ? entry.checkpoint : null;
    if (!checkpoint && entry.checkpoint?.kind === 'copy') await rm(entry.checkpoint.dir, { recursive: true, force: true }).catch(() => {});   // nada mudou: a cópia não serve mais
    const freeActions = approvals.log.filter(x => x.taskId === task.id).map(({ title, detail, at }) => ({ title, detail, at }));   // o que o modo irrestrito liberou sem perguntar
    const qaGate = taskStatus === 'completed' && deliverables.files?.length && o.root && fresh.project?.id !== 'assistant-internal'
      ? await validateTaskArtifacts(o.root, { project: fresh.project, result: { deliverables } }, { quick: true }).catch(() => null)
      : null;
    transition(this.store, fresh, taskStatus, { unblock: suggestUnblocks(attempt.denials), error, reason: error, failureKind, usage: attempt.usage, modelReported: attempt.modelReported, result: { summary: attempt.answer.slice(-2000), deliverables, ...(checkpoint ? { checkpoint } : {}), ...(qaGate ? { qaGate } : {}), ...(task.extraDir ? { externalDeliverables } : {}), ...(folderUndo ? { folderUndo: { available: true, moves: folderUndo.moves, createdDirs: folderUndo.createdDirs, undoneAt: null } } : {}), readOnlyViolation: violation, ...(freeActions.length ? { freeActions } : {}), attemptId: attempt.id, ...(entry.isolation ? { isolation: entry.isolation } : {}) } });
    this.store.release(task.id); this.active.delete(task.id);
    if (fresh.agent?.provider === 'codex') invalidateCodexLimits();
    approvals.endTask(task.id);   // o que ficou pendente cai; "permitir sempre" vale só para esta tarefa
    // A troca envia o pedido a outra conta. Só repetimos consultas sem sessão retomada, ferramentas ou efeitos detectados.
    const a = fresh.agent;
    const plainRead = a.mode === 'read' && !fresh.resume && !fresh.extraDir && !attempt.answer && !violation
      && !a.unrestricted && !a.web && !a.skillTool && (!a.browser || a.browser === 'off')
      && !a.commands?.length && !a.mcpTools?.length;
    if (taskStatus === 'failed' && failureKind === 'rate_limit' && plainRead && !fresh.fallbackUsed
      && ['codex', 'claude', 'agy'].includes(a.provider) && !isAssistantTask(fresh) && fresh.project?.area !== 'Financeiro'
      && this.store.get('settings', 'orchestrationPolicy')?.autoFallback === true) {
      const alt = pickFallbackProvider(this.store, fresh.agent.provider, this.availableProviders());
      if (alt) {
        const oldProv = fresh.agent.provider;
        this.event(fresh.id, { type: 'diagnostic', text: `Cota de ${oldProv} atingida: reencaminhando automaticamente para ${alt} para não parar a fila.` });
        transition(this.store, fresh, 'queued', {
          fallbackUsed: true,
          fallbackFrom: oldProv,
          fallbackTo: alt,
          reason: null,
          error: null,
          failureKind: null,
          resume: null,
          agent: {
            ...a,
            provider: alt,
            model: '',
            effort: '',
          },
        });
        queueMicrotask(() => this.pump());
        return;
      }
    }
    settleDependents(this.store, task.id);
    try { this.hooks.onFinal?.(this.store.get('tasks', task.id)); } catch (e) { this.event(task.id, { type: 'diagnostic', text: `Falha na orquestração: ${e.message}` }); }
    queueMicrotask(() => this.pump());
  }

  async terminate(entry) {
    const pid = entry.child?.pid;
    if (!pid || entry.killed) return;
    entry.killed = { pending: true };
    entry.killPromise = killTree(pid, { deadlineMs: this.cancelDeadlineMs });
    const result = entry.killed = await entry.killPromise;
    this.event(entry.attempt.id, { type: 'diagnostic', text: result.ok ? `Árvore de processos encerrada em ${result.ms} ms (${result.tree.length} processo(s)).` : `Falha ao confirmar o encerramento em ${result.ms} ms. Processos ainda vivos: ${result.survivors.join(', ')}.` });
  }

  // Cancelar mexe só nesta tarefa: fila → cancelada; em execução → encerra a árvore deste PID.
  async cancel(id) {
    const task = this.store.get('tasks', id);
    if (!task) throw new Error('Tarefa não encontrada.');
    if (['queued', 'waiting_dependency', 'blocked', 'needs_decision', 'interrupted'].includes(task.status)) {
      transition(this.store, task, 'cancelled', { reason: 'Cancelada pelo usuário.' });
      settleDependents(this.store, id); this.hooks.onFinal?.(task); return task;
    }
    const entry = this.active.get(id);
    if (!entry || task.status !== 'running') return task;
    entry.cancelled = true;
    transition(this.store, task, 'cancelling', { reason: 'Cancelamento solicitado.' });
    await this.terminate(entry);
    return this.store.get('tasks', id);
  }
  status() { return { occupied: [...this.active.values()].filter(e => !isAssistantTask(e.task)).length, executorId: this.executorId, paused: this.paused(), budget: this.budget(), concurrency: this.concurrency(), active: [...this.active.values()].map(e => ({ taskId: e.task.id, attemptId: e.attempt.id, provider: e.task.agent.provider, project: e.task.project.name, startedAt: e.attempt.startedAt })) }; }
}
