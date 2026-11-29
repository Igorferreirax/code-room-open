// Quem pode o quê no Code Room. Três situações:
//  1. No computador: chave principal pedindo de 127.0.0.1 (o painel aberto nesta máquina, a bandeja, o Nico de mesa).
//  2. Chave principal de fora (Tailscale ou rede local liberada): tudo, MENOS o que executa coisas no computador.
//  3. Aparelho pareado (celular): só leitura do essencial e decisões do dia a dia (rotas com masterOnly ficam de fora).
// Regra nova sensível entra aqui primeiro, com teste em test/access-policy.test.mjs.

import { AGENT_LIBRARY, AGENT_PACKS } from './agents-library.mjs';

// Operações que só valem no próprio computador: abrem programas, digitam no terminal, ouvem o teclado/microfone do
// Windows, mudam a rede, instalam atualizações, configuram CLIs/MCP ou pareiam aparelhos.
const LOCAL_ONLY = [
  { re: /^\/api\/term(\/|$)/, all: true, why: 'terminais' },            // abrir, digitar, ler a saída e fechar terminais
  { re: /^\/api\/browser\/studio-selection$/, all: true, why: 'seleção do HyperFrames' },
  { re: /^\/api\/terminal$/, all: true, why: 'terminal do Windows' },
  { re: /^\/api\/open$/, all: true, why: 'abrir arquivos e programas' },
  { re: /^\/api\/projects\/[a-zA-Z0-9-]+\/open$/, all: true, why: 'abrir pasta no Windows' },
  { re: /^\/api\/voice\/(native|global|result)$/, all: true, why: 'voz global do Windows' },
  { re: /^\/api\/nico\/open$/, all: true, why: 'atalho do Nico' },
  { re: /^\/api\/voice-hotkey$/, all: true, why: 'atalho de voz' },
  { re: /^\/api\/network(\/|$)/, all: false, why: 'configuração de rede' },
  { re: /^\/api\/updates\/(download|install|settings)$/, all: false, why: 'instalar atualizações' },
  { re: /^\/api\/devices(\/|$)/, all: false, why: 'parear aparelhos' },
  { re: /^\/api\/providers(\/|$)/, all: false, why: 'configurar ou testar IAs próprias' },
  { re: /^\/api\/connectors\/(login|cli-action)$/, all: false, why: 'abrir terminal de login ou atualização de CLI' },
  { re: /^\/api\/startup$/, all: false, why: 'iniciar com o Windows' },
  { re: /^\/api\/mcp\/(activate|deactivate)$/, all: false, why: 'ativar ou desativar MCP local' },
  { re: /^\/api\/hermes(\/|$)/, all: false, why: 'configurar ou testar Hermes remoto' },
];
export function localOnlyReason(method, path) {
  const r = LOCAL_ONLY.find(x => x.re.test(path) && (x.all || method !== 'GET'));
  return r ? r.why : '';
}
export const LOCAL_ONLY_RULES = LOCAL_ONLY.map(x => ({ path: x.re.source, metodos: x.all ? 'todos' : 'só alterações', motivo: x.why }));

export function deviceRouteAllowed(method, path) {
  if (method === 'GET') return ['/api/state', '/api/whoami', '/api/stream', '/api/mobile/assistant'].includes(path) || /^\/api\/tasks\/[a-zA-Z0-9-]+$/.test(path);
  return method === 'POST' && (/^\/api\/tasks\/[a-zA-Z0-9-]+\/(cancel|approve|request-changes)$/.test(path) || /^\/api\/mobile\/assistant\/(ask|cancel|dismiss|apply|thread\/(select|new))$/.test(path));
}

// Ações do Nico que o celular pode aprovar (lista do que É permitido: ação nova começa proibida no celular).
// Fora da lista de propósito: comparar_ias, criar_rotina e gerenciar_rotina (rodam agentes sem um alvo simples de conferir).
export const MOBILE_ACTIONS = new Set(['abrir_tela', 'iniciar_tarefa', 'cancelar_tarefa', 'repetir_tarefa', 'criar_agente', 'criar_equipe', 'vincular_agente', 'ligar_agentes', 'contratar_biblioteca', 'definir_skills', 'guardar_nota', 'contexto_projeto']);
// O celular olha também o CONTEÚDO da ação: criar agente só de leitura e sem ferramentas; iniciar ou repetir tarefa
// nunca com agente em modo irrestrito (esse roda sem pedir confirmação). agentOf: busca o agente no servidor.
export function mobileActionAllowed(act, { agentOf = () => [] } = {}) {
  if (!act || !MOBILE_ACTIONS.has(act.type)) return false;
  const p = act.payload || {};
  if (p.unrestricted || p.irrestrito) return false;   // modo irrestrito só com clique no computador
  if (act.type === 'criar_agente' && (p.mode === 'write' || (p.commands || []).length || (p.mcpTools || []).length || p.web || (p.browser && p.browser !== 'off') || p.skillTool)) return false;
  if (act.type === 'contratar_biblioteca') {
    const packId = String(p.pack || p.pacote || '').trim();
    const specId = String(p.id || p.especialista || '').trim();
    if (packId) {
      const pack = AGENT_PACKS.find(x => x.id === packId);
      if (!pack) return false;
      if (pack.agents.some(aid => AGENT_LIBRARY.find(a => a.id === aid)?.mode === 'write')) return false;
    }
    if (specId) {
      const spec = AGENT_LIBRARY.find(a => a.id === specId);
      if (!spec || spec.mode === 'write') return false;
    }
  }
  if (act.type === 'ligar_agentes') {
    const agents = agentOf(p);
    if (agents?.some(ag => ag?.unrestricted)) return false;
  }
  if (['iniciar_tarefa', 'repetir_tarefa'].includes(act.type)) {
    const agents = agentOf(p);   // o servidor resolve agente, equipe (todos os membros) ou a tarefa a repetir
    if (!agents?.length || agents.some(ag => !ag || ag.unrestricted)) return false;   // desconhecido ou irrestrito: só no computador
  }
  return true;
}

// Ações do Nico que EXECUTAM coisas no computador (abrem programas, digitam no terminal, mexem em pastas locais).
// Só valem quando quem pediu está no próprio computador, tanto pelo botão quanto pela aplicação automática do Piloto.
export const HOST_ACTIONS = new Set(['abrir', 'abrir_terminal', 'enviar_terminal', 'importar_projeto', 'criar_pasta_entrada']);
export const hostActionAllowed = (act, { local }) => !HOST_ACTIONS.has(act?.type) || !!local;

// O que o celular recebe do estado: só os campos que a tela do celular usa. Caminhos de pastas, instruções dos
// agentes, ferramentas liberadas e executáveis ficam no computador.
const pick = (o, keys) => { const r = {}; for (const k of keys) if (o?.[k] !== undefined) r[k] = o[k]; return r; };
const PROJECT = ['id', 'name', 'area', 'createdAt', 'teamIds', 'agentIds', 'color', 'icon'];
const AGENT = ['id', 'name', 'role', 'room', 'provider', 'model', 'mode', 'look', 'createdAt', 'status', 'teamIds'];
const CONNECTOR = ['id', 'label', 'name', 'available', 'version', 'ok', 'status'];
const TASK = ['id', 'status', 'prompt', 'agent', 'reason', 'qaStatus', 'review', 'deliverables', 'externalCount', 'createdAt', 'updatedAt'];
export function deviceState(st) {
  return {
    previewOrigin: null,
    projects: (st.projects || []).map(p => pick(p, PROJECT)),
    agents: (st.agents || []).map(a => pick(a, AGENT)),
    connectors: (st.connectors || []).map(c => pick(c, CONNECTOR)),
    runs: (st.runs || []).map(t => ({ ...pick(t, TASK), project: t.project ? pick(t.project, ['id', 'name', 'area']) : t.project })),
    folderJobs: [],
    runtime: pick(st.runtime, ['version', 'paused', 'lastSeq']),
  };
}
