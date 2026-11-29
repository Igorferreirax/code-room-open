# Code Room 0.4.2

Endurecimento de segurança (auditoria completa do servidor e atualizador) sobre a 0.4.1.

## O que mudou
- **Atualizador e scripts Windows:** verificação de SHA-256 no momento da instalação, proteção contra Zip Slip antes da extração, caminho absoluto do PowerShell e passagem do comando por variável de ambiente (`CR_UPD_CMD`).
- **Controle de acesso local e celular:** rotas sensíveis (provedores, conectores/login de CLI, inicialização com o Windows, MCP local, Hermes, voz global e abrir pasta) restritas ao acesso local direto; celular bloqueado para contratar especialistas/pacotes de escrita ou ligar agentes irrestritos; IP bloqueado por tentativas no pareamento (`/api/pair`) também bloqueado nas demais rotas da API.
- **Aprovações e execução:** tokens de aprovação isolados por tarefa com comparação em tempo constante (`timingSafeEqual`), regras "sempre nesta tarefa" bloqueadas para comandos proibidos e encadeamentos de shell, e checagens reforçadas em caminhos, prévias, checkpoints e arquivos.

## Testes
- 549 testes automatizados aprovados (`node --test test/*.test.mjs`).
- 74 de 74 verificações na auditoria de segurança (`node scripts/audit-security.mjs`).
- 255 de 255 arquivos com sintaxe validada (`node scripts/check.mjs`).
