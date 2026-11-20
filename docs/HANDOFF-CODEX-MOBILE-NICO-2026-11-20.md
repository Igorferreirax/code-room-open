# Retomada do Code Room · 20/11/2026

## O que está no checkout

- Celular pareado com quatro destinos: Hoje, Tarefas, Entregas e Nico. A pessoa pode acompanhar e cancelar tarefas, abrir prévias, aprovar entregas e pedir ajustes. Em vídeos elegíveis para ajuste, pode inserir o tempo atual no comentário. A experiência usa o nível de autenticação `device`.
- A API pareada usa uma lista explícita de rotas, devolve um estado menor e limita o acesso a detalhes técnicos. O Nico conversa em modo de consulta pelo celular, mesmo com o Piloto ligado no desktop. A aprovação de propostas continua sujeita à validação do servidor. Pedidos de ajuste envolvendo modo irrestrito ou pasta extra ficam no computador. O MCP local mantém as operações previstas com seu token próprio.
- O Nico consulta o status e executa comandos locais sem aguardar a varredura de skills. A consulta ao catálogo reaproveita a varredura em andamento. A interface preserva o modelo digitado durante atualizações, mostra a confirmação de uma ação assim que chega e evita recriar o compositor quando seu conteúdo estrutural é o mesmo. O formulário de conexão perde menos foco com atualizações e o painel de critérios tem botão Fechar e suporte a Esc.
- Arquivos centrais: `public/mobile-ui.js`, `public/app.js`, `public/views2.js`, `server/access-policy.mjs`, `server/main.mjs` e `server/assistant.mjs`. O novo `scripts/ui_mobile.py` entrou na lista do CI. Há outras alterações locais anteriores à rodada. Confira `git status --short` e o diff antes de integrar.

## Validação e retomada

- O roteiro pareado passou no Chrome emulado. Cobriu os quatro destinos, prévia, aprovação, pedido de ajuste e conversa com o Nico em navegador sem `crypto.randomUUID`. Ainda falta testar num aparelho físico.
- O roteiro do Nico passou 56/56 na última leitura. O Workspace passou 26/26 e o rastreador percorreu 196 controles, sem problemas registrados, em uma rodada anterior. A auditoria passou 74/74 antes dos últimos ajustes. A checagem global anterior passou 250/250 e a sintaxe dos últimos arquivos JS tocados foi conferida separadamente.
- A bateria geral ficou pendente. Na última tentativa, `ui_providers.py` estourou o tempo de inicialização do serviço temporário e `ui_smoke.py` estourou o tempo aguardando a busca do catálogo de IAs. Os logs mais recentes estão em `%TEMP%\cr-confere-ui_providers.log` e `%TEMP%\cr-confere-ui_smoke.log`. Vale rodar ambos em sequência para separar problemas de ambiente e de código. Também houve timeouts nos testes de pasta externa e, em rodadas anteriores, no roteiro de execução/voz e no teste de desempenho da rádio. O último recorte de testes Node ficou em 63/65.
- Confirme que os roteiros de interface terminaram antes de editar, conforme o AGENTS.md. As mudanças estão no checkout local. Preserve as edições em paralelo e siga o procedimento seguro do projeto para eventual reinício.

## Próxima melhoria de produto · Espaço Vídeo

O print do Igor mostra o preset Padrão com Sala, Navegador e Nico dividindo a tela. Hoje já dá para selecionar o projeto de edição, abrir **Espaço → Vídeo** e carregar o endereço do HyperFrames Studio no navegador central.

A proposta é manter o HyperFrames no centro e usar o Nico como controle padrão. Um único indicador de produção, como “2 em andamento · 1 para revisar”, abriria **Agentes** no mesmo painel lateral do Nico. Cada linha mostraria nome, função e estado, com detalhes ao abrir. Preserve a sessão do editor ao alternar painéis. Depois, ligue **Ajustar** à entrega, versão e ponto do vídeo quando o player expuser essa informação. O redesenho da landing ficou para outra rodada.
