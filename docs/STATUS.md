# Status — ponto de retomada

## 10/12/2026

- D1 concluída (fatia segura): Designer abre `CmsImageBrowser`/`CmsImageDialog` ao clicar em imagens de seção, `hero`, itens de coleções (`custom`) e itens de flash/referências. Troca individual preserva textos e as demais imagens; reordenação por botões; `artwork_fit` (cover/contain) para seções de imagem; inspetor com miniaturas e estados de carregamento/erro/vazio. Nenhum original privado é exposto; o upload dedicado continua fora até a privacidade do original ser comprovada.
- Evidência D1: `cms-image-picker.spec.js` 15/15 em chromium-desktop, webkit-iphone e chromium-android; suíte chromium (`cms-content`, `cms-save-state`, `layout-live-preview`, `composable-page-renderer`) 128 passed/2 skipped/1 failed; mobile e galerias 74 passed/1 skipped/1 failed; build Vite aprovado. As duas falhas são pré-existentes e reproduzidas em `45e601f`: teste de flash depende de sessão do Django local (`:8000` responde 401) e foco após Escape no menu editorial falha apenas em webkit-iphone. Firefox não executado (binário ausente).
- Commit local na branch `opencode/form-editor`, sem push/merge. Próxima ação: revisão visual humana e PR pequeno; a troca por upload exige prova de privacidade do original.
- Editor de formulários redesenhado em `src/cms/CmsFormBuilder.jsx` e `.css`: biblioteca visual de tipos, edição contextual, duplicação/exclusão, reordenação por arraste e teclado, prévia responsiva, estados de carregamento/erro/vazio e feedback de salvamento. Contrato da API Django preservado.
- Build Vite aprovado. Quatro testes Playwright novos em `tests/e2e/cms-form-builder.spec.js` aprovados em chromium-desktop, chromium-android e webkit-iphone. Branch `opencode/form-editor`, sem push/merge. Próxima ação: revisão visual humana e PR pequeno.
- Base de staging verificada em `39efc9d` (#263).
- D1: a fatia de troca por mídia já publicada foi implementada hoje (seção e item). Permanece aberto apenas o upload dedicado: ele pede `type=upload`, o caminho compartilhado usa `default_storage` e exige privacidade comprovada do original antes de expor a troca no Designer.
- N1, navegação: região rolável inclui menu e rodapé, com seletor de site fora da rolagem. Build React aprovado e seis testes Playwright em Chromium e WebKit aprovados, incluindo 320 e 1024 px, navegação por teclado e troca de site. Onboarding permanece aberto.
- Branch `codex/formideia-sidebar-scroll`. Consultar o PR e os checks do head no GitHub antes do squash. Deploy e homologação humana pendentes.
