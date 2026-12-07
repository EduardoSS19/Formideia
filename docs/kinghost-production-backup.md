# Backup PostgreSQL de produção na KingHost

Status: implementação proposta, não instalada nem ativada. Primeiro validar CI e executar um backup/restauração manual com credenciais restritas. Nenhuma alteração no Railway, DNS ou banco ativo.

## Configuração

- Criar bucket R2 privado dedicado `portfolio-production-backups`, sem acesso público, sem Worker, sem regra de expiração de objetos. Não compartilhar credenciais ou bucket de mídia.
- Token S3 com leitura/escrita de objetos somente nesse bucket. Restic precisa administrar seus próprios locks; a credencial de backup não é imutável. Manter segunda cópia independente contra comprometimento da VPS/conta.
- Instalar restic da distribuição Ubuntu 24.04. Instalar script e unidades revisadas a partir de um commit aprovado (root:root, script 0750, unidades 0644). Não executar checkout mutável como root.
- Criar diretório /etc/portfolio-production-backup com 0700. Arquivos restic.env e password com 0600, root:root. Gerar senha forte e guardar cópia em gerenciador de senhas fora da VPS; sem ela não é possível recuperar dados.
- restic.env (substituir placeholders localmente, nunca em chat/GitHub):

```
RESTIC_REPOSITORY=s3:https://ACCOUNT_ID.r2.cloudflarestorage.com/portfolio-production-backups/postgres
RESTIC_PASSWORD_FILE=/etc/portfolio-production-backup/password
AWS_ACCESS_KEY_ID=RESTRICTED_ACCESS_KEY
AWS_SECRET_ACCESS_KEY=RESTRICTED_SECRET_KEY
AWS_DEFAULT_REGION=auto
```

Inicializar o repositório uma única vez, em shell root com variáveis carregadas de forma segura (arquivo escrito e revisado pelo administrador, sem comandos), usando restic init. Não inicializar automaticamente em falhas de conexão. Conferir restic snapshots. Habilitar timer somente após teste real.

## Operação

- systemctl daemon-reload; systemctl start portfolio-production-backup.service; systemctl status portfolio-production-backup.service; journalctl -u portfolio-production-backup.service -n 30 --no-pager.
- Conferir /var/lib/portfolio-production-backup/last-success e restaurar snapshot exato em PostgreSQL 18 isolado, sem rede e sem contato com produção. Comparar tabelas, contagens e amostras sem vazar dados.
- Após validação: systemctl enable --now portfolio-production-backup.timer; systemctl list-timers portfolio-production-backup.timer.
- Frequência inicial: seis horas (RPO alvo seis horas, não garantido em falhas). O dump usa snapshot consistente sem parar o site; não equivale a PITR. O script lê o nome do banco Django ativo e não confia em POSTGRES_DB. O upload é criptografado pelo restic e lido de volta para conferir checksum e catálogo antes de registrar sucesso.
- Falha: serviço retorna erro e mantém último sucesso. Monitorar idade do último sucesso (alerta após 8h), espaço em disco e logs; alertas externos ainda não implementados. Após interrupção abrupta, verificar e remover somente spool/verify temporários, se não houver execução em curso.
- Retenção proposta: 8 últimos, 7 diários, 4 semanais, 6 mensais. Primeiro revisar restic forget --dry-run --host portfolio-production --tag postgres-production --keep-last 8 --keep-daily 7 --keep-weekly 4 --keep-monthly 6. Não executar forget ou prune automaticamente antes de aprovar retenção e testar a recuperação. Sem lifecycle no bucket: remover objetos individuais corrompe o repositório.
- Periodicamente executar restic check e exercício de restauração em banco isolado. Não restaurar sobre produção automaticamente.

## Escopo e pendências

Inclui somente PostgreSQL lógico, não mídias do Cloudinary/R2, Redis, roles, grants, arquivos .env, certificados, DNS ou configuração Nginx. Plano de desastre ainda precisa backup seguro das configurações e inventário de mídias, além de cópia independente. A restauração deve criar o papel de aplicação, banco novo, importar dump com --role e --no-owner --no-privileges, testar, e só então alternar conexão após aprovação. O CI usa banco sintético PostgreSQL 18 e repositório restic local, não valida credenciais ou conectividade R2 real. Nenhum dado de produção usado.
