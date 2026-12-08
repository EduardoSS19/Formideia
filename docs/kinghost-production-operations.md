# KingHost: IP real, promoção e recuperação

## IP de visitante (opt-in)

- Por padrão TRUSTED_CLIENT_IP_PROXIES vazio: não confiar em cabeçalhos HTTP.
- Nginx deve confiar em CF-Connecting-IP somente quando a conexão vem dos CIDRs oficiais Cloudflare, atualizados por fonte oficial. Sobrescrever (nunca concatenar) X-Portfolio-Client-IP com $remote_addr em toda rota encaminhada para Gunicorn. Não usar X-Forwarded-For fornecido pelo cliente.
- Gunicorn deve permanecer ligado exclusivamente à porta interna publicada em 127.0.0.1:10002. Não conectar containers de outros tenants à rede de produção. O gateway do Docker é parte da fronteira de confiança: processos locais autorizados a alcançar o upstream também podem enviar o cabeçalho. Não habilitar em rede compartilhada com código não confiável.
- Confirmar o peer real observado pelo Gunicorn antes de configurar TRUSTED_CLIENT_IP_PROXIES com o endereço exato; não usar uma sub-rede inteira. Inspecionar a rede e verificar após recriação dos containers. Sem comprovação manter desativado.
- Validar em staging com duas origens, IPv4/IPv6 e cabeçalho forjado; testar acesso direto e via Cloudflare. Conferir que contato e recuperação de senha continuam limitados, sem disparar e-mails reais. Não registrar IPs em logs de aplicação para diagnóstico permanente.
- Ativar em produção somente após revisão e teste; reverter removendo TRUSTED_CLIENT_IP_PROXIES e recriando web com a configuração anterior.

## Promoção (planejamento, ainda não instalada)

A produção KingHost é separada do staging. A instalação manual de produção usa compose.yml e compose.override.yaml; a aplicação utiliza um banco restaurado separado, e não necessariamente POSTGRES_DB do container. A promoção deve ler o banco ativo da configuração de web, nunca presumir o nome do banco inicial.

1. CI push na master aprovado; staging implanta e registra SHA e ID imutável da imagem.
2. Aprovação manual de promoção do SHA atualmente saudável em staging. Não recompilar nem promover tags flutuantes. Validar integridade da imagem e configuração de produção; bloquear mudanças concorrentes em staging e produção.
3. Backup do banco ativo com catálogo, checksum, restauração ensaiada e cópia criptografada fora da VPS. Credenciais separadas, nenhum segredo em workflow ou log.
4. Verificar plano de migração antes de parar web; se houver migrações, bloquear promoção automática até revisão específica. Preservar a imagem anterior e configuração, não executar setup_admin automaticamente.
5. Recriar somente web, sem recriar Redis ou PostgreSQL. Testar health, site público com Host e HTTPS reais, estado de migrações e imagem. Se falhar sem alteração de schema, voltar à imagem anterior. Se houver mudança de schema, intervenção manual; nunca restaurar banco automaticamente descartando novas gravações.
6. Registrar SHA, backup e resultado. Manter aprovação separada da permissão de deploy de staging. Desativar o Railway somente depois de confirmar DNS, ausência de gravações divergentes e independência operacional.

Este documento não ativa flags, não altera DNS e não instala scripts na VPS.

## Primeira implementação: promoção manual na VPS

O script `infra/kinghost/production-promote.sh` é uma fundação ainda não instalada. Instalar somente a versão revisada, root:root 0750, fora de checkout mutável. Executar como root com o SHA completo explicitamente aprovado. Usa lock compartilhado com o receiver de staging, exige a imagem exata em execução e saudável, rejeita migrações pendentes, volumes web e topologias inesperadas. Requer o serviço de backup externo já configurado e uma cópia verificada nova do banco ativo. Não chama setup_admin nem restaura dados automaticamente.

O override de produção deve ser JSON e conter um comando Gunicorn explícito (não shell). Se o ambiente real divergir, não contornar o teste: revisar a composição sem imprimir segredos. O script mantém cópias root-only da configuração original e de rollback, registra a promoção e bloqueia novas execuções se houver interrupção. A verificação de saúde usa o Nginx e o HTTPS locais para evitar cache ou DNS antigo. Não inclui worker nem mudanças de schema; essas evoluções precisarão de procedimento próprio.

Antes da primeira execução real: ensaiar em ambiente isolado com a mesma topologia, validar backup externo, falha de health e rollback. Verificar espaço em disco e capacidade. A execução recria web e pode causar uma breve interrupção; escolher janela aprovada. Para a futura integração GitHub Actions, usar identidade SSH separada de staging, forced command de allowlist (somente promoção de SHA), sem shell interativo, sem acesso Docker direto e sem encaminhamento, chaves em secrets de ambiente e verificação de host. Exigir aprovação explícita; não instalar a identidade ou conceder acesso root genérico. O script ainda não inclui esse receiver nem workflow.

## Sessão de instalação consolidada — administrador presente

**Não executar agora:** esta lista é um plano para a janela aprovada pelo responsável. Cada etapa depende da anterior; parar se algum resultado não corresponder. Não alterar DNS, Railway, mídia ou dados ativos durante a preparação.

| Ordem | Entrega e critério de avanço |
| --- | --- |
| 1 | Inventário somente leitura: versão do Docker Compose, espaço livre (mínimo de 4 GiB exigido pelo promotor), serviços e saúde de produção/staging, SHA atual e formato do override. Confirmar que o comando resolvido de web inicia com `gunicorn`, contém `config.wsgi:application`, usa 127.0.0.1:10002 e não possui volumes nem entrypoint adicional. Não imprimir compose config completo, env ou segredos. |
| 2 | Backup R2: seguir [kinghost-production-backup.md](kinghost-production-backup.md). Criar bucket privado separado, token restrito e senha Restic guardada fora da VPS; instalar somente artefatos revisados. Inicializar uma vez, executar o serviço, conferir snapshot e restaurá-lo em PostgreSQL 18 isolado. Só habilitar o timer após a restauração aprovada. |
| 3 | Ensaio completo: em host/runner descartável, com Compose, Nginx e banco sintéticos, verificar promoção da mesma imagem, rollback por health inválido e bloqueio de backup/migração. O CI atual simula Docker e systemd; não substitui esse ensaio. Não instalar o promotor real antes de passar. |
| 4 | Administração remota: preparar identidade exclusiva descrita abaixo. Validar tentativas permitidas e negadas em ambiente descartável; instalação na VPS e inclusão de secrets dependem de aprovação separada. |
| 5 | IP real: verificar CIDRs oficiais do Cloudflare e peer observado em staging; seguir a seção de IP acima, testar cabeçalho forjado e IPv4/IPv6. Manter flag desativada até validação. |
| 6 | Promoção: após revisão e janela explicitamente autorizadas, usar SHA imutável saudável, backup novo verificado e procedimento acima. Registrar resultado sem credenciais; em falha de rollback ou marcador in-progress, interromper e diagnosticar manualmente. |

### Contrato para o futuro receiver SSH de produção

- Conta dedicada distinta de staging e dos logins administrativos; sem senha, grupo docker ou acesso genérico via sudo. Chave própria, host key fixada e segredo em ambiente protegido do GitHub com aprovação humana. Nunca reutilizar chave de staging.
- Forçar comando fixo, sem PTY, agent/X11 forwarding, port forwarding ou execução de comandos arbitrários. A identidade não pode escrever no dispatcher, scripts, estado de deploy ou composição. O dispatcher deve ser administrado por root fora de checkouts mutáveis.
- Allowlist estrita: aceitar somente o comando literal de promoção seguido de exatamente um SHA minúsculo hexadecimal de 40 caracteres. Não usar eval, shell -c com entrada remota, interpolação de caminhos ou encaminhamento de variáveis arbitrárias. Invocar somente o promotor revisado com argumento validado e ambiente mínimo; qualquer outro comando deve falhar sem efeitos.
- Se necessário, elevação limitada exclusivamente ao dispatcher/procedimento revisado, com validação novamente no lado privilegiado; nunca liberar bash, docker, systemctl, sudo genérico ou escrita arbitrária. A identidade e o caminho privilegiado exigem teste de segurança e revisão antes de ativação.
- Ensaiar rejeição de comandos vazios, shell, argumentos extras, metacaracteres, SHA inválido, forwarding e acesso a arquivos; confirmar que a chave de staging não tem a permissão de produção. Auditar somente ação, SHA e resultado. Não configurar receiver ou workflow de produção nesta sessão de preparação de código.

### Evidências que ainda precisam ser coletadas

- Backup R2 real: snapshot recente verificado, restauração isolada e timer; o teste sintético não comprova conectividade nem credenciais reais.
- Promoção e rollback: ensaio completo com containers e proxy reais, compatibilidade da configuração e revisão do PR.
- IP real: teste de origem e spoofing com configuração real; manter opt-in desativado.
- SSH: teste de isolamento e allowlist, revisão independente e confirmação explícita de instalação; nenhuma credencial deve ser enviada pelo chat.
