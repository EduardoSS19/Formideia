# Migração da plataforma para `formideia.com.br` — roteiro seguro

Status: preparação de código e proteção de convites/reset concluídas. DNS, VPS,
Railway, banco de produção, certificados e deploy **não** foram alterados.

## Estado verificado em 26/12/2026

- `formideia.com.br` delega DNS ao Cloudflare (`margaret` e `rory`), mas só
  publica SOA; não há A/AAAA/CNAME para a raiz nem para `www`.
- `www.formideia.com.br` e `augustodrums.formideia.com.br` responderam
  NXDOMAIN.
- `www.lulibecker.com.br` continua no ar (home, `/studio/` e
  `/api/portfolio/` responderam 200), sem alteração.
- Existe um primeiro beta tester em produção. O domínio, a conta e o site
  dele **não** podem ser alterados por esta migração.

## Decisão de arquitetura que afeta o beta tester

O host público da plataforma (`formideia.com.br` e `www.formideia.com.br`,
quando `PLATFORM_PUBLIC_HOST_ENABLED=true`) usa `config.platform_public_urls`
e serve **somente** a vitrine pública, catálogo e demonstrações. Login, painel,
gestão, conta, convites e recuperação de senha continuam exclusivos dos hosts
legados (`www.lulibecker.com.br`, `lulibecker.com.br`, domínio Railway
configurado ou hosts adicionados explicitamente em `LEGACY_SITE_HOSTS`).

Consequências práticas:

- Migrar a vitrine para `formideia.com.br` **não** move o painel do beta
  tester. Ele continua entrando pelo host atual, com a mesma conta, sessão e
  dados.
- Não aponte `STUDIO_PASSWORD_RESET_ORIGIN` para `formideia.com.br` ou
  `www.formideia.com.br` enquanto as rotas privadas não existirem nesse host.
  Links de convite e de recuperação de senha levariam a 404.
- O código agora recusa essa configuração: `invite_origin()` lança erro e o
  pedido de recuperação não envia e-mail quando a origem é a raiz/wildcard da
  plataforma. Use a origem atual do Studio (por exemplo
  `https://www.lulibecker.com.br` ou o host de produção confirmado).
- Abrir o painel privado na raiz da plataforma é outra entrega, exige revisão
  de isolamento e não faz parte deste roteiro.

## Dados que ainda dependem de confirmação humana

1. Qual é o hostname/URL atual do beta tester em produção e qual conta ele usa.
2. Qual origem (hostname ou IP) receberá DNS de `formideia.com.br` e
   `www.formideia.com.br` (Railway, KingHost ou outra).
3. Se o ambiente do primeiro passo é staging ou produção.
4. Confirmação de que o site legado da Luli Becker permanece em
   `www.lulibecker.com.br`/`lulibecker.com.br`, sem redirecionamento para
   `formideia.com.br`.
5. Responsável humano por Cloudflare, variáveis e deploy.

Sem a origem confirmada, parar antes do DNS.

## 1. Separar o que muda e o que não muda

| Item | Ação |
| --- | --- |
| `www.lulibecker.com.br` e `lulibecker.com.br` | Preservar contas, dados, templates, mídia, DNS e certificado |
| Site/domínio/convite/reset do beta tester | Preservar; validar antes e depois sem alterar registros dele |
| `augustodrums.formideia.com.br` | Seguir `docs/first-subdomain.md` |
| `formideia.com.br` e `www.formideia.com.br` | Adicionar somente após confirmar origem e certificado |
| Painel privado | Continua no host legado atual; não migrar nesta etapa |
| Cloudinary / R2 / workers | Não alterar; R2 permanece suspenso |

## 2. Staging primeiro

No ambiente de staging já aprovado, sem tocar produção:

```dotenv
PLATFORM_ROOT_DOMAIN=formideia.com.br
PLATFORM_PUBLIC_HOST_ENABLED=true
TENANT_PUBLIC_ROUTING=true
# Origem real onde o Studio (login/painel) responde hoje no ambiente:
STUDIO_PASSWORD_RESET_ORIGIN=https://<host-atual-do-studio>
```

- `ALLOWED_HOSTS` e `CSRF_TRUSTED_ORIGINS` derivam automaticamente
  `formideia.com.br` e `*.formideia.com.br` de `PLATFORM_ROOT_DOMAIN`.
- `LEGACY_SITE_HOSTS` deve continuar com os hosts legados; nunca incluir o
  host do cliente nem remover os hosts usados pelo beta tester.
- Subir a aplicação, rodar `python manage.py check` e validar com `curl
  --resolve` antes de qualquer DNS público.
- Testar sem envio real de e-mail: login/painel no host atual, convite e reset
  usando a origem atual, vitrine pública em `formideia.com.br`, subdomínio de
  tenant e hosts desconhecidos em 404.

## 3. Cutover de produção (execução humana)

1. Fazer backup verificável do banco ativo e registrar o SHA implantado.
2. Confirmar que o beta tester, sua conta, site e URL atual continuam
   saudáveis antes da mudança.
3. Confirmar a origem e o certificado TLS (Cloudflare `Full (strict)` e
   `Always Use HTTPS`).
4. Criar registros explícitos para a raiz e `www` (sem curinga para clientes).
5. Aplicar as variáveis do bloco acima no serviço web, com
   `STUDIO_PASSWORD_RESET_ORIGIN` **no host atual do Studio**, e reiniciar.
6. Validar:
   - `https://formideia.com.br/` redireciona para `/studio/` e carrega a vitrine;
   - `/painel/`, `/admin/`, `/gestao/`, `/conta/`, `/entrar/` e `/api/cms/`
     respondem 404 em `formideia.com.br`;
   - `www.lulibecker.com.br` e o endereço do beta tester continuam iguais;
   - login e painel continuam funcionando no host atual do Studio;
   - convite e recuperação de senha continuam apontando para o host atual;
   - `augustodrums.formideia.com.br` segue o roteiro próprio.
7. Registrar SHA, URL, saída dos comandos, testes e lacunas em `docs/STATUS.md`.

## 4. Rollback

- Remover os registros de `formideia.com.br`/`www.formideia.com.br` no
  Cloudflare ou desligar `PLATFORM_PUBLIC_HOST_ENABLED`.
- Não alterar `LEGACY_SITE_HOSTS`, contas, sites, convites ou dados do beta
  tester.
- Se o problema for de roteamento de tenant, desativar os domínios de cliente
  antes de mexer em `TENANT_PUBLIC_ROUTING` (com a flag desligada hosts não
  reconhecidos podem herdar o site legado).
- Restaurar as variáveis anteriores e reiniciar; confirmar o host legado e o
  beta tester novamente.

## Limites

Preparação restrita ao repositório: helper de host, bloqueio de origem pública
em convites/reset, testes e documentação. Cloudflare, DNS, produção, VPS,
banco, certificados e envio real de e-mail continuam dependendo de ação humana
autorizada.
