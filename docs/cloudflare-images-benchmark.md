# Experimento Cloudflare Images: fidelidade e latência

**Não implantar** o Worker de benchmark. Não há bindings de R2, rotas, dados reais nem mudança no CMS. A comparação usa apenas o corpus sintético do benchmark existente, sem recorte, em resolução equivalente. Teste real precisa de acesso autorizado à conta Cloudflare e Wrangler autenticado. A configuração usa `remote = true` para o binding; o simulador offline não vale como evidência de qualidade.

## Windows / PowerShell (dois terminais, checkout da branch)

No primeiro, na raiz do repo:

```powershell
npx wrangler login
$env:FORMIDEIA_BENCHMARK_TOKEN = Read-Host "Token local aleatorio (24+ caracteres)"
npx wrangler dev --config infra/media-edge/benchmark/wrangler.toml --ip 127.0.0.1 --port 8787 --var "BENCHMARK_TOKEN:$env:FORMIDEIA_BENCHMARK_TOKEN"
```

Para o segundo terminal use o mesmo token temporário **localmente**, sem colar no chat. Nunca usar credencial Cloudflare como token de benchmark. No ambiente virtual Python do projeto, dependências normais instaladas:

```powershell
$env:FORMIDEIA_BENCHMARK_TOKEN = Read-Host "Mesmo token local do primeiro terminal"
$env:DEBUG = "true"
$env:DJANGO_SECRET_KEY = "synthetic-benchmark-only"
python manage.py benchmark_midia_cloudflare --output benchmark-cloudflare
```

Abra `benchmark-cloudflare/compare.html` e `report.json`. O diretório de saída deve ser novo. Não commitar resultados. Para baseline local sem conta Cloudflare use `--baseline-only`. Encerrar Wrangler com Ctrl+C. O teste envia somente bytes sintéticos à Cloudflare, com um conjunto fixo de dimensões e formatos; pode consumir franquia de transformações.

## Decisão

Comparar tempo até cada versão e lote, tamanho, dimensões, alpha exato, PSNR em fundos preto e branco e pixels em resolução nativa. Também confrontar ambos os processadores com a mesma referência Lanczos e incluir uma imagem com ICC sRGB explícito. A saída PNG nativa e WebP 100 devem ser verificadas independentemente. Não presumir que WebP quality=100 no binding garante igualdade de pixels. O teste não substitui avaliação visual de fotografias reais, perfis Adobe RGB/P3, metadados e recortes. Não há validação R2, upload direto, revogação, cache ou arquivos grandes nesta etapa. Binding limitado a 20 MB. O pipeline atual permanece como fallback, sem ativação automática.

Referências: https://developers.cloudflare.com/images/optimization/binding/ e https://developers.cloudflare.com/images/get-started/limits/.
