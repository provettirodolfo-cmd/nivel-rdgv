# NIVEL RDGV | 20261121-180552 | T06 | HANDOFF INTEGRADO P0 + P1 + P2 | REV01

EMITIDO_EM: 2026-11-21T18:05:52-03:00
DATA E HORA REAIS DE CRIAÇÃO: 21/11/2026, 18:05:52, America/Sao_Paulo
PROJETO: NIVEL RDGV
GOVERNANTE: RIZOMA
MACROATIVIDADE: T06, prompt técnico principal ÚNICO, incluindo P0 + P1 + P2.
STATUS: PARTIAL, INCREMENTO DE CÓDIGO CONFIRMADO; SEM MERGE OU DEPLOY T06.
DOCUMENTAÇÃO OFICIAL: Meu Drive / GPT / NIVEL RDGV / docs
URL READBACK CLOUD: https://docs.google.com/document/d/11aXKm5CTKGoWhxe78bC1zx5Oxe9JSOAM/edit
REPOSITÓRIO: https://github.com/provettirodolfo-cmd/nivel-rdgv

## 1. Fontes e diagnóstico inicial
- Plano de Atividades REV02: https://docs.google.com/document/d/1fIjKgulIvg5t4LrvK4O5OmyBTxD-rQZl/edit
- Handoff gerencial PRs REV01: https://docs.google.com/document/d/1Vux56vozGt1xskgfhCdSGGWjxCnuQZS5/edit
- Handoff P0 REV06: https://docs.google.com/document/d/1PDw5pBCNSYV7ioFJXWqtabNXqRTDBfUO/edit
- Handoff P2 REV04: https://docs.google.com/document/d/1oJf3COAtgPvSdp9W8iUqOEzNqYe9CL7x/edit
- Memória paralela oficial: https://drive.google.com/file/d/1FaDDSBle4BDbyjVg9P9fg2Vg1MjkSb6d/view
- PRs #7, #8, #9, #10 abertas em draft e sem merge, conforme consulta GitHub conectada. PR #10 segue a decisão canônica de evolução da ingestão; não foi substituída pela PR #9.
- Worktree IA00 estava modificada antes desta execução e foi preservada sem qualquer edição. Worktrees P0/P2 existentes mantidas.
- Worktree T06 isolada criada com base em fix/p2-d1-write-safe-20261120 (HEAD de origem d52d485325854c8d1ad8903fdb72a5ee8396ecd7).

## 2. Entrega concreta de código P0 + P1 na T06
WORKTREE: C:\Users\prove\source\repos\nivel-rdgv-T06-integracao
BRANCH: feat/t06-integracao-p0-p1-p2-20261121
COMMITS:
- 71a1f825e47fb7338316ea6871595646483a6722: feat(t06): integrar historico real P1 ao dashboard P0
- 67f8466bb6d0d76a3d1b95ce97cfd1477da351b9: fix(t06): explicitar calculo SAI R01 com dominio restrito
HEAD REMOTO: 67f8466bb6d0d76a3d1b95ce97cfd1477da351b9
READBACK GitHub do primeiro commit: mvp/site/p1-history.js, blob a54ae92737543e18bf1c31cf369930a30cb5cca8.
URL FONTE: https://github.com/provettirodolfo-cmd/nivel-rdgv/blob/feat/t06-integracao-p0-p1-p2-20261121/mvp/site/p1-history.js

MUDANÇAS:
- mvp/site/index.html carrega p1-history.js após p0-live.js, preservando P0, mapas, CPRM e SAAE.
- mvp/site/p1-history.js: GET /api/history nas quatro janelas (24, 48, 168, 720 h), SVG real, escala, min/max/média/variação, atualização, estados indisponíveis, lacunas não interpoladas, janela incompleta e acessibilidade.
- mvp/site/p0.css: estado vazio oculto somente quando gráfico é válido.
- mvp/p1-public-history.test.mjs: filtros, dados reais, lacunas, falha de API, janela vazia, prévia offline.
- mvp/site/p0-live.js: torna explícita a regra exploratória SAI/SAAE ≈ CPRM/SGB − 1,44 m apenas na faixa CPRM 3,38–3,65 m. Sem valor local fora da faixa, nem leitura oficial fabricada.
- mvp/p0-sai-rule.test.mjs: limites 3,38/3,65, amostra 3,54→2,10, fora da faixa e ausência de dados.
- A arquitetura de ingestão P2 existente não foi recomeçada nem sobrescrita; a branch de base contém os incrementos P2 anteriores.

TESTES: Node 24, 74 testes totais, 65 PASS, 0 FAIL, 9 SKIP; 6 testes diretamente novos (P0 R01 + P1); node --check PASS; git diff --check PASS. Branch limpa e push confirmado. O teste de navegador visual desta nova T06 NÃO foi homologado e o frontend T06 NÃO foi publicado. Servidor temporário de prévia local foi encerrado.

## 3. Readback de produção, 21/11/2026
- SITE: https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev/
- GET /api/snapshot lido diretamente do Avell: GV 201 cm, observado no SACE em 21/11/2026 16h15 -03:00 e última consulta 17h46:06 -03:00, no instante daquela leitura. Não assumir nível atual constante.
- GET /api/history: 24h=89 pontos, 48h=185, 168h=253 e 720h=253; as janelas maiores têm cobertura incompleta. Sem preenchimento artificial.
- Cloudflare CLI Wrangler 4.166.0, consulta autenticada read-only deployments list: último deployment com 100% de tráfego no Worker versão 4b46fa54-54de-4229-b284-03394b2fefd3, criado em 2026-11-21T00:19:44.701Z (20/11 21h19min44s BRT). Deployment ID separado e SHA exato do bundle não foram retornados, permanecem NOT_VERIFIED. A versão é ANTERIOR aos commits T06.
- Config local do Worker: assets ./site, cron */15 * * * *, COLLECTION_ENABLED=true, notificações/e-mails false; a programação vigente também consta no handoff P2 REV04.
- D1 remoto read-only: SELECT COUNT(*), MAX(checked_at) FROM sace_station_checks -> 8 checks, checked_at máximo 2026-11-21T21:01:03.606Z (18h01:03 BRT). Métrica da consulta: rows_written=0; size_after=46755840 bytes. Isso prova consulta operacional recente, NÃO prova 15-min mestre Drive ativo nem custo diário estabilizado.
- Wrangler secret list retornou [] com sucesso. Não estão configurados os três segredos OAuth exigidos pelo transporte em código: GDRIVE_OAUTH_CLIENT_ID, GDRIVE_OAUTH_CLIENT_SECRET e GDRIVE_OAUTH_REFRESH_TOKEN. Não expor nem pedir os valores em chat.
- Handoff P2 REV04 confirma bootstrap e delta manual Drive com restore, mas transporte cloud OAuth e projeção Drive->D1 não integrados/homologados. Não apagar dados D1 existentes.

## 4. Matriz única de aceite
| Frente | Status | Prova / lacuna |
|---|---|---|
| P0 | PARTIAL | Publicação REV06 documentada; regra SAI/R01 T06 implementada e testada localmente; visual final e novo frontend T06 ainda não homologados |
| P1 | PARTIAL | Quatro endpoints reais e módulo SVG integrado na branch T06, testes PASS; ainda não servido pela URL pública |
| P2 | BLOCKED / PARTIAL | D1 e cron em operação; segredos OAuth ausentes; mestre Drive automático e D1 reduzido ainda não demonstrados |
| Integração | PARTIAL | P0/P1 integrados ao código que inclui P2 anterior; ciclo Drive mestre->D1->API->UI não comprovado em cloud |
| GitHub | PASS | Branch real, commits e push verificados; 10 PRs antigas preservadas |
| Cloudflare | PARTIAL | Version ID e data/100% confirmados; correspondência SHA e Deployment ID NOT_VERIFIED |
| Operação | PARTIAL | D1 consulta recente read-only; dois ciclos completos Drive cloud e quota diária ainda não comprovados |
| Documentação | PASS | Handoff gravado e relido no G:, localizado e recuperado pelo conector Google Drive sob ID 11aXKm5CTKGoWhxe78bC1zx5Oxe9JSOAM; SHA-256 em manifesto adjacente e espelho GitHub |

## 5. Limites e próximos passos dentro da mesma T06
- Não há PASS integral da T06. Não autorizar T07 automaticamente.
- Não executar merge/deploy/cutover sem autorização correspondente, nem publicar frontend como homologado sem teste visual e version ID.
- Preservar PR #10 como canônica, manter as worktrees originais, IA00 e a operação Cloudflare.
- Corrigir sem outra macroatividade: autenticação OAuth renovável autorizada para a pasta institucional no serviço hospedado; persistência automática Drive primeiro, sincronização incremental D1 depois, ensaios de falha/recovery, duas janelas sucessivas e métricas de quota.
- Quando a dependência externa for resolvida, concluir visual P0/P1 e homologação integrada. Novo prompt corretivo não soma prompt principal e não constitui T07.
- Integridade do próprio handoff: SHA-256 será publicado em arquivo adjacente .sha256 e confirmado por leitura de retorno, evitando referência autorrecursiva.

## 6. PRÓXIMO PROMPT CORRETIVO INTEGRAL, VINCULADO À T06

NIVEL RDGV | 20261121-180552 | T06 | CONEXÃO DRIVE CLOUD E ACEITE INTEGRADO P0 P1 P2 | REV01

EMITIDO_EM: 2026-11-21T18:05:52-03:00
DATA E HORA REAIS DE CRIAÇÃO: 21/11/2026, 18:05:52, America/Sao_Paulo
PROJETO: NIVEL RDGV
GOVERNANTE: RIZOMA
MACROATIVIDADE: T06 (a mesma, sem T06-A/T06-B e sem novo prompt principal).
CHAT EXECUTOR EXATO EXISTENTE: Raio X do projeto. Procurar no projeto NIVEL RDGV inclusive Mostrar mais; recuperar o contexto e evidências do executor técnico P2 existente apenas como fonte, SEM ENVIAR PROMPT PRINCIPAL OU DESPACHO INDEPENDENTE PARA P0, P1 OU P2. Não abrir conversa concorrente. Preservar títulos.
QUANDO ENVIAR: após readback do handoff T06 REV01, para continuação técnica da mesma T06; a etapa autenticada cloud depende da conexão OAuth que for legitimamente autorizada, sem pedir segredos em chat.
OBJETIVO: concluir em uma entrega integrada P0 (visual/R01), P1 (gráfico real quatro janelas) e P2 (mestre histórico Drive vivo, D1 espelho mínimo e coleta cron 15min).
DEPENDÊNCIAS: Handoff T06 REV01 no Meu Drive/GPT/NIVEL RDGV/docs; GitHub https://github.com/provettirodolfo-cmd/nivel-rdgv; branch feat/t06-integracao-p0-p1-p2-20261121 HEAD 67f8466bb6d0d76a3d1b95ce97cfd1477da351b9; branch operacional P2 fix/p2-d1-write-safe-20261120; PR #10 canônica; P0 REV06, P2 REV04, Plano de Atividades REV02 e evidências oficiais SGB/SACE.
EXECUÇÃO: (1) Revalidar branch/worktree/commits sem sobrescrever IA00. (2) Preparar e configurar por canal seguro e consentimento do proprietário os secrets OAuth GDRIVE_OAUTH_CLIENT_ID, GDRIVE_OAUTH_CLIENT_SECRET, GDRIVE_OAUTH_REFRESH_TOKEN no Worker existente, com escopo restrito à pasta institucional; se não houver credencial, demonstrar o bloqueio exato e continuar código/testes independentes. (3) Integrar o transporte existente drive-cloud-transport.mjs e os módulos de baseline/delta à coleta cloud, com Drive como mestre DURÁVEL e D1 apenas projeção, tratando idempotência, versões, SHA, replay e falhas. (4) Preservar dados históricos até restore íntegro e sincronização homologada; NÃO apenas copiar backup pontual. (5) Testar o frontend T06 integrado em navegadores desktop/mobile, quatro filtros, SAI exploratório restrito, snapshots, estados de falha e atualização. (6) Medir pelo menos duas execuções cloud sucessivas, estabilidade da quota D1, recuperação de falhas e consistência Drive->D1->API->site. (7) Identificar version/deployment Cloudflare e associar SHA por evidência, sem inferir origem. (8) Publicar apenas se autorização produtiva estiver demonstrada, preservando cron/produção atuais; sem merge cego. (9) Registrar resultado único da T06 com PASS/PARTIAL/BLOCKED/NOT_VERIFIED, gravar handoff na pasta habitual e fazer readback com hash.
LIMITES: Um único prompt principal T06 abrangendo P0+P1+P2; sem PR para mera reorganização, sem credenciais no Git ou chat, sem sistemas paralelos, sem dados inventados, sem extrapolar R01 fora de 3,38-3,65 m, sem romper P2 ativo, sem novas autorizações fictícias.
CRITÉRIO DE CONCLUSÃO: Site público exibe CPRM/SAAE e curvas reais com 24h/48h/7d/30d; mestre Drive automático 15min e espelho D1 mínimo demonstrados; dois ciclos cloud e falhas/recovery PASS; quotas medidas; Git/Cloudflare reconciliados; handoff verificado com URL, hash e readback.
PRÓXIMO ENCADEAMENTO: Só após a T06 integralmente PASS, recuperar T07 autenticada no Plano de Atividades e concluir com próximo prompt técnico principal T07 completo, com projeto, título exato, timestamp real e momento de envio, sem disparar automaticamente e sem presumir escopo.
