# Migração da plataforma para `formideia.com.br` — roteiro seguro

Status: código local pronto para a raiz completa da plataforma (vitrine + Studio).
DNS, VPS, Railway/KingHost, banco de produção, certificados, deploy e envio
real de e-mail **não** foram alterados por esta preparação.

## Estado verificado em 26/12/2026

- `formideia.com.br` delega DNS ao Cloudflare (`margaret` e `rory`), mas só
  publica SOA; não há A/AAAA/CNAME para a raiz nem para `www`.
- `www.formideia.com.br` e `augustodrums.formideia.com.br` responderam
  NXDOMAIN.
- `www.lulibecker.com.br` continua no ar (home, `/studio/` e
  `/api/portfolio/` responderam 200), sem alteração.
- Existe um primeiro beta tester em produção. O domínio, a conta, o site e os
  dados dele não são alterados por esta migração; o usuário informou que ele
  ainda não mexeu na conta/site.

## Decisão de arquitetura

Com `PLATFORM_ROOT_DOMAIN=formideia.com.br` e
`PLATFORM_PUBLIC_HOST_ENABLED=true`, `formideia.com.br` e
`www.formideia.com.br` passam a ser a casa completa da plataforma:

- `/` redireciona para `/studio/` (vitrine pública) e aceita apenas
  demonstrações sintéticas e prévias privadas autorizadas;
- `/studio/` serve a vitrine pública;
- `/entrar/`, `/sair/`, `/conta/...`, `/painel/?workspace=sites`, aceite de
  convite e recuperação de senha funcionam na raiz;
- `/gestao/` continua exclusivo de superusuário e `/admin/` exige staff;
- `/api/cms/sites/` e `/api/cms/sites/<id>/...` continuam exigindo vínculo
  ativo do usuário com o site (o superusuário não herda acesso por ser staff).

Isolamento do portfólio legado da Luli:

- `/api/portfolio/`, `/api/contact/`, o CMS legado sem escopo de site
  (`/api/cms/overview/`, `/api/cms/works/`, etc.) e páginas legadas como
  `/obra-legada` e `/sobre` respondem **404** na raiz da plataforma, mesmo
  para staff autenticado;
- `www.lulibecker.com.br` e `lulibecker.com.br` continuam servindo o portfólio
  legado, o CMS antigo e o painel legado sem redirecionamento;
- `/painel/` na raiz redireciona para `/painel/?workspace=sites`; o painel
  antigo permanece apenas nos hosts legados;
- prévias privadas na raiz (`/?layout_preview=1&layout_preview_live=1&tenant_preview=<id>`)
  exigem vínculo ativo com o site; tokens legados (`preview_token` e
  `category_preview_token`) não entram no shell da raiz;
- demonstrações sintéticas continuam públicas com `noindex, nofollow`;
- `PLATFORM_NAME` (padrão `Formideia`) define o título da vitrine e do painel.

Convites e recuperação de senha:

- com `PLATFORM_PUBLIC_HOST_ENABLED=true`, `STUDIO_PASSWORD_RESET_ORIGIN` pode
  apontar para `https://formideia.com.br` ou `https://www.formideia.com.br`,
  pois `/entrar/`, `/painel/`, `/conta/convite/...` e `/conta/redefinir/...`
  respondem nesse host;
- com `PLATFORM_PUBLIC_HOST_ENABLED=false`, a raiz responde 404 (exceto
  `/api/health/`) e o código continua recusando convites/não enviando reset
  apontando para ela. Nesse caso, mantenha `STUDIO_PASSWORD_RESET_ORIGIN` no
  host onde o Studio está ativo.

## Dados que ainda dependem de confirmação humana

1. Qual é o hostname/URL atual do beta tester em produção e qual conta ele usa.
2. Qual origem (hostname ou IP) receberá DNS de `formideia.com.br` e
   `www.formideia.com.br`. O `README.md` ainda descreve Railway, enquanto
   `docs/CONTEXT.md` aponta KingHost como ambiente atual; confirmar o provedor
   real de produção antes do cutover.
3. Se o ambiente do primeiro passo é staging ou produção.
4. Confirmação de que o site legado da Luli Becker permanece em
   `www.lulibecker.com.br`/`lulibecker.com.br`, sem redirecionamento para
   `formideia.com.br`.
5. Responsável humano por Cloudflare, variáveis, backup e deploy.

Sem a origem confirmada, parar antes do DNS.

## 1. Separar o que muda e o que não muda

| Item | Ação |
| --- | --- |
| `www.lulibecker.com.br` e `lulibecker.com.br` | Preservar contas, dados, templates, mídia, DNS, certificado e painel legado |
| Site/domínio/convite/reset do beta tester | Preservar dados; validar antes e depois sem alterar registros dele |
| `augustodrums.formideia.com.br` | Seguir `docs/first-subdomain.md` |
| `formideia.com.br` e `www.formideia.com.br` | Adicionar somente após confirmar origem e certificado |
| Painel privado | Passa a funcionar na raiz quando `PLATFORM_PUBLIC_HOST_ENABLED=true`; continua funcionando nos hosts legados |
| Cloudinary / R2 / workers | Não alterar; R2 permanece suspenso |

## 2. Staging primeiro

No ambiente de staging já aprovado, sem tocar produção:

```dotenv
PLATFORM_ROOT_DOMAIN=formideia.com.br
PLATFORM_PUBLIC_HOST_ENABLED=true
TENANT_PUBLIC_ROUTING=true
STUDIO_PASSWORD_RESET_ORIGIN=https://formideia.com.br
```

- `ALLOWED_HOSTS` e `CSRF_TRUSTED_ORIGINS` derivam automaticamente
  `formideia.com.br` e `*.formideia.com.br` de `PLATFORM_ROOT_DOMAIN`.
- `LEGACY_SITE_HOSTS` deve continuar com os hosts legados; nunca incluir o
  host do cliente nem remover os hosts usados pelo beta tester.
- Subir a aplicação, rodar `python manage.py check` e validar com `curl
  --resolve` antes de qualquer DNS público.
- Testar sem envio real de e-mail: login, painel e workspace na raiz, convite e
  reset apontando para a raiz, vitrine pública em `formideia.com.br`,
  subdomínio de tenant e hosts desconhecidos em 404.

Checklist mínimo de respostas esperadas em `formideia.com.br`:

- `/` → redireciona para `/studio/`; `/studio/` → 200 com título `Formideia`;
- `/entrar/`, `/conta/recuperar/` → 200; `/painel/` → redireciona para
  `/painel/?workspace=sites`; `/painel/?workspace=sites` → 200;
- `/api/cms/sites/` sem sessão → 401; com membro ativo → 200 apenas com os
  sites vinculados;
- `/api/portfolio/`, `/api/contact/`, `/api/cms/overview/`, `/obra-legada`,
  `/sobre` → 404;
- `www.lulibecker.com.br` e o host atual do beta tester continuam iguais.

## 3. Cutover de produção (execução humana)

1. Fazer backup verificável do banco ativo e registrar o SHA implantado.
2. Confirmar que o beta tester, sua conta, site e URL atual continuam
   saudáveis antes da mudança.
3. Confirmar a origem e o certificado TLS (Cloudflare `Full (strict)` e
   `Always Use HTTPS`).
4. Criar registros explícitos para a raiz e `www` (sem curinga para clientes).
5. Aplicar as variáveis do bloco acima no serviço web, incluindo
   `STUDIO_PASSWORD_RESET_ORIGIN=https://formideia.com.br`, e reiniciar.
6. Validar:
   - `https://formideia.com.br/` redireciona para `/studio/` e carrega a vitrine;
   - `/painel/?workspace=sites`, `/entrar/`, `/gestao/`, `/admin/` e
     `/conta/recuperar/` funcionam na raiz conforme o papel do usuário;
   - `/api/portfolio/`, `/api/contact/` e o CMS legado sem escopo de site
     respondem 404 em `formideia.com.br`;
   - `www.lulibecker.com.br` e o endereço do beta tester continuam iguais;
   - login, painel, convite e recuperação de senha do Studio funcionam na raiz;
   - `augustodrums.formideia.com.br` segue o roteiro próprio.
7. Registrar SHA, URL, saída dos comandos, testes e lacunas em `docs/STATUS.md`.

## 4. Rollback

- Remover os registros de `formideia.com.br`/`www.formideia.com.br` no
  Cloudflare ou desligar `PLATFORM_PUBLIC_HOST_ENABLED`; com a flag desligada a
  raiz responde 404 (exceto `/api/health/`) e não herda o portfólio legado.
- Se o painel precisar voltar ao host legado, restaurar
  `STUDIO_PASSWORD_RESET_ORIGIN` para esse host e reiniciar.
- Não alterar `LEGACY_SITE_HOSTS`, contas, sites, convites ou dados do beta
  tester.
- Se o problema for de roteamento de tenant, desativar os domínios de cliente
  antes de mexer em `TENANT_PUBLIC_ROUTING` (com a flag desligada, hosts de
  cliente não reconhecidos podem herdar o site legado).
- Restaurar as variáveis anteriores e reiniciar; confirmar o host legado e o
  beta tester novamente.

## Limites

Preparação restrita ao repositório: helpers de host, roteamento opt-in da raiz,
bloqueio do legado, autorização de prévias, convites/reset, testes e
documentação. Cloudflare, DNS, produção, VPS, banco, certificados, deploy e
envio real de e-mail continuam dependendo de ação humana autorizada.
