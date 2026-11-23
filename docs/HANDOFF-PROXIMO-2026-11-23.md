# Handoff para Codex / Antigravity — 23/11/2026

Ponto de partida para quem continuar. Leia o `AGENTS.md` antes (regras, comandos, armadilhas).

## Retomada da próxima versão

A versão publicada segue em **0.4.1**. O checkpoint local reúne as alterações posteriores feitas por Antigravity e Codex. A decisão do Igor é publicar só depois de resolver as pendências e homologar o pacote.

- **Prévia e foco:** o Navegador abre o `index.html` do projeto em uma aba vazia. O Auto acompanha mudanças da prévia estática enquanto ela está visível. Servidores de desenvolvimento mantêm a atualização própria e o recarregamento ao terminar a tarefa, associado ao projeto da aba. Modo Foco temporário no Navegador e no Canvas.
- **Nico e Execução:** cartão da última entrega do projeto com atalhos para abrir prévia, ver alterações e reverter quando houver ponto de restauração. Sugestão de um agente para escopo simples e resumo por papel antes das aprovações para equipes. Consumo por tentativa com CLI, modelo solicitado e reportado, duração, tokens disponíveis e troca por cota.
- **Produção diária por canal:** Receitas resolvem os `+apelidos` no passo do Postador. A rotina verifica o projeto da receita e evita sobreposição enquanto a rodada anterior espera aprovação. Cada post continua sujeito a aprovação. [Modelo e instruções](ROTINA-DE-CANAL.md). YouTube usa uma conexão Google por vez. Instagram e TikTok geram pacotes manuais.
- **Validação mais recente:** 549 testes Node passaram. A auditoria de segurança passou em 74 verificações na rodada da prévia. Os 20 testes focados em Receita, Rotina e Redes sociais passaram após a integração. O Workspace passou em 34 verificações, incluindo Auto e Modo Foco, e o rastreador fez 196 cliques sem problemas. O serviço principal foi reiniciado e respondeu com zero tarefas e aprovações ativas.
- **Antes de publicar:** repetir isoladamente os roteiros que falharam na bateria de interface. `ui_smoke.py` registrou falhas em Conexões sob carga e no arraste por toque no Canvas (também falhou isolado). `ui_execucao.py` expirou esperando o overlay de voz. `test_radio.py` falhou em três verificações de reprodução/estado. Confirmar o fluxo de produção com um canal e contas reais, uma execução manual primeiro e aprovação individual por postagem. Regerar e homologar o pacote Windows em instalação independente. As pendências anteriores de microfone físico e túnel SSH real também seguem abertas.

## Fechamento Codex — 23/11/2026

- A revisão Alethe usou um revisor Codex em modo somente leitura. Quatro achados foram corrigidos: filtrar modelos legados incompatíveis no catálogo; bloquear `codex-mini-latest` no Agy; descartar respostas antigas ao trocar o provedor no formulário; e representar modelo personalizado no seletor para permitir voltar ao padrão da conta.
- Validação: suíte backend `npm test` passou 548/548; `scripts/check.mjs` 255/255; `audit-security.mjs` 74/74. O filtro ao vivo em 4780 devolveu catálogo próprio para Claude, Codex e Agy.
- Interface: rastreador 198 cliques/0 problemas; Assistente 56/56; onboarding 38/38; menções 41/41; provedores 27/27; rádio 32/32; atualizações 24/24; Canvas ao vivo 16/16; execução 20/20; fluxo Nico 21/21; celular passou. `ui_workspace.py` falhou uma vez sob carga, depois passou isolado 30/30. `ui_smoke.py` falhou duas vezes em 153/154 no arraste de cartão do Canvas por toque; `ui_touch.py` passou (10/10 ligações), mas não cobre esse arraste. Investigar essa interação móvel antes de declarar toda a bateria verde.
- Serviço de desenvolvimento atualizado e ativo em `127.0.0.1:4780` (0.4.1), sem tarefa nem aprovação ativa. `.data` tem 1 projeto, 2 agentes e nenhuma equipe; não foi iniciada a tarefa real Pomodoro, reservada ao Igor.


## Checkpoint do Antigravity — 23/11/2026 (para retomada no Codex)

Registro histórico das alterações feitas após `a825f32` na branch `codex/035-public-release`. Para o estado atual, veja a seção de retomada acima.

### O que foi feito e validado

1. **Revisão e ajustes pós-checkpoint `a825f32`:**
   - `scripts/nico-flutuante.ps1`: restaurada exibição da esfera neural quando o Code Room está aberto atrás de outra janela (`!frente && vozAtiva`), mantido overload de 2 args de `DeveFlutuar`, restaurado item "Nico de mesa" na bandeja.
   - `scripts/nico-voz.ps1`: inserção dinâmica do item de atalho antes de `$inicio` (sem índice fixo `3`).
   - `scripts/start.ps1`: `Focus-JanelaExistente` casa pela porta exata ou PID de `msedge`/`chrome` (evita focar Explorer/IDE com "Code Room" no título).
   - `public/views.js`, `public/canvas.js`: esconde "Sugerir equipe" (`project-team-suggest`) para projetos da área `Financeiro` (Sala, Canvas, Contexto).
   - `public/browser-dock.js`: exige porta local `>= 1024` no túnel SSH, bloqueia porta da `previewOrigin` e adiciona botão **Copiar comando** (`data-bd="copy-tunnel"`).
   - `server/usage.mjs`, `server/runner.mjs`, `server/main.mjs`: `invalidateCodexLimits()` chamado ao finalizar tarefa Codex e em `/api/usage/refresh`; legenda de uso atualizada em `public/views2.js` citando Antigravity.
   - `server/other-instance.mjs`: `NEAR_PORTS` alinhado a `4780..4799` (20 portas, igual ao `start.ps1`).
   - `server/procs.mjs`: teto de timeout do `listTree` dentro de `killTree` (`min(3500, max(1500, floor(deadlineMs * 0.4)))`).
   - `scripts/ui_execucao.py`: trocadas esperas fixas por `expect` (incluindo aguardar prompt `PS ` no terminal).
   - `.gitignore`: adicionado `.codex/`. `AGENTS.md` atualizado (`547` testes).

2. **Conforto visual em telas de notebook (`Ctrl+0`):**
   - `public/assistant-ui.js`, `public/style.css`: barra de modo do Nico (`as-pilot-note`) compactada e movida para dentro de `#asst-log` (rola com o chat); compositor limitado a `max-height: min(124px, 20vh)`; regras `@media (max-height:760px)` e topbar responsiva (`<=1380px`/`<=1220px`); respiro inferior/esquerdo no rodapé para a Rádio Lo-Fi não cobrir texto.

3. **Otimização de desempenho e eliminação de travas:**
   - `server/assistant.mjs`: `#applyCore()` e `#sync()` só escaneiam skills quando a ação é `definir_skills`/`criar_skill` (antes cada clique em "Criar" lia centenas de skills em disco por 2–20 s); `ask()` só faz a pré-consulta `w0` quando a mensagem começa com `/`.
   - `server/skills.mjs`: pula diretórios pesados (`node_modules`, `.git`, `dist`, `build`, `__pycache__`, `.venv`, `venv`, `.next`, `.cache`), memoiza `PATH` e referências, resolve `realpath` só por raiz (em vez de por arquivo), usa índice `Map` e aceita `checkRefs: false` para leituras leves do Nico.
   - `server/main.mjs`, `server/runner.mjs`: cache stale-while-revalidate de 60 s para skills com invalidação nas mutações, aquecimento leve em segundo plano 8 s após o boot (`CODE_ROOM_SKILL_WARM !== '0'`) e cache compartilhado no `Runner` (`scanSkillsFn`).
   - `server/connectors.mjs`: `PATH` deduplicado + cache de 5 s em `connectors()` chaveado por `PATH`/Hermes/provedores customizados (`invalidateConnectors()` ao mudar Hermes ou provedores) — `/api/state` caiu para ~19 ms.
   - `server/live-preview.mjs`: `studioSelection` compara caminhos normalizados antes de chamar `realpath`; `studioJson` migrado de `fetch` (keep-alive) para `http.request` com `Connection: close` e timeout de 5 s.
   - `public/app.js`: trava contra clique duplo + feedback imediato (`Aplicando…`) em `applyAsst`; coalescing em `refresh()` e atualização apenas de fluxos ativos; diff de HTML no `render()` desktop (`#topbar`, `#rail`, `#sec-tabs`, `#view`, `#panel`, `#drawer`, `#onb-root`, `#canvas-slot`).
   - `test/flow.test.mjs`: corrigido seletor `by(n)` usando `sep + n + sep` (eliminado flaky quando `mkdtempSync` sorteava `"ok"`).

4. **Correção do seletor de IA/modelo (pego na homologação real do Igor):**
   - `server/main.mjs`: `modelSuggestions('codex')` agora lê `config.toml` + todos os modelos visíveis de `~/.codex/models_cache.json` (`CODEX_HOME`).
   - `server/effort.mjs`, `server/main.mjs`, `server/assistant.mjs`: adicionados `modelMismatch(provider, model)` e `checkModelForProvider(provider, model)` para recusar modelos de outra IA (ex.: `sonnet` no Codex) e auto-curar valores incompatíveis legados; `assistant.status()` expõe `models` e `efforts` por provedor.
   - `public/chat-ui.js`, `public/app.js`, `public/style.css`: corrigido bug onde `renderAsst()` copiava o modelo da IA anterior ao trocar `#asst-ai-prov` (agora usa `old.dataset.prov`); adicionado `<select id="asst-ai-model-pick">` sincronizado com `#asst-ai-model` (mostra sempre todos os modelos sem o filtro do `<datalist>` do Chrome); troca de IA em `#agent-form` limpa o modelo antigo.

5. **Ambiente limpo para homologação:**
   - Backup da `.data/` pessoal antiga salvo em `C:\Users\Igor\AppData\Local\CodeRoom\backup-dev-2026-11-23-112012` (pastas originais dos projetos não foram tocadas).
   - `.data/` atual está limpa com apenas o projeto de homologação `Teste-Pomodoro`.
   - `CHANGELOG.md` atualizado em `## [Não lançado]`.

### Validação executada
- Antes do ajuste final do seletor de modelos: `check.mjs` (255/255), `audit-security.mjs` (74/74), unitários principais (129/129) e **14/14 roteiros Playwright** (`ui_smoke` 154, `ui_assistant` 56, `ui_nico_fluxo` 21, `ui_workspace` 30, `ui_live` 31, `ui_canvas_live` 16, `ui_onboarding` 38, `ui_mention` 41, `ui_providers` 27, `ui_updates` 24, `ui_touch` 10, `ui_execucao` 20, `ui_mobile` OK, `crawl_ui` 198 cliques / 0 problemas).
- Pacote Windows gerado anteriormente (`dist\Code-Room-0.4.1-portatil-win-x64.zip` e `Setup.exe`) passou no `smoke-package.ps1`, mas **precisa ser regerado** após as alterações de layout/otimização/seletor de modelos.

### Pendências imediatas para o Codex continuar
1. **Confirmar validação final após o fix do seletor de modelos** (`server/effort.mjs`, `server/main.mjs`, `server/assistant.mjs`, `public/chat-ui.js`, `public/app.js`, `public/style.css`):
   - Rodar `node scripts/check.mjs`, `node scripts/audit-security.mjs`, `node --test test/*.test.mjs` (atualizar contagem exata em `AGENTS.md` — agora são **548** com o teste novo em `test/melhorias-038.test.mjs`) e os roteiros de UI que ainda não rodaram depois deste último ajuste.
2. **Reiniciar o serviço local `4780` (e bandeja)** para que o fix do seletor de modelos entre no ar no Chrome do Igor (antes de reiniciar, conferir `/api/pulse` = 0 tarefas/aprovações) e verificar que o `Teste-Pomodoro` consegue criar os agentes (Programador + Revisor) e concluir o app Pomodoro sem erro de modelo.
3. **Homologação real com o Igor** no projeto `Teste-Pomodoro`:
   - Criar agentes via Nico (escolhendo modelo real do Codex/Claude), construir o app Pomodoro, testar prévia no Navegador interno + **🎯 Ajustar** + entrega + **Reverter**.
   - Conferir as demais pendências manuais: túnel SSH com servidor real, voz com microfone físico, instalação independente.
4. **Quando o Igor aprovar a homologação e pedir a 0.4.2:**
   - Regerar pacote Windows (`powershell -File installer\build.ps1` + `scripts\smoke-package.ps1`).
   - Só com pedido explícito do Igor: revisar diff, fazer commit, bump para `0.4.2`, tag `v0.4.2`, push e `node scripts/conferir-release.mjs 0.4.2` antes de atualizar a landing PT/EN.


## Checkpoint do Codex — 23/11/2026

A última versão publicada continua sendo **0.4.1**. Este checkpoint reúne o trabalho local feito depois do handoff do Claude.

- **Nico no Windows:** Ctrl+Alt+N abre o chat por texto. Ctrl direito segurado e Ctrl+Shift+Espaço continuam sendo atalhos de voz. A bola de 60 px aparece ao minimizar a janela da própria instância, mesmo com o chat fechado. A janela dedicada recebe a identidade e o ícone do Code Room na barra de tarefas.
- **Abertura:** o atalho normal detecta a instância existente mesmo em outra porta. A consulta leve de autenticação evita tentar iniciar um segundo processo se o painel demora a responder. O checkout ficou em 4780. A cópia instalada ociosa da 4781 foi fechada durante a verificação.
- **Orquestração:** Nico sugere a menor equipe adequada e exige aprovação explícita pelo botão de sugestão. O Supervisor ordena e revalida dependências. A política de cota fica no servidor e a troca automática fica restrita a consultas elegíveis.
- **Workspace:** layout salvo por projeto, limite da fila no Início, indicador no Espaço Vídeo, composição e tempo da seleção do HyperFrames no rascunho, e gerador de comando SSH.
- **Validação:** 74 verificações de segurança e 255 arquivos com sintaxe válida. Na rodada anterior do backend houve 544 aprovações de 545 na execução conjunta; o teste de cancelamento passou isolado. Na rodada mais recente de interface, 14 dos 15 roteiros passaram após ajustes e repetições. O benchmark do rádio ultrapassou o limite. O ícone foi conferido na janela real do checkout, e a bola foi testada com o chat fechado ao minimizar e restaurar. Codex executou uma edição real. Antigravity executou uma consulta real com Gemini 3.8 Flash Medium.
- **Pendências de homologação:** túnel SSH com servidor real, sessão de voz com microfone físico e pacote Windows em instalação independente. O momento do HyperFrames é o da seleção do elemento. As esperas fixas foram trocadas nos trechos ajustados dos roteiros, e ainda existem em outros fluxos. Melhorias sugeridas para outra rodada: atalhos configuráveis com aviso de conflito e abrir a aprovação específica pelo Nico.

A partir daqui, o handoff original do Claude fica como histórico.

## Estado

- Branch `codex/035-public-release`. Última versão **publicada: 0.4.1** (landing já aponta para ela).
- Tudo abaixo está em **commits locais, nada enviado ao GitHub**. Não publique, não crie tag e não faça push sem pedido explícito do Igor.
- O PC tem pouca memória livre (~1 GB de 7,9 GB). A suíte completa e os roteiros de interface ficam lentos; feche outros apps antes de rodar.

## O que entrou desde a 0.4.1 (`git log v0.4.1..HEAD`)

| Commit | O quê |
| --- | --- |
| `1cdf9b5` | Celular em quatro destinos (Hoje, Tarefas, Entregas, Nico), rotas do celular em lista fechada; Início com o banner da sala de volta acima do chat e saudação “O que vamos fazer hoje?”; Nico encaixa ao lado no modo `auto` quando a página cabe; `server/usage.mjs` respeita `CODEX_HOME`. |
| `ef24a37` | Link do site no topo dos README PT e EN. |
| `b4bc4a0` | Aviso “porta vazia” aparece no Navegador interno (regra de moldura `frame-ancestors 'self'`). |
| `598054a` | Navegador interno: porta local que aceita moldura (HyperFrames Studio, 3002) abre direto na origem dela (`localPortFrameable`, `tok.direct`); “Abrir no Chrome” corrigido; abas do Workspace entram na barra do navegador (sem sobreposição). Nico de mesa reconhece títulos “Code Room - …”. |
| `078b054` | `stop.ps1` fecha só o node dono da porta principal; com `CODE_ROOM_DATA` a bandeja fica. |
| `2131eec` / `adea8f6` | Terminal com o **Smart App Control** ligado: detecta pelo registro e abre o ajudante pelo PowerShell (`Add-Type` de `pty-host.cs`); sem SAC usa o `.exe` e cai para o PowerShell se barrado. Corrigidos `\b` que tinham virado backspace. |
| `b20358e` | `scripts/conferir-release.mjs X.Y.Z`: baixa o Release, confere SHA-256, roda o `smoke-package` e imprime o bloco do `js/config.js` da landing. |
| `61bea60` | Presença da página (`POST /api/presence`, só local; `/api/pulse` devolve `tela`): o Nico de mesa aparece flutuando quando o Code Room é minimizado/escondido e some quando está à frente. Ctrl direito mostra só a bola azul. |
| (este) | Aviso “Outro Code Room aberto” (`server/other-instance.mjs`, chamado 5 s após iniciar em `main.mjs`; teste `test/other-instance.test.mjs`). |

## Pendências, em ordem sugerida

1. **Rodar a bateria completa** (não foi possível com a memória baixa):
   - `node --test test/*.test.mjs`, `node scripts/audit-security.mjs`, `node scripts/check.mjs` — confira e corrija as contagens no `AGENTS.md` (hoje dizem 542 / 74 / 255, estimadas).
   - **Todos** os roteiros de interface listados no `AGENTS.md` (o Início, o Navegador interno e o Workspace mudaram). Instáveis com a máquina carregada: `ui_nico_fluxo`, `ui_assistant`, `ui_execucao`.
2. **Testar à mão no Windows real**: minimizar o Code Room → Nico flutuante aparece; Ctrl direito → só a bola azul; terminal abre com SAC ligado; HyperFrames Studio na 3002 pelo Navegador interno.
3. **Melhorias que ficaram da lista** (nenhuma começada):
   - **Limite de tarefas no Início**: mostrar quantas tarefas rodam / o máximo.
   - **Indicador de produção no Espaço Vídeo**: o que está sendo gerado/renderizado agora.
   - **Workspace salvo no servidor** (hoje só no navegador; perde ao trocar de navegador ou porta).
   - **🎯 Ajustar integrado ao HyperFrames Studio**: ler projeto, composição e cena pela API do Studio e anexar o tempo do player ao pedido.
   - **Conectar porta remota (SSH)** no Navegador interno: botão genérico que monta `ssh -L` a partir de host/porta informados pelo usuário. **Não** colocar no código a VPS, chave ou portas pessoais do Igor (isso é setup pessoal).
   - **Trocar esperas fixas** (`wait_for_timeout`) por esperas por condição nos roteiros de interface.
4. **Próxima versão (0.4.2)**, só quando o Igor pedir: bateria verde → pacote (`installer\build.ps1` + `smoke-package.ps1`) → tag → `node scripts/conferir-release.mjs 0.4.2` → atualizar a landing PT e EN (repositório `code-room-landing`, `js/config.js` e novidades das duas páginas).

## Fora do escopo por agora (depende do Igor)

Celular real, certificado de assinatura do instalador, domínio próprio e Search Console, interface em inglês, vídeo de divulgação em inglês, remotos do Git.

## Fora do repositório

- Landing publicada (commits `448144f`, `169acaa`, `385368c`): cenas novas, aprovação atualizada, novidades em grade, página `/en/`, SEO.
- Vídeo de divulgação 16:9 pronto em `C:\Users\Igor\Desktop\Editor_AI\CodeRoom\divulgacao-0.4\export\code-room-0.4-trilha.mp4` (com trilha e efeitos).
