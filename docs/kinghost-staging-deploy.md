
# Deploy KingHost — staging (fase 1)

O workflow KingHost staging dispara após CI **push na master** aprovado, não após CI de PR. Confere o SHA atual da master antes de compilar e antes de enviar. Um build obsoleto falha sem implantar. Imagem Docker etiquetada pelo SHA, transmitida por SSH (sem registry), preservando o projeto compose existente e os volumes. Não automatiza produção, DNS ou migração de Cloudinary.

## Instalação inicial (manual e ainda não executada)

1. Confirmar que /opt/portfolio-staging contém os arquivos .env.kinghost-staging, compose.kinghost-staging.yml e compose.ssh-staging.yml. Conferir o projeto portfolio-kinghost-staging, serviços web/db/redis, porta web 127.0.0.1:10001 -> 10000, nenhum volume do web, nenhuma sobrescrita de comando/entrypoint, DB de staging isolado e ausência de workers externos. O receiver recusa topologias diferentes. Validar pg_dump/pg_restore, Docker Compose v2, curl, python3, flock, gzip e espaço livre. Fazer backup externo e testar restauração em DB descartável antes de habilitar.
2. Como administrador, copiar os scripts versionados infra/kinghost/staging-deploy.sh e infra/kinghost/staging-ssh.sh de um commit revisado para /usr/local/sbin/portfolio-staging-deploy e /usr/local/bin/portfolio-staging-ssh, respectivamente. Dono root:root, modo 0755, diretórios pais não graváveis pelo usuário de deploy. Proteger também compose/env e diretório de trabalho; verificar que o usuário de deploy não pode alterá-los.
3. Criar usuário exclusivo de deploy com senha bloqueada, sem grupo docker, sem outros acessos privilegiados e chave SSH exclusiva. Configurar authorized_keys com prefixo: restrict,command="/usr/local/bin/portfolio-staging-ssh" seguido da chave pública. Não reutilizar chave root. Verificar política SSH para esse usuário: sem outras chaves/métodos interativos, sem encaminhamentos. Permitir somente sudo não interativo para /usr/local/sbin/portfolio-staging-deploy via sudoers validado com visudo. O receiver valida exatamente um SHA de 40 dígitos hexadecimais. O acesso de deploy continua sendo privilegiado indiretamente, pois executa imagem Docker; proteger chave, master e workflows.
4. Criar environment kinghost-staging no GitHub com os secrets KINGHOST_STAGING_HOST, KINGHOST_STAGING_USER, KINGHOST_STAGING_SSH_KEY e KINGHOST_STAGING_KNOWN_HOSTS. Este último deve conter chave de host SSH verificada por canal independente (console da VPS); não confiar em ssh-keyscan sozinho. Restringir environment à master conforme plano disponível. A chave privada nunca deve entrar no Git, logs ou chat.
5. Manter variável de repositório KINGHOST_STAGING_ENABLED ausente ou false até testar receiver, usuário e backup. Após CI e instalação revisada, definir true; o próximo CI push aprovado na master dispara staging. Não habilitar flags da fila de publicação nesta fase. Sem deploy de produção.

## Operação e falhas

O receiver serializa deploys com flock, exige 6 GiB livres, valida configuração, lê a imagem pelo stdin e verifica a etiqueta do SHA. Testa Django e plano de migração. Para web de staging antes do dump PostgreSQL, valida o catálogo via pg_restore -l e salva checksum (não equivale a restauração testada). Não remove volumes. O Dockerfile executa migrate/setup_admin antes do Gunicorn. Confere saúde HTTP, HTML do CMS, estado das migrações e imagem do container. Guarda imagem anterior, backup, release.yml e current-sha em /var/lib/portfolio-staging-deploy (root somente).

Para operações futuras usar os arquivos compose locais **mais** /var/lib/portfolio-staging-deploy/release.yml, se presente, e --no-build para não perder o pin da imagem. Não usar docker compose down -v ou prune indiscriminado. Dumps contêm dados privados; manter permissões, cópia externa e política de retenção manual até automatizar. Monitorar espaço e custo de minutos do Actions: streaming evita registry, mas cada build e transferência consome recursos.

Falha sem migrações pendentes: tenta restaurar imagem anterior e verificar saúde. Falha com migrações pendentes: para web e bloqueia novos deploys, preservando backup e marcador in-progress. Não restaura DB automaticamente. Se houver marcador, investigar containers, banco e backup, conferir compatibilidade e restaurar em banco isolado primeiro. Só retirar marcador após intervenção explícita e saúde verificada. O SHA anterior pode não estar registrado na primeira instalação. Desabilitar variável para parar novos deploys.

Limitações: scripts ainda não executados na KingHost; o backup foi projetado para o DB de staging local e pressupõe ausência de outros escritores. A checagem não valida R2/publicação. O processo separado processar_publicacoes ainda precisa entrar no compose após concluir revogação e teste de segurança. Promoção da mesma imagem para produção, HTTPS, restore drill e retenção automatizada são próximos passos. Railway segue produção.

## Worker de imagens (opcional)

O arquivo `infra/kinghost/compose.image-worker.yml` define um projeto separado
com um único processo e limites iniciais de 0,75 vCPU, 1 GiB de memória sem swap
e 32 PIDs. Usa somente a rede existente do staging e não publica portas. A
configuração inicial mantém o perfil inativo quando o serviço não é solicitado.
O limite deixa capacidade para os processos web e banco em uma VPS de 2 vCPUs.
O pico de memória medido em três imagens sintéticas não representa o pior caso
de um original de 20 megapixels.

Antes de iniciar, instalar por revisão manual a versão do receiver que recusa
deploy com o worker ativo. Operar início e parada do worker sob o mesmo
`flock` em `/var/lib/portfolio-staging-deploy/lock`, para evitar corrida com
deploy. Planejar pausa do intake, drenar o serviço e confirmar sua parada antes
dos backups e migrações. Um deploy nunca deve deixar um worker da release
anterior consumindo a fila. Confirmar saúde do novo web e fixar novamente a
imagem por SHA antes de reiniciar o worker.

Usar um arquivo de ambiente exclusivo com permissão 0600 e segredos restritos
ao staging. O worker precisa de sua própria `DJANGO_SECRET_KEY`, `DATABASE_URL`
e `REDIS_URL` de staging, as quatro variáveis de conexão do R2 privado
(`TENANT_R2_ACCOUNT_ID`, `TENANT_R2_BUCKET`, `TENANT_R2_ACCESS_KEY_ID`,
`TENANT_R2_SECRET_ACCESS_KEY`) e `TENANT_R2_ENABLED`. Para a validação
autorizada, alinhar `TENANT_MEDIA_UPLOADS_ENABLED`, `TENANT_R2_VERIFIED_PUT`,
`TENANT_MEDIA_COMPACT_VARIANTS` e `TENANT_MEDIA_QUEUE_ENABLED` com o web.
Conceder acesso apenas ao bucket privado de teste. O worker usa valores inertes
para satisfazer a inicialização do Django sem receber segredos do Cloudinary
ou do bucket público.

Validar a configuração com `docker compose --profile image-worker config --quiet`
usando `-f` com o arquivo do worker e as variáveis locais
`KINGHOST_IMAGE_WORKER_IMAGE` e `KINGHOST_IMAGE_WORKER_ENV`. O comando
apenas valida a composição. O heartbeat usa o filesystem temporário e só é
atualizado enquanto o processo mantém a sessão PostgreSQL exclusiva e progride
entre trabalhos. Ao receber SIGTERM, o worker termina o trabalho atual antes
de sair. Se a parada exceder cinco minutos, a recuperação trata um trabalho
interrompido como falha para conciliação.

O teste integrado exige uma conta e bucket de teste isolados, autorização
específica, picos de CPU/memória e p95 do CMS e da página pública com uploads.
Enquanto isso, manter a fila desativada. O fluxo de dashboard precisa usar
miniaturas locais, acompanhar o estado do job e liberar a seleção só quando
os derivados privados estiverem prontos.
