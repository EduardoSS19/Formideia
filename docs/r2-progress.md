# Progresso da substituição do Cloudinary

## 5 de dezembro de 2026

O [PR #192](https://github.com/EduardoSS19/Portfolio_luli/pull/192) entrou no
`master` em `59cc2ab`, após o CI #1396. O
[PR #193](https://github.com/EduardoSS19/Portfolio_luli/pull/193) entrou em
`ae293b9`, após o CI #1398, com o comando de inventário offline em dry-run.
O [PR #194](https://github.com/EduardoSS19/Portfolio_luli/pull/194) entrou em
`1471961`, após o CI #1403, com o vínculo privado de capas no CMS.

A revisão encontrou entrega prematura em falha parcial, revogação que
dependia da expiração do cache, validação de cota fora do bloqueio de conta e
seleção implícita do formato da API de métricas. A correção usa um marcador R2
vazio criado após a verificação das variantes. O Worker consulta o marcador
antes de servir do cache. A revogação o remove primeiro. A consulta adiciona
um HEAD do R2 por resposta pública, inclusive em cache hit. A validação da
cota também passou a ocorrer sob bloqueio, e a consulta pede JSON explicitamente.

## Pendências

- Validar escritor e Worker juntos em staging com buckets distintos, chaves
  restritas, limites de ingresso e verificação de cache, concorrência e custos.
- Ligar galerias, identidade, fundos, perfis e seções à biblioteca.
  A primeira integração associa uma capa privada à obra pelo editor do CMS.
  A resolução pública da capa usa a variante publicada quando o hostname
  do Worker está configurado. Validar essa integração em staging.
  Preservar o fallback Cloudinary e impedir saída de URLs privadas em layouts públicos.
  Contabilizar referências atuais e históricas antes de despublicar ou excluir.
- Automatizar conciliação de reservas, uploads incompletos, integridade e
  órfãos. Um timeout na criação do marcador pode deixar um conjunto completo
  autorizado com reserva em falha. Revogue antes de repetir a publicação.
- Registrar cobertura e falhas de coleta e consolidar CMS, preview, público,
  cache hits e operações R2 por conta e site. Exibir medições e estimativas
  com sua origem e cobertura no CMS e na gestão.
- Ligar o manifesto offline à execução com checkpoints, verificação byte a
  byte e rollback. Comparar qualidade e desempenho com o legado em
  staging antes de pedir aprovação para a troca. Planejar a desativação do
  Cloudinary somente depois dessa validação e aprovação.

## 7 de dezembro de 2026

A leitura das configurações efetivas na KingHost confirmou uploads tenant,
variantes compactas e PUT verificado ativos em staging. Compressão rápida,
PUT paralelo e fila de ingestão estavam desativados. O benchmark sintético
confirmou assinaturas de variantes e mediu CPU e memória em um contêiner sem
acesso ao R2. A validação integrada do escritor e do Worker segue pendente.
Consulte o [handoff técnico](../HANDOFF_CODEX.md).

## 8 de dezembro de 2026

Validação em namespace sintético no R2 de staging, com 30 originais e 120 variantes relidas. Para JPEG, PNG e WebP, o endpoint privado do CMS devolveu os bytes esperados com HTTP 200 ao proprietário, 404 a um usuário de outra conta e 401 a uma requisição anônima. A resposta incluiu as diretivas de cache privado e no-store. Os sete testes locais de entrega pública do Worker passaram. A publicação integrada na borda segue pendente. As medidas fotográficas por tamanho e formato constam no [handoff](../HANDOFF_CODEX.md).
