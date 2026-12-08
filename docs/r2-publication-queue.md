# Fila de publicação R2

Desabilitada por padrão. Só ativar após migrar banco, configurar R2 privado e público, host Worker e Redis compartilhado para uploads, e validar o fluxo completo em staging. Flags: TENANT_WORK_PUBLICATION_ENABLED=true e TENANT_PUBLICATION_QUEUE_ENABLED=true.

Executar um processo dedicado com o mesmo código e ambiente Django da aplicação:

    python manage.py processar_publicacoes

O processo consulta PostgreSQL a cada 3 segundos quando ocioso. Para teste controlado, usar --once. Não colocar o loop dentro do Gunicorn. Configurar reinício do container sem apagar volumes e acompanhar logs e consumo de recursos.

Cada obra tem um registro de solicitação, com progresso em conjuntos, não em bytes. O pedido HTTP não copia arquivos. O processo revalida autorização e seleção; apenas variantes são copiadas. O estado público só muda após a transação final. Há limite de dez solicitações ativas por conta. Repetir o pedido enquanto ativo não cria nova tarefa.

Falhas e interrupções: não repetir automaticamente operações ambíguas. Uma morte abrupta pode deixar tarefa running e reservas pendentes. Antes de recuperar, confirmar que o processador parou e conciliar inventário, objetos e marcadores no R2. Não editar estados ou apagar reservas sem essa conferência. A recuperação de tarefas abandonadas e a revogação de bundles sem referências ainda precisam de implementação. O Worker pode servir versões de bundles já ativados mesmo se a obra não for publicada; não confundir remoção do portfólio com revogação de URL. Manter o recurso desativado em produção até completar essas garantias e testar.

Nenhuma mudança no site legado quando flags estão desabilitadas.

## Recuperação e limpeza controlada

O processador exige PostgreSQL direto (sem pool em modo transaction) e adquire advisory lock de sessão. Ao iniciar, marca trabalhos abandonados como falhos para conciliação, sem repetir gravações nem liberar cotas. Uma sessão perdida exige reiniciar o processo. O comando de limpeza abaixo é manual, não um coletor automático.

    python manage.py limpar_publicacao_r2 SITE_ID BUNDLE --operator USUARIO

Sem --confirm, apenas verifica referências e informa os registros. Com --confirm, exige exclusividade do processador, não permite remover conjuntos referenciados por nenhuma obra publicada ou tarefa ativa e remove primeiro o marcador público, depois variantes. --reconcile-pending exige --confirm e manutenção: pare outros comandos de publicação e confira que não há escritores antigos ativos antes de usar. Não remove originais. A revogação de URL após despublicar não é automática nesta versão. Não habilitar em produção até validar a manutenção, automação de revogação, recuperação e staging real.

Recortes repetidos com a mesma receita e fonte reaproveitam conjuntos completos no mesmo site. Isto não elimina cópias físicas de originais entre receitas distintas nem garante deduplicação de solicitações simultâneas.

## Atualização automática e worker de staging

Salvar metadados ou alterar capa/galeria de uma obra ativa registra a atualização na mesma transação, quando a fila está habilitada. Rascunhos não são publicados automaticamente. Edições aguardando são agrupadas; durante uma cópia, a próxima seleção autorizada fica registrada separadamente e só é promovida quando não há gravação ambígua. A versão anterior das imagens continua disponível. Os metadados mantêm o comportamento existente (alteração imediata). Não há garantia de snapshot editorial completo. Falhas de conciliação exigem operador, sem retry automático.

Antes de iniciar `compose.publication-worker.yml` instale a versão correspondente do receiver root-owned: ele precisa bloquear deploy enquanto qualquer worker estiver ativo. Use a imagem exata do release e um arquivo de ambiente dedicado, modo 0600, com banco/Redis staging, R2 privado e público com escopos distintos (somente os buckets staging), flags de publicação e host staging. Não incluir segredos de Cloudinary ou produção. Não usar `docker exec` permanente. Faça drain e pare ambos os workers antes de cada deploy. O worker dedicado tem limites iniciais de 0.35 vCPU e 512 MiB; medir em staging antes de ampliar. A revogação automática de URLs de mídia removida ainda exige implementação e validação; utilizar apenas imagens sintéticas até lá.
