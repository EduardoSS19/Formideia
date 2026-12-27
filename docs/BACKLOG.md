# Backlog priorizado — critérios de aceite
Leia somente a tarefa escolhida. P0 antes de P1; expansão P2 suspensa até UX funcional. Status atual em STATUS.md. Uma entrega pequena por PR, sem duplicar trabalho existente. Nenhuma caixa abaixo implica que a feature está ausente: verificar implementação atual e corrigir lacunas.

## P0 — D1 Design: galeria e mídia (primeiro)
- [ ] Selecionar imagem individual no canvas (mouse, toque, teclado); trocar por mídia existente e upload via fluxo seguro Cloudinary; preservar ordem, metadados, escopo e identidade.
- [ ] Teste com arquivo sintético realmente servido: inserir → imagem carrega (naturalWidth > 0, resposta válida) → salvar → recarregar → publicar tenant sintético → imagem carrega no público. Testar troca individual, cancelamento, falha e mídia de outro tenant negada. Mockar provedor externo só na fronteira; URL fake sozinha não comprova carregamento. Não liberar original privado.
- [ ] Teste desktop e mobile; preservar hero/image, galerias e templates existentes. Verificar screenshots quando possível.

## P0 — D2 biblioteca e edição visual
- [ ] Poucas categorias por finalidade, busca, miniaturas representativas, variantes estruturalmente distintas, teclado e touch. Inserir seção com conteúdo real ou exemplo claramente identificado; não trocar dados existentes silenciosamente.
- [ ] Clique para editar texto/mídia; arraste/redimensionamento reais com pointer e alternativas acessíveis; reordenar obras e seções; persistência após reload, navegação e publicação. Corrigir cortes, largura, sobreposição toolbar/contorno e atualização do iframe. Não criar controles inertes.
- [ ] Antes/depois: descobrir na biblioteca, escolher duas mídias permitidas, render interativo e seguro, navegação/persistência e teste de arraste/teclado.

## P0 — N1 navegação e onboarding
- [ ] Sidebar vertical rolável, sem overflow horizontal, agrupamentos claros, foco e retorno ao dashboard. Testar telas estreitas, menus longos, estados vazio/erro.
- [ ] Onboarding: área de atuação, módulos opt-in, escolher modelo pronto ou do zero, conteúdo real/exemplo, ordem e páginas persistentes; não resetar template ao navegar/criar páginas. Preserve templates independentes e site legado.

## P1 — A1 agenda
- [ ] Calendário mês/semana/dia e lista, datas DD/MM/AAAA, 24h, pt-BR, timezone explícito (usar configuração do tenant ou padrão documentado); CRUD, navegação de períodos, estados vazio/erro, responsivo e testes de escopo/DST conforme aplicável.

## P1 — F1 formulários
- [ ] Editor de campos, rótulos/obrigatoriedade, destino e indicação de onde chegam submissões. Destinatários verificados configuráveis por formulário, validação no servidor; não permitir relay aberto. CSRF quando aplicável, rate limit e antispam, testes de isolamento e envio só por mocks/sandbox.

## P1 — C1 catálogo
- [ ] Visual com mídias, busca, filtros, estados de disponibilidade e CRUD completo; operações funcionais e escopo. Nenhum pagamento ou pedido real.

## P1 — O1 propostas/orçamentos
- [ ] Prévia/PDF, confirmação e destinatário explícito, envio funcional e histórico/status; falha/retry sem duplicar envio. Testes com mocks/sandbox somente, sem contato a clientes reais.

## P1 — J1 projetos
- [ ] Anexos privados com autorização de conta/projeto, upload/download e estados; acesso cruzado e anônimo negados. Se privacidade não comprovada, manter desabilitado e avançar outro módulo.

## P1 — primeiro subdomínio de cliente
- [ ] Publicar `augustodrums.formideia.com.br` com DNS explícito (sem curinga), `PLATFORM_ROOT_DOMAIN`/roteamento ativos e ativação explícita. Critérios: host serve somente o conteúdo do cliente; `/painel/`, `/admin/`, `/gestao/` e `/api/cms/` respondem 404; rollback desativa o domínio sem apagar conteúdo. Roteiro em `docs/first-subdomain.md`; origem, DNS e dados do cliente dependem de ação humana.
- [ ] Migrar a plataforma para `formideia.com.br`/`www` preservando o beta tester em produção, seus hosts legados, login/painel e links de convite/reset. Critérios: raiz/`www` servem vitrine e Studio opt-in (`PLATFORM_PUBLIC_HOST_ENABLED=true`); `/api/portfolio/`, `/api/contact/` e CMS legado isolados em 404; `www.lulibecker.com.br` intacto; convites/reset funcionam na raiz quando a flag está ativa. Código local e testes concluídos; origem, DNS, variáveis, acesso e deploys humanos pendentes. Roteiro em `docs/platform-domain-migration.md`.

## P2 — segurança e expansão (não iniciar antes de P0/P1, salvo desbloqueio)
- [ ] Cloudinary por tenant, originais autenticados e isolamento (#238); Google login/OAuth com integração sensível desativada e testes sintéticos. Não habilitar credenciais reais nem compartilhar segredos. Não retomar R2.
- [ ] Revisar dossiê PDF, portfólios direcionados, galerias privadas/central cliente, favoritos, comentários/aprovações, gestão clientes, certificados, vendas digitais/físicas, contratos, importação, marca d'água, exposições e lançamentos programados; confirmar o que já existe antes de desenvolver. Não mexer em planos/preços.
