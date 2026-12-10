# Status — ponto de retomada

## 10/12/2026

- Editor de formulários redesenhado em `src/cms/CmsFormBuilder.jsx` e `.css`: biblioteca visual de tipos, edição contextual, duplicação/exclusão, reordenação por arraste e teclado, prévia responsiva, estados de carregamento/erro/vazio e feedback de salvamento. Contrato da API Django preservado.
- Build Vite aprovado. Quatro testes Playwright novos em `tests/e2e/cms-form-builder.spec.js` aprovados em chromium-desktop, chromium-android e webkit-iphone. Branch `opencode/form-editor`, sem push/merge. Próxima ação: revisão visual humana e PR pequeno.
- Base de staging verificada em `39efc9d` (#263).
- D1 aberta. O upload dedicado atual pede `type=upload` e o caminho compartilhado usa `default_storage`. A troca individual via upload aguarda privacidade comprovada do original. A biblioteca existente lista mídias de obras ativas do site. Próxima fatia segura de D1: troca por mídia já publicada, com referência por item e teste de persistência/publicação.
- N1, navegação: região rolável inclui menu e rodapé, com seletor de site fora da rolagem. Build React aprovado e seis testes Playwright em Chromium e WebKit aprovados, incluindo 320 e 1024 px, navegação por teclado e troca de site. Onboarding permanece aberto.
- Branch `codex/formideia-sidebar-scroll`. Consultar o PR e os checks do head no GitHub antes do squash. Deploy e homologação humana pendentes.
