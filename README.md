<p align="center"><img src="docs/img/logo-wide.png" alt="Code Room" width="560"></p>

<h1 align="center">Code Room</h1>

<p align="center"><a href="https://code-room-coral.vercel.app"><b>Site e download</b></a> · <a href="https://code-room-coral.vercel.app/en/">English</a> · <a href="https://github.com/Igorferreirax/code-room-open/releases/latest">Última versão</a></p>

<p align="center"><img src="docs/img/inicio.png" alt="Tela inicial do Code Room: banner da sala, conversa com o Assistente e projetos" width="900"></p>

**Seus agentes de IA trabalhando juntos, na mesma sala.** O Code Room roda no seu computador, junta as IAs de linha de comando que você já usa (Codex, Claude Code e Gemini/Antigravity) e faz uma passar o trabalho para a outra. Nada sai sem a sua aprovação.

> English: see [README.en.md](README.en.md).

![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)
![Windows 10 e 11](https://img.shields.io/badge/Windows-10%20%C2%B7%2011-0078d4?logo=windows&logoColor=white)
![Node.js 24+](https://img.shields.io/badge/node-%E2%89%A524-5fa04e?logo=node.js&logoColor=white)
![Zero dependências](https://img.shields.io/badge/depend%C3%AAncias%20de%20execu%C3%A7%C3%A3o-0-f08a3c)
[![CI](https://github.com/Igorferreirax/code-room-open/actions/workflows/ci.yml/badge.svg)](https://github.com/Igorferreirax/code-room-open/actions/workflows/ci.yml)
[![Baixar](https://img.shields.io/github/v/release/Igorferreirax/code-room-open?label=baixar&color=2b7bff)](https://github.com/Igorferreirax/code-room-open/releases/latest)

Se o Code Room te ajudou, **[deixe uma estrela ⭐](https://github.com/Igorferreirax/code-room-open)**. Ajuda outras pessoas a achar o projeto.

## Conteúdo
- [O que ele faz](#o-que-ele-faz) · [Baixar e abrir](#baixar-e-abrir-windows) · [Requisitos](#requisitos) · [Começar](#começar-pelo-código-fonte) · [Testes](#testes)
- [Problemas comuns](#problemas-comuns) · [Limites conhecidos](#limites-conhecidos) · [Documentação](#documentação)
- [Privacidade e segurança](#privacidade-e-segurança) · [Aviso](#aviso) · [Licença e créditos](#licença-e-créditos)

## O que ele faz
- **Uma sala, vários agentes.** Cada agente tem nome, função, provedor e estado em tempo real, mostrados num escritório pixel art, em lista ou num Canvas.
- **Repasses entre agentes.** O trabalho concluído de um vira a tarefa do próximo, com resumo e arquivos. No Canvas, arraste de um agente a outro para ligá-los. Há limite de idas e voltas, e o ciclo para quando alguém escreve “SEM PENDÊNCIAS”.
- **Equipes.** Fluxo desenvolvedor → revisor, com plano do supervisor validado pelo backend.
- **Aprovação antes de sair.** A prévia espera em `AGUARDANDO_APROVACAO/<CANAL>`. *Aprovar* entrega o pacote em `POSTAR_<CANAL>`. *Pedir ajuste* refaz só o que você apontar. *Reprovar* move tudo para a `LIXEIRA` (nada é apagado de vez). Nada é publicado sozinho.
- **Rotinas.** Por horário, manuais ou quando um arquivo aparece. O resultado pode chegar também no seu **Telegram** ou no seu **Gmail** (Conexões › Avisos).
- **Métricas das redes.** Inscritos, visualizações e desempenho dos vídeos do YouTube conectado, com a evolução da semana (Conexões › Redes e métricas).
- **Biblioteca de agentes.** 12 especialistas (inclusive segurança) e equipes prontas para contratar.
- **Consumo honesto.** O que o provedor não informa aparece como “indisponível”, nunca como zero nem inventado.
- **Uso por IA.** Cartões resumem as janelas de uso que cada provedor reporta, com o horário da leitura e o reset; a tabela detalhada existente continua abaixo.
- **Assistente.** Conversas podem ser renomeadas; o contexto inclui o status atual das tarefas, equipes e pastas de entrada. Cada pergunta também indica se usou o projeto, a tela aberta e referências do Obsidian.
- **Modelos e esforço.** Configure no agente ou temporariamente para uma missão individual, respeitando as opções aceitas por cada IA.
- **No celular.** Pareamento por QR (código de uso único, token por aparelho, revogável) pela rede local ou pelo Tailscale. Vem **desligado** por padrão.
- **Conversa direta com o agente.** Clique em um agente (na Sala ou no Canvas): abre um balão ali do lado dele, com o estado, o que ele está fazendo ao vivo e uma caixa para dar a missão na hora. **Fixar em janela** leva a conversa para uma janela lateral; até 3 agentes lado a lado.
- **Conecte outras ferramentas (MCP).** O Claude Code, o Codex e outras ferramentas consultam o Code Room (e, se você liberar, criam tarefas) por um token próprio e revogável. Aprovar e apagar nunca ficam disponíveis. Veja [docs/MCP.md](docs/MCP.md).
- **Navegador para agentes (opcional, desligado).** Por agente: um navegador separado e descartável (Claude Code e Codex) ou o seu Chrome (só Claude Code). O Code Room não tem navegador próprio: libera o que a IA já sabe usar.
- **Hermes em um servidor seu (VPS).** Configure servidor, porta e chave em Conexões e teste a conexão; o conteúdo da chave nunca sai do seu computador.
- **Rádio Lo-Fi para trabalhar.** Um player discreto no canto da tela (recolhido por padrão) toca lo-fi original, gerado no próprio navegador: sem arquivos, sem internet e sem direitos autorais.
- **Fica no Windows como um app.** Janela própria com o ícone do Code Room, ícone perto do relógio, atalho Ctrl+Alt+N para conversar com o Nico e opção de iniciar com o Windows. Ao minimizar o Code Room, aparece uma bola pequena do Nico na área de trabalho. Se quiser, mantenha o computador acordado enquanto há tarefa rodando. Se o computador dormir, o app avisa quanto tempo ficou parado.
- **Primeiro uso guiado.** Em uma instalação nova, uma triagem confere quais IAs (Codex, Claude Code, Gemini) estão instaladas e conectadas, mostra o comando exato para instalar ou entrar, e cria agentes iniciais com um clique. Depois, um tutorial passo a passo apresenta as 12 telas. Dá para **pular** a qualquer momento e rever pelo menu do usuário › Guia de boas-vindas.
- **Local e privado.** O serviço escuta só em `127.0.0.1`. Usa os CLIs que você já tem logados; o Code Room não guarda nem mostra credenciais.

## Requisitos
- Windows 10 ou 11.
- Node.js 24 ou superior (testado no 26). O pacote do Windows (zip portátil) já leva o Node dentro: veja [INSTALAR.md](INSTALAR.md).
- Pelo menos um destes CLIs, logado: Codex (`codex login`), Claude Code (`claude auth login`) ou Antigravity/Gemini.
- Opcional: Python 3, ffmpeg e HyperFrames, para o modo de lote de vídeo.

## Baixar e abrir (Windows)
1. Baixe o **zip portátil** na [página de Releases](https://github.com/Igorferreirax/code-room-open/releases/latest) e extraia em qualquer pasta.
2. Dê dois cliques em `Iniciar-Code-Room.cmd`. O Code Room abre em uma janela própria, e o Node já vem dentro: não precisa instalar nada.
3. No primeiro uso, a triagem confere quais IAs (Codex, Claude Code, Gemini) você já tem e mostra o que falta.

O `Setup.exe` também está na Release, mas **ainda não tem assinatura digital**: o Windows 11 com o Controle Inteligente de Aplicativos o bloqueia. Prefira o zip. Detalhes em [INSTALAR.md](INSTALAR.md).

## Começar (pelo código-fonte)
```bash
git clone https://github.com/Igorferreirax/code-room-open.git
cd code-room-open
npm start
```
No Windows você também pode dar dois cliques em `Iniciar-Code-Room.cmd`: ele inicia o serviço e abre o navegador já autenticado. A chave de acesso fica em `.data/access.key` (nunca é versionada).

## Testes
```bash
npm test          # testes do backend e das telas (sem navegador)
npm run audit     # ataques reais contra um serviço isolado (chave, Host/Origin forjados, travessia de pasta...)
npm run check     # sintaxe de todos os arquivos
npm run test:ui   # roteiro no navegador (precisa de Chrome e Playwright para Python)
npm run test:onboarding   # triagem das IAs e tutorial guiado, no navegador (idem)
```
Nenhum teste chama um provedor de IA nem gasta cota. Os roteiros com CLIs reais ficam em `scripts/validate-real.mjs` e são manuais.

## Limites conhecidos
- Só Windows por enquanto.
- O **modo de lote** (esteira de vídeo) é uma **esteira de exemplo**, nascida de um canal de vídeos: depende de uma skill, de scripts e de ferramentas (ffmpeg, HyperFrames, ElevenLabs) que você precisa ter. Veja `server/batches.mjs`. Generalizar isso está no [roadmap](docs/ROADMAP.md).
- O acesso remoto exige o computador ligado e o Code Room aberto.
- O teste de toque do Canvas no `test:ui` é intermitente.

## Documentação
[docs/VISAO-PRODUTO.md](docs/VISAO-PRODUTO.md) · [docs/STATUS-2026-11-06.md](docs/STATUS-2026-11-06.md) · [docs/ROADMAP.md](docs/ROADMAP.md) · [docs/BACKLOG.md](docs/BACKLOG.md) · [docs/IMPLEMENTACAO.md](docs/IMPLEMENTACAO.md) · [docs/VALIDACAO-BACKEND.md](docs/VALIDACAO-BACKEND.md) · [docs/MCP.md](docs/MCP.md) · [docs/ASSINATURA.md](docs/ASSINATURA.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md)

## Problemas comuns
- **O Windows avisou ao abrir o Setup.exe.** O instalador ainda não tem assinatura digital. Use o zip portátil ou confira o SHA-256 com o `SHA256SUMS.txt` da release.
- **O celular não abre o endereço.** Ligue o app Tailscale nos dois aparelhos (mesma conta). Em Configurações › Acesso, clique em **Diagnosticar o acesso** e, se preciso, em **Liberar no firewall do Windows**. No chat do Assistente, `/celular` mostra o passo a passo.
- **"Prompt grande demais" no Antigravity.** Corrigido na 0.2.1; atualize o app.
- **Uma IA aparece como "não encontrada".** Instale o CLI dela e entre na conta; a triagem do primeiro uso mostra o comando exato.

## Privacidade e segurança
- **Local por padrão.** O serviço escuta só em `127.0.0.1` e toda chamada exige a chave de acesso (`.data/access.key`, nunca versionada). Celular, rede local e Tailscale vêm **desligados**.
- **Sem telemetria e sem servidor nosso.** Não há conta, análise de uso nem envio automático para a Bytelab. A única chamada que não depende de você é a verificação de versão no GitHub, que dá para desligar.
- **O que sai do computador** (para a IA que você escolheu, para uma rede social que você conectou, para o GitHub) está listado campo a campo em [docs/PRIVACIDADE.md](docs/PRIVACIDADE.md), com quando acontece e o que vai.
- **Segredos nunca voltam para a tela.** Senhas de aplicativo, tokens e chaves de API ficam só neste computador; a tela nunca os devolve (a Biblioteca de APIs mostra só os 4 últimos caracteres).
- **O que age fora do app vem desligado e pede o seu “sim”:** modo piloto, programas, MCP, navegador e pesquisa na web por agente, publicar em redes (uma postagem por vez), instalar skills em outras IAs, acesso pelo celular. Programas que dão controle total do computador nunca são liberados.
- **Você confere o que saiu:** Conexões › “O que o Code Room enviou” mostra as últimas chamadas das redes sociais e da Biblioteca de APIs, com segredos mascarados.
- **Verificável:** `npm run audit` ataca um serviço isolado (62 verificações) e o CI do GitHub roda testes, sintaxe e auditoria a cada pull request, com permissão mínima.
- Para relatar uma falha de segurança, veja [SECURITY.md](SECURITY.md) (sem issue pública).

## Aviso
O Code Room é independente e não é afiliado à OpenAI, à Anthropic nem ao Google. Ele usa os CLIs que você já tem; o uso de cada IA segue os termos e a cota da sua conta.

## Licença e créditos
[MIT](LICENSE). Desenvolvido por [Bytelab](https://www.agenciabytelab.com.br).
