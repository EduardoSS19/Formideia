# Publicação automática — Cloudinary (staging)
 
Substitui o objetivo funcional do PR #233 sem incorporar a fila R2, workers, migrações ou infraestrutura daquele PR. No modo Cloudinary atual, os metadados e as referências de capa/galeria de uma obra ativa são lidos diretamente pelo serializer público; não há uma segunda etapa de publicação. O estado de publicação continua explícito: salvar não torna um rascunho ativo. O editor informa isso somente no fluxo Cloudinary sem mídias R2 retidas.
 
Testes sintéticos verificam o conteúdo entregue pelo serializer público e pela prévia da versão publicada após edições, reordenação, substituição e exclusão de imagens, e que falhas preservam a referência anterior. Nenhuma credencial real é usada.
 
A ausência de uma obra em listagem pública **não garante privacidade do arquivo**. O fluxo Cloudinary legado ainda pode usar URLs públicas. Não ativar para dados reais antes da homologação do #238. A publicação de derivados de originais autenticados permanece responsabilidade do #238; preservar a separação entre os dois fluxos. Nenhuma alteração de VPS, workers, R2 ou produção.
