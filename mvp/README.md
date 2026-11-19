# NIVEL RDGV MVP01, Site e Estações (candidato isolado)

O site principal mostra a última medição oficial publicada em Governador Valadares, mesmo se a publicação for antiga; neste caso, identifica a defasagem. A consulta de atualizações ocorre a cada 15 minutos.

A página de estações está em /estacoes.html. Ela apresenta sete estações a montante e GV em um diagrama esquemático inspirado no metrô. Cada parada comporta a cota numérica em cm, data e hora da medição e indicador de publicação antiga. Não confundir cota local com altitude da estação, nem comparar números entre réguas sem referência comum.

API: /api/snapshot (GV), /api/stations (oito estações), /api/subscribe (cadastro), /api/confirm (double opt-in), /api/unsubscribe (cancelamento).

Fonte pública: https://sace.sgb.gov.br/doce/api/geojson/point para identidade/fuso e serviço DWR oficial SACE para cotas. A integração MVP01-B foi implementada em branch de ensaio, com migração D1 e replay das oito evidências reais; não houve ativação de Worker, D1 remoto ou cron. Ver sace-integration.md. Nunca preencher tabelas operacionais com números simulados.

O código está em worktree isolada. A configuração não autoriza promoção: workers_dev false, cron vazio, inscrições e envios desabilitados, D1 ID provisório. Antes de promover, configurar banco e domínio reais, credenciais privadas, serviço de e-mails com quotas, testes completos de coleta, consentimento, exclusão de dados e supervisão, além de aceite técnico. O recurso de e-mail a cada 15 minutos equivale a 96 mensagens por assinante por dia; o limite do protótipo é dois destinatários ativos.

Critério de pronto: teste de ponta a ponta confirma obtenção da última cota publicada e seu horário em cada estação, APIs, site e 15 minutos de atualização; e-mails somente após double opt-in e com botão de cancelamento funcionando.
