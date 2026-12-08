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
