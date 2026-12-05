# Integração de mídia R2 — staging

Todas as funcionalidades novas são opt-in. O Cloudinary permanece ativo.
A biblioteca privada fornece upload multipart, listagem paginada e preview de
variantes autenticado. Originais nunca são enviados pelo endpoint. Requer cota
configurada e Redis compartilhado, limites de corpo e concorrência no ingress.
O workspace multiusuário tem biblioteca React com upload e prévia. Ainda não há vínculo com obras, identidade e fundos.

A publicação de variantes é explicitamente administrativa, não vinculada ao
estado editorial. Configure um segundo bucket privado (sem r2.dev/domínio)
com credenciais próprias e TENANT_PUBLIC_R2_ENABLED=true,
TENANT_PUBLIC_R2_BUCKET, TENANT_PUBLIC_R2_ACCESS_KEY_ID,
TENANT_PUBLIC_R2_SECRET_ACCESS_KEY. Nunca use o bucket de originais no Worker.
Use somente staging até validar credenciais e fluxo. O comando
`python manage.py publicar_midia_r2 publish SITE BUNDLE --operator USER --confirm`
reserva a cota adicional, verifica hash, usa escrita condicional e metadados.
A ação revoke remove exclusivamente cópias públicas, verifica ausência e
libera reserva. Falhas mantêm reserva; operações interrompidas requerem
conciliação manual. A revogação do R2 não expurga cache de todos os PoPs:
TTL 60 s e caches locais existentes; expurgo global e corrida de preenchimento
de cache precisam de teste antes de produção. Não publicar conteúdo sensível.
A publicação de um conjunto pode ficar parcialmente visível durante a operação.

Não habilitar rotas de upload em produção nem executar publicação até validar
limites, permissões, armazenamento, revogação, entrega e qualidade no staging.

## Métricas da borda

Configure MEDIA_ANALYTICS_ACCOUNT_ID, MEDIA_ANALYTICS_DATASET e token restrito
MEDIA_ANALYTICS_API_TOKEN. O comando `python manage.py importar_metricas_edge YYYY-MM-DD --confirm-coverage`
consulta a API SQL, pondera amostras, rejeita truncamento e importa como estimativa.
Não executar agendado sem mecanismo confiável de confirmação de cobertura.
Não inclui tráfego CMS/preview nem custos reais do R2; esses coletores permanecem pendentes.
