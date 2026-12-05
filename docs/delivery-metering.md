# Coleta de tráfego de mídia: contrato v1

A base de dados e o painel aceitam totais diários finalizados, por site, conta
e canal (public, cms, preview). Nenhuma coleta de CDN está ativa ainda.
Importar apenas de coletor confiável, não de dados enviados pelo navegador.
Um dia UTC completo por site/canal, sem sobreposição; reenvios idênticos
não somam novamente, divergências exigem revisão. A importação é atômica.

`python manage.py importar_trafego_midia arquivo.json` aceita uma lista de
até 500 registros com site_id, account_id, day (YYYY-MM-DD UTC), channel,
quality (measured ou estimated), bytes_delivered, requests, cache_hits
(inteiro ou null). Não enviar IP, cookies, URL, token ou log bruto.
Se não houver comprovação de bytes entregues, usar estimated.
Só importar após cobertura do dia completo; falta de registro significa
ausência de medição, não zero. O painel mostra os 30 dias UTC completos
mais recentes e a cobertura; em contas com vários sites, dias-site
representam registros, não garantia de cobertura de todos os sites.

O coletor de borda ainda precisa ser implementado: validar chave publicada,
atribuir site/conta, incluir cache hits, separar leitura de R2 e escrita,
e contabilizar ranges e interrupções. Não ativar coleta/billing nem migrar
dados até validar o coletor e a infraestrutura. Nenhum endpoint público
de importação foi criado.
