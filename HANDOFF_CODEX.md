# Handoff técnico — Portfolio_luli / plataforma multi-tenant
**Data:** 07/12/2026 | **Repositório:** EduardoSS19/Portfolio_luli | **Branch:** master

## 1. Missão
Continuar o sprint de otimização de mídia e preparar uma plataforma comercial de portfólios multi-tenant para pelo menos 50 portfólios cadastrados. Priorizar qualidade visual, segurança, isolamento, custo mensal baixo e responsividade. O objetivo não é esconder processamento lento atrás de uma fila, mas reduzir o tempo efetivo e permitir que o usuário continue trabalhando. Não presumir que 50 contas equivalem a 50 uploads simultâneos.

## 2. Contexto desde 06/12
- Stack Django + React/Vite, PostgreSQL, Redis, Docker Compose, Cloudflare R2 e Worker de entrega de mídia. Migração de Railway para KingHost em andamento; não presumir que produção foi migrada. Cloudinary ainda faz parte do contexto legado; não executar limpeza ou migração neste sprint.
- R2 privado e publicado, uploads tenant e Worker público de staging foram configurados em sessões anteriores. Backup/restore PostgreSQL foi relatado como testado. Revalidar configuração efetiva sem imprimir segredos.
- Contas de teste incluem `r2-smoke-test` e `nome-da-artista`. A conta da Luli e suas obras são intocáveis neste sprint.
- Preocupações anteriores: consumo Cloudinary (~3 créditos para 12 obras, limite 25), painel mostrando 0 bytes para Luli, falta de validação de tráfego/uso por tenant. Não confundir esses relatos com métricas atuais de R2.
- UX de criação de obra considerada confusa, com idas e voltas; desejamos cropper avançado, envio múltiplo, fluxo claro, progresso real, possibilidade de continuar editando e recuperação de falhas. CMS deve atender diferentes profissões, não apenas artistas.

## 3. Estado do código e deploy
| PR | Escopo | Evidência |
|---|---|---|
| [214](https://github.com/EduardoSS19/Portfolio_luli/pull/214) | Compressão lossless rápida opt-in, gravações paralelas R2, benchmark | Arquivos e comando benchmark consultados no GitHub; merge/deploy #10 relatados anteriormente |
| [215](https://github.com/EduardoSS19/Portfolio_luli/pull/215) | Progresso real de uploads | Merge relatado; conferir diff e checks |
| [216](https://github.com/EduardoSS19/Portfolio_luli/pull/216) | Fundação da fila independente | Merge relatado; conferir diff e checks |
| [217](https://github.com/EduardoSS19/Portfolio_luli/pull/217) | API privada de intake POST e status GET | Merge confirmado via GitHub, CI push success confirmado, imagem do mesmo commit em staging confirmada pelo terminal |

PR 217: head `56dbce431cdd0d63e924e14cc8e85dd4b9004167`; squash merge `bf24da8f945ea83be781124bc5fca66baccfacae`. Descrição do PR: membership e CSRF, status restrito ao solicitante e site, sem chaves privadas, limites compartilhados com upload síncrono, cotas e falhas preservadas, testes com storage simulado, flag desligada, sem mudanças no CMS/worker/VPS. Verificar implementação real e flags antes de integrar.

Histórico relatado: deploy staging #11 falhou com SSH Broken pipe (255), nova tentativa passou; #12 aprovado. Não tratar relatórios anteriores como substituto de logs. Conferir [Actions](https://github.com/EduardoSS19/Portfolio_luli/actions) e PRs mais recentes; evitar duplicatas. CI do merge 217 foi confirmado, mas não foi consultado o log específico do deploy correspondente; a imagem saudável na VPS comprova que esse commit está rodando.

## 4. Infraestrutura observada em staging (terminal do usuário, 07/12)
- Ubuntu 24.04 LTS, x86_64, 2 vCPUs Intel Xeon Silver 4110 @ 2.10 GHz, 3.8 GiB RAM utilizável, 1 GiB swap.
- RAM: 777 MiB usados, 3.1 GiB disponíveis; swap 768 KiB. Disco 67G, 15G usados, 49G disponíveis (24%). Load average 0.11 / 0.12 / 0.09.
- Projeto Compose `portfolio-kinghost-staging`, arquivos `/opt/portfolio-staging/compose.kinghost-staging.yml`, `/opt/portfolio-staging/compose.ssh-staging.yml`, `/var/lib/portfolio-staging-deploy/next-bf24da8f945ea83be781124bc5fca66baccfacae.yml`.
- Containers: `portfolio-kinghost-staging-web-1` (imagem `portfolio-staging:bf24da8f945ea83be781124bc5fca66baccfacae`, healthy), `portfolio-kinghost-staging-db-1` (postgres:18, healthy), `portfolio-kinghost-staging-redis-1` (redis:7-alpine).
- **Não há container de worker de imagens em execução** na listagem observada. Não confundir Cloudflare Worker com worker de processamento local.
- Memória em repouso: web 137.3 MiB, db 74.13 MiB, redis 13.88 MiB. Pico observado durante benchmark: web 101.1% CPU Docker (~1 vCPU; teto nominal 200% para 2 vCPUs). Não há série temporal nem pico de RAM medido.
- Scripts de operação anteriormente mencionados: `portfolio-staging-deploy`, `portfolio-staging-ssh`; verificar localização e funcionamento, não presumir acesso remoto do Codex. Usuário pode executar comandos via SSH.

## 5. Benchmark real de compressão
Comando existente: `tenancy/management/commands/benchmark_compressao.py`. Arquivos relevantes do PR 214: `config/settings.py`, `tenancy/image_bundles.py`, `tenancy/image_pipeline.py`, `tenancy/test_image_bundles.py`, `tenancy/test_image_pipeline.py`.

```bash
WEB=portfolio-kinghost-staging-web-1
time docker exec "$WEB" python manage.py benchmark_compressao --account r2-smoke-test --limit 6
```

| Imagem | Padrão ms | Fast ms | Padrão bytes | Fast bytes |
|---|---:|---:|---:|---:|
| 1 | 5347 | 5004 | 2716638 | 2819220 |
| 2 | 4086 | 3639 | 1684848 | 1753361 |
| 3 | 4386 | 4221 | 1994528 | 2094306 |
| 4 | 3862 | 3444 | 1529024 | 1599240 |
| 5 | 4070 | 3663 | 1731514 | 1808224 |
| 6 | 4322 | 3804 | 1665764 | 1745720 |
| TOTAL reportado | 26073 | 23776 | 11322316 | 11820071 |

- Economia 2.297 s (8.81%), aumento 497755 bytes (4.40%). Média 4.35 vs 3.96 s/imagem. Todos `pixels_equal=True`.
- O comando baixa originais privados, valida tamanho/hash, aplica receita de edição, alterna ordem padrão/fast, verifica original, contagem de variantes, dimensões, formato, RGBA decodificado e ICC. Não escreve dados. Tempo total de parede 60.583 s inclui ambos os modos, leitura e verificações; não é tempo de upload. `user/sys` do comando docker exec não mede CPU do processo dentro do container.
- Decisão: não ativar `TENANT_MEDIA_FAST_LOSSLESS` por enquanto; ganho modesto e custo de armazenamento maior. Medir alternativas primeiro.
- Referência anterior de upload completo: ~44 s para seis imagens, relatada nas conversas. Não há nova medição end-to-end comparável.
- Comparação Pillow/libvips anterior parcial (dois exemplos visíveis no histórico): imagem 1 Pillow 5181 ms / vips 4307 ms, 2716638 / 3205544 bytes; imagem 2 Pillow 3952 ms / vips 3945 ms, 1684848 / 1854830 bytes. Relato de PSNR 99 e alpha/ICC iguais nas variantes mostradas. Não há relatório completo disponível aqui; PSNR 99 sozinho não prova igualdade exata. Repetir de forma controlada.

## 6. Cenário de capacidade que queremos suportar
30 visitantes simultâneos + 5 clientes alimentando portfólios, cada um enviando seis imagens (30 imagens). Com 4.3455 s/imagem, aproximadamente 130.4 s de trabalho sequencial de compressão; fast ~118.9 s. Com dois processos, limite ideal ~65.2 s padrão / 59.4 s fast, sem contenção ou overhead. Não são previsões de SLA nem CPU-segundos medidos. Cinco processos CPU-bound poderiam demandar ~5 vCPUs, acima das 2 disponíveis. Visitas servidas pelo CDN tendem a ser menos custosas, mas cache miss, APIs, banco e tráfego precisam ser medidos. Risco principal: saturação CPU, latência, timeouts, memória de pico e monopolização da fila. Não recomendar upgrade antes dos testes.

## 7. Plano de execução prioritário
### A. Benchmark instrumentado e qualidade
1. Auditar scripts existentes e PRs abertos; confirmar master e CI/deploy. Não duplicar benchmark.
2. Confirmar Pillow, libvips/pyvips e limites cgroup; não instalar pacotes diretamente na VPS sem autorização. Criar PR de benchmark isolado se necessário.
3. Usar o mesmo lote sintético, receitas e variantes. Comparar Pillow padrão/fast e libvips, 1 e 2 processos, controlar threads internas, alternar ordem, repetir pelo menos 3 vezes (idealmente 5), reportar mediana e dispersão. Não usar obras da Luli.
4. Instrumentar leitura R2, decodificação, transformação, resize, encode, gravações R2, DB, fila e tempo total. Separar CPU e wall time, medir pico RSS/cgroup, CPU, throttling, swap e erros. Comparar bytes e chamadas R2. Testes de gravação só em namespace sintético isolado, com autorização explícita de staging; sem limpeza de dados neste sprint.
5. Verificar hash do original, pixels RGBA, ICC, EXIF/orientação, transparência, formatos, dimensões e receitas de crop; testar entradas inválidas e limites de tamanho. Não substituir encoder por alternativa com perda sem aprovação explícita.
6. Medir gravações sequenciais/paralelas com concorrência limitada e retries. Metas propostas para lote de seis: 15–20 s end-to-end inicialmente, 5–10 s ambicioso; não prometer sem evidência.

### B. Worker independente e fila justa
- Auditar mecanismo real da fila do PR 216, persistência, claims, leases, retries, recuperação após crash, idempotência e estados terminais. Não assumir Celery/RQ ou Redis como backend sem ler código.
- Preparar Compose opt-in com worker separado do web, healthcheck, shutdown gracioso, métricas e limites de recursos. Proposta inicial para teste: 1 vCPU e concorrência 1; dimensionar memória pelo pico medido. Comparar 1 e 2 processos apenas em staging, preservando capacidade para web/db. Limite de CPU não equivale a reserva garantida para web.
- Justiça entre tenants (round-robin ou equivalente, limite por conta, backpressure, fila global limitada). Evitar que lote de 20 obras monopolize processamento. Preservar cotas e evitar duplicidade de cobrança/contagem em retries.
- Testar falhas R2/DB, timeout, restart, jobs órfãos, corrida entre workers, isolamento e recuperação. Não habilitar flags ou iniciar worker na VPS sem autorização explícita.

### C. Upload direto ao R2
- Django autentica, verifica membership, reserva quota atomicamente, gera chave privada tenant-scoped e autorização de upload curta; browser envia diretamente ao R2; endpoint de finalização verifica objeto, tamanho, checksum quando aplicável e conteúdo antes de enfileirar. Não confiar em MIME/ETag enviados pelo cliente. Validar limites de tamanho efetivos e lidar com uploads abandonados sem executar limpeza neste sprint.
- CORS restrito, URLs assinadas de curta validade, sem credenciais no frontend/logs, sem originais públicos. Idempotência e proteção contra replay, troca de chave/tenant, excesso de tamanho, quota race, finalização duplicada. Manter fallback síncrono e flag desligada.
- Testar em staging isolado antes de ativar. Upload direto reduz trânsito pela VPS, não elimina processamento de imagens.

### D. Integração CMS
- Integrar API do PR 217 após ler contratos reais. Progresso individual real (bytes transferidos vs estados de processamento), múltiplos arquivos, status persistente após navegar/recarregar, retry seguro, erros claros, acessibilidade e mobile. Polling com backoff ou mecanismo adequado; não sobrecarregar Django.
- Usuário continua editando descrições, organizando obras e personalizando site durante processamento. Não publicar variante incompleta; preservar versão anterior até conclusão. Cropper avançado e fluxo de criação de obra claro; não redesenhar CMS inteiro neste sprint.
- Testes frontend, Django, Playwright, isolamento entre contas, fallback e regressões do portfólio legado. Opt-in desligado até validação.

### E. Cache e carga
- Auditar CDN/Worker, cache hit/miss, headers, invalidação e versionamento de variantes públicas. Não cachear CMS, conteúdo privado ou respostas autenticadas indevidamente. Medir tráfego e armazenamento por tenant, incluindo originais, variantes, operações R2 e custos reais.
- Testar baseline sem uploads, depois 1/5/10/30 visitantes e cenário alvo 30 visitantes + 5 editores enviando 6 imagens cada. Usar contas/obras sintéticas, carga gradual, limites e parada por degradação; nunca produção. Diferenciar usuários virtuais, RPS, think time e cache frio/quente. Medir p50/p95/p99, erros, throughput, fila, CPU/RAM, DB, CDN e R2.
- Metas iniciais propostas: p95 backend público <300 ms, operações comuns CMS <500 ms, zero falhas de upload no cenário alvo. Definir endpoint e carga exatos; não confundir backend com tempo de carregamento completo. Se falhar, investigar e repetir antes de recomendar VPS maior.
- Futuro: separar worker em outra VPS se necessário, sem migrar todo o sistema. Nenhuma contratação agora.

## 8. Regras obrigatórias para Codex
- Inspecionar estado real do GitHub, branches, PRs, checks, deploy e código antes de alterar. Não repetir trabalho. Usar PRs pequenos e independentes, testes reais, sem suprimir testes ou enfraquecer validações.
- Squash merge somente do head exato com CI relevante e preview aprovados, sem conflitos, e conferir CI/deploy subsequente. Não mesclar se faltarem evidências. Se falha, diagnosticar causa real e corrigir; não mascarar.
- Não habilitar novas flags na VPS, alterar obras/configurações da Luli, DNS ou produção, expor credenciais/originais, limpar dados, migrar Cloudinary/R2 ou contratar serviços. Operações de escrita/carga em staging exigem autorização explícita e isolamento. Não executar comandos destrutivos.
- Preservar segurança Django, isolamento multi-tenant, qualidade das imagens e compatibilidade com legado. Não assumir que flags estão desligadas no runtime apenas porque defaults estão desligados.
- Reportar em português: mudanças efetivamente feitas, links, SHA, testes, medições, bloqueios, decisões e próximos passos. Separar hipótese, resultado local, CI e resultado real na KingHost. Não alegar execução sem evidência.

## 9. Primeiro passo ao receber este documento
Auditar master e PRs recentes, localizar benchmark libvips existente (se houver), conferir flags e topologia por leitura, preparar benchmark instrumentado reproduzível em PR separado caso necessário. Entregar comandos exatos para o usuário rodar na KingHost se não houver SSH autorizado. Não esperar acesso à VPS para avançar testes locais e código seguro. Não avançar com ativação ou carga real sem autorização. Manter relatório incremental com baseline e comparação.

## 10. Lacunas deste handoff
Documento baseado nas conversas desde ontem, no código do benchmark consultado, metadados/CI do PR 217 e saída real do terminal fornecida pelo usuário. PRs 214–216 e seus previews/deploys não foram reconsultados integralmente nesta elaboração; histórico anterior deve ser verificado. Não há benchmark completo libvips, teste de gravação R2, teste de carga, pico RAM, confirmação de cache hit ou novo upload end-to-end. Nenhuma alteração de código ou infraestrutura foi feita para produzir este documento.

## 2026-12-07 — Medição por etapa do pipeline

- Base auditada: `bf24da8` em `master`. PRs #214–#217 incorporados, com CI e deploy KingHost de staging bem-sucedidos para os SHAs correspondentes. O conector Railway também registrava um deploy web bem-sucedido no SHA `bf24da8`. O fluxo de comparação libvips já entrou no #213 e os uploads já registravam preparação, reserva, escrita e verificação. [CI do master](https://github.com/EduardoSS19/Portfolio_luli/actions/runs/47800068584) · [Deploy KingHost](https://github.com/EduardoSS19/Portfolio_luli/actions/runs/47800300617)
- `benchmark_compressao` ganhou um corpus sintético determinístico, repetições alternadas, comparação de um e dois processos, tempos de parede e CPU por etapa e validação de RGBA, ICC, dimensões, formato e presença de EXIF/XMP. No modo por conta, mede separadamente a leitura do R2 e conserva a verificação do original. O pipeline mantém o encoder padrão. A rodada local executou apenas o corpus sintético.

| Execução local (Windows e Pillow 12.3.0) | Parede mediana do lote, com verificação | CPU mediana da geração | Bytes de variantes |
| --- | ---: | ---: | ---: |
| Padrão, 1 processo | 3.432 ms | 2.844 ms | 4.820.161 |
| Rápido, 1 processo | 3.320 ms | 2.797 ms | 4.839.408 |
| Padrão, 2 processos | 2.845 ms | 3.063 ms | 4.820.161 |
| Rápido, 2 processos | 2.776 ms | 3.094 ms | 4.839.408 |

- Três repetições por configuração, três imagens por repetição. As assinaturas coincidiram. Em um processo, WebP consumiu 2.362 ms dos 2.975 ms de geração padrão (aproximadamente 79%). Dois processos reduziram em 17,1% a mediana de parede do lote padrão e elevaram em 7,7% a CPU da geração. O modo rápido encurtou em 2,9% a soma dos tempos de geração em um processo e aumentou em 0,40% o total de bytes neste corpus. São medições locais sem rede, sem R2 e sem tráfego concorrente.
- Em uma comparação local exploratória com libvips 8.18.8 usando o comparador do #213, os 12 derivados preservaram o RGBA e o ICC. A geração da foto passou de 1.561 para 1.010 ms, enquanto os outros dois exemplos tiveram tempos parecidos e produziram variantes 15%–19% maiores. A remoção experimental do canal alfa de um PNG totalmente opaco preservou o RGBA e reduziu bytes, mas não acelerou a geração. Nenhuma dessas alterações foi aplicada ao encoder padrão.
- Próximo passo da prioridade A: repetir o corpus na KingHost, em contêiner isolado com limites de CPU e memória, e coletar consumo de CPU, pico de memória e swap. A seleção por tipo de imagem exige um corpus maior, os limites de qualidade documentados e as medições de staging autorizadas. Revisão, CI no SHA exato e validação de preview seguem como condições para o merge. O cenário de 30 visitantes com 5 uploads e a capacidade para 50 portfólios seguem sem validação.

## 2026-12-07 — Benchmark sintético na KingHost

O [PR #218](https://github.com/EduardoSS19/Portfolio_luli/pull/218) recebeu CI verde em Django e PostgreSQL no SHA `0614d25`. O benchmark usou esse código e a imagem de staging `bf24da8`, Pillow 12.3.0, três imagens, três repetições por perfil, contêiner descartável com 1.536 MiB e sem rede. A primeira execução foi do usuário. A saída terminou antes das métricas completas de dois processos, então essa rodada foi repetida por SSH sem alterar o serviço.

| Configuração na KingHost | Parede mediana do lote com verificação | CPU mediana da geração | Bytes de variantes | Pico do contêiner |
| --- | ---: | ---: | ---: | ---: |
| Padrão, 1 processo / 1 vCPU | 7.713,5 ms | 6.241,2 ms | 4.802.336 | 166 MiB |
| Rápido, 1 processo / 1 vCPU | 7.449,6 ms | 5.880,3 ms | 4.905.178 | 166 MiB |
| Padrão, 2 processos / 2 vCPUs | 6.374,9 ms | 6.581,9 ms | 4.802.336 | 282 MiB |
| Rápido, 2 processos / 2 vCPUs | 5.385,2 ms | 5.780,1 ms | 4.905.178 | 282 MiB |

- O pico de memória e as métricas de cgroup correspondem ao contêiner inteiro, que executou os dois modos. CPU acumulada: 49,40 s e 52,48 s. O cgroup limitou 8 de 508 e 2 de 408 períodos, somando 3,05 ms e 1,80 ms, respectivamente. O pico de swap foi zero em ambos.
- O lote padrão levou 17,4% menos tempo com dois processos na repetição completa e usou 5,5% mais CPU na geração. A primeira execução com dois processos registrou 5.812,8 ms (24,6% menos tempo que um processo), indicando variação entre rodadas. O teste comparou também duas cotas de CPU e dois horários. O resultado mede tempo do lote, sem ganho demonstrado por imagem.
- O modo rápido com um processo economizou 3,4% no tempo do lote e elevou os bytes em 2,14%. As assinaturas de RGBA, ICC, formato, dimensões e presença de metadados coincidiram nas duas configurações. WebP levou 4.282,9 dos 6.389,2 ms de geração padrão em um processo (67%). A decisão continua sendo manter a compressão rápida desativada.
- A instância tinha apenas os serviços web, PostgreSQL e Redis de staging em execução. Flags efetivas confirmadas: uploads tenant, variantes compactas e PUT verificado ativos; compressão rápida, PUT paralelo e fila de ingestão desativados. Smoke HTTP na imagem em execução: saúde `ok`, página inicial e painel responderam 200. O smoke do painel verificou só a resposta HTTP. Nenhum original privado, R2, upload editorial ou tráfego concorrente integrou o benchmark.
- Próximo experimento da prioridade A: comparar o candidato para fotos com um corpus sintético maior na mesma imagem, medindo tempo, bytes, qualidade e pico de memória. Medir upload completo e concorrência exige namespace isolado e autorização específica. O risco de disputar os dois vCPUs com web e banco ainda precisa ser medido; o ponto de partida proposto para o worker permanece um processo com 1 vCPU. O PR segue aguardando revisão e aprovação do preview antes de squash merge.


## Carga de importação de imagens na KingHost

Rodadas em réplicas da imagem bf24da8 com PostgreSQL e Redis dedicados, 50 portfólios sintéticos, 30 visitantes e cinco editores enviando seis imagens cada. O armazenamento usou namespaces exclusivos no bucket privado de staging. O visitante consultou a API do portfólio e a sonda do CMS consultou o overview autenticado. A medição cobre respostas de backend e inclui o gerador de carga na VPS.

| Modo | p95 público | p95 CMS | Prontas | Última pronta |
| --- | ---: | ---: | ---: | ---: |
| Síncrono | 11.071 ms | 11.061 ms | 9 de 30 | teste interrompido por degradação |
| Worker 0,75 vCPU | 391 ms | 367 ms | 30 de 30 | 196,4 s |
| Worker 0,5 vCPU | 392 ms | 428 ms | 30 de 30 | 243,6 s |

Os dois limites do worker concluíram a carga sem erros. A rodada de meio vCPU demorou 47,2 s a mais e não melhorou a latência pública observada. A cota de 0,75 vCPU é a melhor candidata medida. A meta pública de 300 ms continua pendente. O master avançou para 79e5d57 após a imagem usada. O efeito na navegação e edição em navegador precisa ser validado na interface atual.

## 8 de dezembro — Uploads novos e versões privadas do R2

O [PR #225](https://github.com/EduardoSS19/Portfolio_luli/pull/225) configura o worker com limite de 0,75 vCPU e 1 GiB. O [PR #226](https://github.com/EduardoSS19/Portfolio_luli/pull/226) integra a fila ao dashboard, com miniatura local durante o envio, consulta de status após navegação ou recarga na mesma aba, aviso discreto e miniaturas responsivas. O editor pode vincular a imagem à obra depois da conclusão. O teste local passou em 343 casos Django, no build React e nos quatro cenários focados em Chromium desktop e WebKit iPhone.

A releitura dos objetos da réplica sintética no bucket privado de staging verificou 30 originais byte a byte, além do tamanho, SHA-256 e ICC sRGB de 90 WebP, 20 PNG e 10 JPEG. A amostra tinha seis arquivos distintos enviados pelos cinco clientes. Para as 16 variantes de ilustrações distintas, a comparação com a referência redimensionada preservou o canal alfa e os pixels compostos sobre preto e branco. Seis variantes diferiram no RGBA bruto, sem diferença visual nas duas composições.

Nas duas fotos de alta frequência sintéticas, o JPEG de 1280 px atingiu 31,32 dB de PSNR contra a referência redimensionada. O WebP na mesma largura atingiu 21,10–21,12 dB, o de 320 px ficou em 20,03–20,04 dB e o de 2560 px em 29,63–29,78 dB. O JPEG de 1280 px usou cerca de 1,03 MB contra 0,70 MB do WebP. As conclusões abrangem as versões privadas lidas do R2. Revisão visual com fotografias representativas, preview integrado dos PRs e validação pública após publicação continuam pendentes.
