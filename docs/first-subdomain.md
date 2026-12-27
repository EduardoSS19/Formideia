# Primeiro subdomínio de cliente — roteiro seguro

Status: preparação de código concluída. DNS, servidor, banco e produção **não** foram alterados.
Objetivo: publicar o site do cliente em `augustodrums.formideia.com.br`, isolado do site da Luli.

## Estado verificado em 15/12/2026

- `formideia.com.br` usa os nameservers `margaret.ns.cloudflare.com` e `rory.ns.cloudflare.com`.
- A zona ainda não tem A/AAAA/CNAME público para a raiz nem para `www`; `augustodrums.formideia.com.br` responde NXDOMAIN.
- `www.lulibecker.com.br` continua publicado via Cloudflare, sem alteração.
- O slug `augustodrums` é válido, não é reservado e foi aprovado pelo comando de ativação em banco temporário local.

## Antes de executar

Confirmar com o responsável:

- nome do cliente e e-mail de um usuário ativo já cadastrado (ou convite aceito);
- confirmação de que o slug será `augustodrums` — sem `www`, sem hífen nas pontas e fora dos rótulos reservados;
- ambiente (staging ou produção) e **hostname/IP de origem** do tráfego;
- que textos, obras, fotos, formulário e destinatário pertencem ao cliente e foram autorizados.

Sem o hostname/IP de origem confirmado, parar antes do DNS. O agente não cria nem altera registros DNS, VPS, certificados, banco ou deploy.

## 1. DNS no Cloudflare (execução humana)

Criar **um registro para o slug**, nunca um curinga:

- nome `augustodrums`, tipo `CNAME` para o hostname da origem ou `A`/`AAAA` para o IP, conforme a topologia do ambiente;
- proxy Cloudflare (nuvem laranja) coerente com o certificado da origem;
- SSL/TLS em `Full (strict)` e `Always Use HTTPS`;
- não criar `*.formideia.com.br` e não alterar `www.lulibecker.com.br`.

O wildcard de aplicação serve para rotear hosts já existentes; não substitui um registro DNS explícito por cliente.

## 2. Variáveis do ambiente (execução humana)

No ambiente escolhido, antes de ativar o domínio:

```dotenv
PLATFORM_ROOT_DOMAIN=formideia.com.br
TENANT_PUBLIC_ROUTING=true
# Manter false até a página pública da plataforma ser aprovada:
PLATFORM_PUBLIC_HOST_ENABLED=false
```

- `ALLOWED_HOSTS` passa a incluir automaticamente `formideia.com.br` e `.formideia.com.br` quando o domínio raiz está configurado.
- `CSRF_TRUSTED_ORIGINS` inclui automaticamente `https://formideia.com.br` e `https://*.formideia.com.br`, necessário para formulários públicos no subdomínio.
- `LEGACY_SITE_HOSTS` deve continuar restrito aos endereços da Luli; nunca incluir o host do cliente.
- Reiniciar/reimplantar o serviço e confirmar `python manage.py check` antes de seguir.

**Importante:** com `TENANT_PUBLIC_ROUTING=false`, qualquer host não reconhecido pode herdar o site legado. Depois que houver DNS de cliente, não desligar essa flag como rollback; desativar o domínio primeiro ou remover o DNS.

Se `PLATFORM_PUBLIC_HOST_ENABLED=true`, `formideia.com.br` e `www.formideia.com.br` servem vitrine e Studio; nesse caso use `STUDIO_PASSWORD_RESET_ORIGIN=https://formideia.com.br`, pois `/entrar/`, `/painel/` e `/conta/...` respondem na raiz. Enquanto a flag estiver `false`, mantenha `STUDIO_PASSWORD_RESET_ORIGIN` no host atual do Studio (onde `/entrar/` e `/painel/` respondem): a raiz fica em 404 e o código recusa convites/reset apontando para ela. Migração da plataforma e preservação do beta tester em produção: [platform-domain-migration.md](platform-domain-migration.md).

## 3. Cadastro do cliente (execução humana)

Pelo painel `/gestao/`:

- `#convites` → “Criar e convidar” para criar a conta e enviar o convite; ou
- `#clientes` → “Criar site” depois que o usuário existir, vinculando o proprietário.

Alternativa por comando:

```bash
python manage.py provision_site --name "Augusto Drums" --slug augustodrums --owner-email cliente@example.com
```

O cadastro nasce privado e `pending`: não publica conteúdo nem concede permissão global.

## 4. Ativação explícita do subdomínio

Somente após conferir o DNS e o cadastro:

```bash
python manage.py activate_site_domain --subdomain augustodrums
```

O comando:

- recusa rótulo reservado, aninhado, inválido, host legado, conta inativa e domínio não cadastrado;
- não valida DNS sozinho — a conferência é o passo 1;
- altera somente o registro daquele domínio para `active` e verificado;
- é idempotente e não apaga conteúdo, conta ou mídia.

## 5. Verificação antes de divulgar

- `https://augustodrums.formideia.com.br/` responde 200 com conteúdo do cliente e certificado válido.
- `/api/portfolio/` responde 200 e não contém títulos, obras ou textos da Luli.
- `/painel/`, `/admin/`, `/gestao/`, `/conta/` e `/api/cms/` respondem 404 no host do cliente.
- Um host não cadastrado não serve conteúdo legado (404 quando a aplicação recebe a requisição).
- Contato e formulário público carregam; nenhum e-mail real é disparado sem destinatário verificado.
- Prévia no CMS, imagens, mobile e desktop conferidos por uma pessoa; screenshots inspecionadas.
- Registrar em `docs/STATUS.md`: SHA, URL, saída dos comandos, testes e eventuais lacunas.

## 6. Rollback

```bash
python manage.py activate_site_domain --subdomain augustodrums --disable
```

O endereço deixa de responder; conta e conteúdo permanecem. Depois, remover o registro DNS. Não apagar o site, a mídia ou o usuário como primeira ação.

## Limites desta entrega

Preparado no repositório: hosts/CSRF derivados do domínio, comando de ativação/desativação, testes de isolamento e este roteiro. Continuam fora do escopo do agente: Cloudflare, DNS, VPS, certificados, banco real, deploy e envio de e-mail.
