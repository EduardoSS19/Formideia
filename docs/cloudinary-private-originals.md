# Privacidade dos originais Cloudinary — fase 1 (não habilitar produção)

## Implementado nesta fase
- Primitivas de upload com delivery type `authenticated`, sem alterações nos bytes, sem fallback para a conta compartilhada.
- Referência interna que vincula a conta e o ambiente Cloudinary, e download assinado com validade de 120 segundos. A referência não é uma URL pública.
- Testes mockados de tipo de entrega, isolamento, credenciais e expiração.

## Bloqueios de lançamento
O fluxo atual de capa/galeria (#235/#236) ainda usa URLs públicas para rascunhos. Este PR **não altera esse fluxo**, não migra arquivos e não disponibiliza download no CMS. Não usar com dados reais antes de completar e homologar:
- Persistência do original por conta/site/obra e versão; autorização de membro em cada download, sem cache público nem URL assinada em serializers públicos.
- Preview privado e cópia pública otimizada criada exclusivamente na publicação; originais autenticados nunca expostos ao visitante; revisão de todas as rotas alternativas de edição e publicação.
- Despublicação, invalidação CDN e aviso de que downloads anteriores não podem ser revogados.
- Auditoria dos arquivos existentes; não modificar as obras da Luli automaticamente.
- Backup habilitado e restauração real em conta sintética; medir créditos e comparar hash dos bytes restaurados. Backup na mesma conta não substitui backup independente.
- Teste real com duas contas: URL autenticada sem assinatura e derivado sem assinatura devem falhar; acesso cruzado e listagem pública devem falhar; URL temporária deve expirar.
- OAuth Cloudinary (beta): autorização separada do login Google, validar ambientes, escopos, renovação, revogação e suporte a assinatura de download. Manter Gestão manual enquanto necessário. Não usar tokens Google como credenciais Cloudinary.

Referências: https://cloudinary.com/documentation/control_access_to_media ; https://cloudinary.com/documentation/using_oauth_to_access_cloudinary_apis

Não mesclar nem implantar automaticamente. Base temporária: branch de #236.

## Fase 2 — cofre privado por obra
A API opt-in `TENANT_CLOUDINARY_PRIVATE_ORIGINALS_ENABLED` (desligada por padrão) registra originais separadamente de Work.image e WorkImage, com SHA-256, tamanho, autor e data. Lista, upload e download exigem membro editor/admin/proprietário e escopo exato de site/obra, inclusive entre sites da mesma conta. Não expõe referências internas na listagem. Download usa redirecionamento sem cache e assinatura efêmera. Não substitui o fluxo de capa/galeria nem publica derivados. A remoção remota e compensação de uploads órfãos exigem auditoria posterior; nenhum dado real deve ser enviado.
