# Handoff para Codex / Antigravity — 23/11/2026

Ponto de partida para quem continuar. Leia o `AGENTS.md` antes (regras, comandos, armadilhas).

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
