# R2: preparação e migração de mídia

Esta etapa configura apenas o alias privado `tenant_private`, desativado por padrão.
O armazenamento legado, as URLs existentes, o DNS e os dados da Luli permanecem intactos.
Nenhuma rota de upload ou publicação é habilitada nesta etapa.

## Configuração segura

1. Criar um bucket R2 Standard dedicado a arquivos privados. Não habilitar r2.dev
   nem domínio personalizado público nesse bucket.
2. Criar credenciais S3 com permissão de leitura/escrita somente nesse bucket.
   Não usar token global da conta. Previews devem ter bucket e credenciais próprios
   ou manter a integração desativada; não compartilhar segredos de produção.
3. Injetar segredos no ambiente de destino, sem commit nem log de seus valores:

| Variável | Finalidade |
| --- | --- |
| TENANT_R2_ENABLED | true apenas após provisionamento; false por padrão |
| TENANT_R2_ACCOUNT_ID | ID Cloudflare (32 caracteres hexadecimais) |
| TENANT_R2_BUCKET | bucket privado dedicado |
| TENANT_R2_ACCESS_KEY_ID | credencial S3 restrita ao bucket |
| TENANT_R2_SECRET_ACCESS_KEY | segredo S3 restrito ao bucket |

A configuração incompleta falha explicitamente, sem fallback para Cloudinary.
O endpoint S3 é construído pelo ID da conta; região auto, path-style e SigV4.
O backend não expõe URLs de arquivos privados. A configuração não consegue
atestar que o bucket não possui uma rota pública: verificar isso no painel
Cloudflare antes de ativar. O padrão atende o endpoint R2 sem jurisdição especial.

## Sequência de entrega

- Validar onboarding e isolamento no CI; validar manualmente o fluxo no preview.
- Validar credenciais e operação de escrita/leitura em bucket de teste separado.
- Projetar originais e variantes estáveis (Pillow/libvips), contabilizando todos
  os bytes e operações por conta; preservar qualidade e transparência.
- Entrega pública: usar namespace/bucket de publicação separado e somente
  objetos explicitamente publicados; CDN e cache por chave imutável.
- Migrar legado com inventário de referências, manifesto de origem/destino,
  verificação de checksum, bytes e dimensões, checkpoints e rollback.
- Só trocar referências após validação visual dos portfólios; não remover
  Cloudinary até confirmar integridade e restauração. Nunca apagar originais
  apenas por uma ausência momentânea de referência.
- Finalizar upload, exclusão e conciliação de cotas usando o novo armazenamento.

Referências:
- https://developers.cloudflare.com/r2/examples/aws/boto3/
- https://developers.cloudflare.com/r2/api/s3/api/
- https://django-storages.readthedocs.io/en/1.14.5/backends/amazon-S3.html

## Manifesto em dry-run

Use uma cópia de leitura do banco e um inventário local do mesmo ambiente Cloudinary.
O JSON de entrada deve reunir todas as páginas de `resources` de imagens
`upload`, com `cloud_name`, `complete: true` e a lista `resources` no nível raiz.
Cada recurso deve incluir `asset_id`, `public_id`, `type`, `resource_type`,
`version`, `bytes`, `format`, `width` e `height`. Só declare a coleta completa
após esgotar a paginação e verificar todos os resultados.

```sh
python manage.py planejar_migracao_cloudinary inventario.json --cloud-name seu-ambiente > manifesto.json
```

O dry-run não consulta provedores nem modifica o banco. O manifesto indica
candidatos por site, referências compartilhadas ou ambíguas e arquivos fora dos
limites do pipeline. O contador indica referências normalizadas sem
correspondência no inventário. A varredura cobre mídia de perfil, obras,
galerias, fundos, layouts atuais e históricos, catálogo, links de referências
e miniaturas de vídeos. Revise URLs em outros campos e fontes antes de
concluir a atribuição. A ausência de candidato a referência não autoriza
exclusão. Uma etapa posterior precisará verificar a versão servida, o conteúdo,
os checksums e os pontos de retomada antes de efetuar qualquer troca.
