# Formideia — instruções permanentes

## Começar com pouco contexto
- Leia docs/STATUS.md no início; escolha uma tarefa do docs/BACKLOG.md. Leia apenas a seção pertinente de BACKLOG, CONTEXT e UX; não carregue toda a documentação, conversas, árvore ou logs.
- Use git status, git log -5, git diff --stat, rg -l e buscas direcionadas; abra somente trechos/arquivos necessários. Não releia arquivos sem motivo. Não indexe dependências, build, binários ou dumps. Resuma logs de sucesso e leia falhas relevantes.
- Trabalhe em uma tarefa pequena e testável por vez. Implemente antes de expandir escopo; não repita pesquisa de concorrentes sem necessidade. Para retomar, atualize STATUS com poucas linhas de evidência, não transcrição. Se contexto crescer, use compactação ou nova sessão com STATUS atualizado.
- Raciocínio médio por padrão quando configurável; eleve para arquitetura/segurança. Não limite verificações necessárias à segurança.

## Limites inegociáveis
- Master = staging somente. Não alterar produção, VPS, workers, DNS, site da Luli Becker nem seus dados/templates. Preserve mídia legada, identidade de cada template e fluxo editorial/público.
- Cloudinary atual; R2 suspenso. Não reativar R2, Cloudflare Images/Worker ou migração de mídia. docs/r2-progress.md é histórico: consulte/atualize apenas se a migração for autorizada novamente.
- Valide escopo, permissões, armazenamento e métricas no servidor por conta/site; preserve originais byte a byte em armazenamento privado e entregue somente variantes explicitamente publicadas. Nunca expor originais privados, segredos ou credenciais no cliente/logs.
- Contabilize originais, derivados, cópias públicas e reservas; separe tráfego público, CMS e preview e sinalize estimativas/lacunas. Preserve fallback JPEG/PNG, qualidade, desempenho mobile/Safari.
- Integrações sensíveis desativadas por padrão. Apenas dados sintéticos, mocks/sandbox e credenciais restritas autorizadas. Sem envio real, transação, exclusão Cloudinary, migração destrutiva ou mudanças em planos/preços. Troca de legado exige validação, rollback ensaiado e aprovação manual.

## Fluxo Git e qualidade
- Confira master, PRs, CI, logs pertinentes e deploys; não sobrescreva branches concorrentes, force-push ou descarte mudanças. Use branch própria e PR pequeno para master. Revise diff.
- Rode testes relevantes antes do PR (Django, PostgreSQL, React build, Playwright desktop/mobile e demais suítes afetadas). Testes de isolamento negativos para mídia/tenancy. Não burlar checks, esconder erros, enfraquecer testes ou alegar teste não executado.
- Squash merge autorizado somente após aprovação de todos os checks requeridos do head exato, base atual e revisão; não mesclar ativação sensível/operação destrutiva. Reconfirme CI master e deploy staging separadamente. Se CI estiver rodando, avance frente independente apenas sem conflito.
- Done = interação real e persistência verificadas, erros/estados vazios, segurança, responsividade e evidência de testes. Screenshot não inspecionada não comprova homologação. Não declarar plataforma pronta sem validação humana.
- Registre tarefa, commit, PR, testes, CI/deploy, bloqueio e próxima ação em docs/STATUS.md; mantenha curto. Se bloqueado de fato, indique erro concreto e alternativa segura. Não encerrar apenas com relatório se houver implementação viável.

## Prioridade atual
Revisar UX e completar fluxos existentes antes de expansão. Ordem em docs/BACKLOG.md; ponto de retomada em docs/STATUS.md. docs/CONTEXT.md é mapa técnico; docs/UX.md reúne princípios e referências. Não leia ambos integralmente em toda sessão.
