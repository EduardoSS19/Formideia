# Contexto técnico — Formideia
Snapshot: 10/12/2026. Leia apenas a seção necessária. O código e os workflows atuais prevalecem sobre este mapa.

## Produto
SaaS multiartista/multiprofissional: portfólio personalizável, CMS visual, gestão de clientes e serviços. O portfólio da Luli Becker é um tenant legado protegido, não a base estética obrigatória para os demais. Templates devem ter identidade própria. A plataforma é formideia.com.br; não alterar DNS/domínios neste sprint.

## Stack e pontos de entrada confirmados na master
- React 18 + Vite 5; Django; PostgreSQL; Redis/filas no ambiente KingHost. O README ainda descreve Railway e é histórico, não runbook atual.
- Designer: src/layout/VisualEditor.jsx, SectionCatalog.jsx, visual-editor.css; src/cms/CmsLayoutManager.jsx e .css. Integração do CMS: src/cms/CmsPage.jsx e CmsTenantWorkspace.jsx. Render público: src/App.jsx.
- Obras/mídia: src/cms/CmsTenantWorks.jsx, tenancy/private_api.py; procure MediaLibrary e seus consumidores com rg. Antes/depois: src/components/BeforeAfter.jsx.
- Gestão: src/cms/CmsWorkspaceModules.jsx, studio_workspace/views.py; propostas: src/cms/CmsProposals.jsx, studio_proposals/models.py e views.py. Rotas: portfolio/urls.py.
- Para agenda/formulários/catálogo/projetos, use rg nos diretórios src/cms, studio_* e tenancy; não invente caminhos nem reescreva módulos antes de localizar a implementação.
- CI: .github/workflows/ci.yml; regressão CMS: tests/e2e/cms-save-state.spec.js. Dockerfile e .dockerignore controlam ativos de exemplo.
- Scripts confirmados em package.json: npm ci; npm run build; npm run test:e2e -- <arquivo>. Django: python manage.py check; python manage.py test <app>. Use a configuração de teste local/CI existente e dependências lockadas; confira configuração Playwright antes de rodar. Nunca aponte testes ao banco real.

## Decisões operacionais
Master é staging somente; produção KingHost, VPS, workers, DNS e site legado são fora de escopo. Cloudinary é o provedor atual; R2 congelado. docs/r2-progress.md é histórico útil APENAS para uma futura retomada expressamente autorizada. Não reativar R2 nem apagar mídia.
Separar draft/preview/publicação e propriedade por conta/site. Reutilizar IDs de mídia e resolver URLs autorizadas no servidor; originais privados nunca em payload público. Preservar bytes do original, variantes explícitas, fallback JPEG/PNG, qualidade e métricas separadas de CMS/preview/público. Isolamento e privacidade exigem testes backend negativos, não apenas esconder botões.
