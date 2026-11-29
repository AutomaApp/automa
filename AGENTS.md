# AGENTS.md — HERMES Browser Agent

Preserve o motor e editor visual do Automa; isole personalizações futuras em `src/hermes/` usando os seis hooks `@hermes` (introduzidos na Fase 2 em substituição a `@business`). Trabalhe em branches separadas e PRs pequenos.

Mantenha a licença GNU AGPL v3.0, dependências compatíveis e todos os créditos e cabeçalhos originais. Exiba “Based on Automa (AGPL-3.0)” na interface, README e NOTICE.

Não adicione telemetria, chamadas externas não autorizadas, Gemini ou outras integrações de IA nesta fase, nem dados, URLs ou credenciais corporativas reais. Não armazene senhas corporativas na extensão; reutilize a sessão autenticada do usuário.

Antes de finalizar PRs, execute `pnpm install --frozen-lockfile`, `pnpm run build` (verifique `build/manifest.json`) e `pnpm run lint`; a partir da Fase 5, execute também os testes unitários.
