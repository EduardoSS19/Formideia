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
A publicação cria um marcador R2 vazio após verificar todas as variantes.
Se a resposta de ativação se perder, o conjunto completo e a reserva são
preservados para revogação explícita. A ação revoke remove e verifica primeiro
o marcador, depois remove as cópias públicas e libera a reserva. Falhas mantêm
a reserva. Operações interrompidas requerem conciliação manual.
O Worker consulta o marcador antes de servir inclusive em cache hit.
Valide a revogação em staging com o Worker e o escritor desta mesma versão.

Não habilitar rotas de upload em produção nem executar publicação até validar
limites, permissões, armazenamento, revogação, entrega e qualidade no staging.

## Entrega pública de capas

`TENANT_PUBLIC_MEDIA_HOST` recebe somente o hostname HTTPS do Worker.
Vazio por padrão, mantém a resolução de capa legada. A seleção privada no
CMS fica separada da capa em exibição. Após publicar as variantes do
conjunto, aplique a capa com
`python manage.py publicar_capa_r2 publish SITE OBRA --bundle CONJUNTO --operator USER --confirm`.
Uma obra pública só usa a capa aplicada se o hostname estiver configurado e
houver variante JPEG ou PNG publicada no mesmo site. A ação `revoke` de
`publicar_capa_r2` restaura a capa legada da obra e remove o vínculo público.
A revogação das variantes pelo comando de mídia mantém esse vínculo. Se
as variantes do mesmo conjunto forem republicadas, a capa poderá voltar.
Para
rollback global, esvazie `TENANT_PUBLIC_MEDIA_HOST` e redeploy.

Em staging, use dois buckets sem domínio direto ou `r2.dev`, credenciais
de objetos restritas a cada bucket e um hostname exclusivo para o Worker.
Valide a seleção, a entrega, a revogação, a troca de volta para a URL
legada e a recuperação com o hostname desabilitado. A imagem de
compartilhamento permanece na configuração legada. O Worker deve usar
somente o bucket de variantes publicadas. Uma indisponibilidade do Worker
com uma publicação ativa exige rollback de configuração.

## Métricas da borda

Configure MEDIA_ANALYTICS_ACCOUNT_ID, MEDIA_ANALYTICS_DATASET e token restrito
MEDIA_ANALYTICS_API_TOKEN. O comando `python manage.py importar_metricas_edge YYYY-MM-DD --confirm-coverage`
consulta a API SQL, pondera amostras, rejeita truncamento e importa como estimativa.
Não executar agendado sem mecanismo confiável de confirmação de cobertura.
Não inclui tráfego CMS/preview nem custos reais do R2; esses coletores permanecem pendentes.
