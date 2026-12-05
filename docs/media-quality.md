# Política inicial de qualidade de mídia

O R2 armazena bytes sem redimensionar. A aplicação gera variantes versionadas
a partir do original, uma única vez; o original privado permanece idêntico
(SHA-256). Esta etapa é uma função de processamento, não altera uploads existentes.

- JPEG e WebP fotográficos: WebP e JPEG de fallback, qualidade inicial 88/92;
  JPEG sem subamostragem cromática.
- PNG e transparência: WebP lossless e PNG. A redução de dimensões altera
  pixels; lossless significa que não há perda adicional de codificação.
- Aresta máxima 320, 640, 1280, 1920, 2560 px, sem ampliação e sem variantes
  duplicadas. Cada versão nasce do original orientado.
- EXIF de orientação aplicado, ICC convertido para sRGB, perfil sRGB embutido,
  demais metadados removidos das versões públicas. Originais mantidos privados.
- Primeiro escopo: imagens estáticas JPEG/PNG/WebP até 10 MiB e 20 MP;
  arquivos CMYK sem ICC e modos não suportados são rejeitados explicitamente.
  Migração de legado requer inventário dos formatos e tamanhos antes do corte.
- Fallback JPEG/PNG necessário para browsers antigos; seleção responsiva por
  largura/densidade e versão em foco ainda serão ligadas ao frontend.
- Antes de ativar: contabilizar original e cada derivado no sistema de cotas,
  medir tamanho/CPU, validar visualmente obras reais (cor, gradientes, textura,
  linhas finas, transparência), comparar com URLs atuais do Cloudinary.
  Não descartar originais nem prometer equivalência visual antes dessa revisão.
