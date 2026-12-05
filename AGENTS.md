# Diretrizes do repositório

- Preserve o portfólio da Luli Becker e a resolução legada de mídia durante a migração. Teste o fluxo editorial e o público nas superfícies afetadas.
- Escopo, permissões, armazenamento e métricas devem ser validados no servidor por conta e site. Preserve os originais byte a byte em bucket privado e entregue pela borda apenas variantes explicitamente publicadas.
- Contabilize originais, derivados, cópias públicas e reservas. Separe tráfego público, CMS e preview. Identifique estimativas, falhas de coleta e ausência de cobertura.
- Mantenha integrações sensíveis desativadas por padrão. Valide com dados sintéticos e credenciais restritas em staging. Nunca registre segredos nem apague arquivos do Cloudinary ou execute migrações destrutivas sem autorização.
- Preserve fallback JPEG/PNG e verifique desempenho e qualidade em mobile e Safari. A troca do legado depende de validação da migração, rollback ensaiado e aprovação manual.
- Antes de abrir PR, execute os testes pertinentes de Django, PostgreSQL, Worker, build React e Playwright. Acompanhe o CI e use squash merge após aprovação e revisão, quando a mudança não envolver ativação sensível nem operação destrutiva.
- Consulte [o progresso da migração](docs/r2-progress.md) e atualize o documento quando houver mudança de estado verificável.
