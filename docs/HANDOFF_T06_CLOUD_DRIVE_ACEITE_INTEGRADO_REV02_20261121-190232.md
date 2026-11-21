# NIVEL RDGV | 20261121-190232 | T06 (06/07) | HANDOFF CONEXAO DRIVE CLOUD E ACEITE INTEGRADO P0 P1 P2 | REV02

EMITIDO_EM: 2026-11-21T19:02:32-03:00
DATA E HORA REAIS DE CRIACAO: 21/11/2026 19:02:32, America/Sao_Paulo
PROJETO: NIVEL RDGV
GOVERNANTE: RIZOMA
TOTAL DE MACROATIVIDADES: 07 (T01-T07)
MACROATIVIDADE: T06 (06/07), prompt tecnico principal unico
STATUS: PARTIAL. NAO AUTORIZA T07.
CHAT EXECUTOR EXISTENTE: Raio X do projeto
DOCUMENTACAO HABITUAL: Meu Drive / GPT / NIVEL RDGV / docs
REPO: https://github.com/provettirodolfo-cmd/nivel-rdgv
BRANCH: feat/t06-integracao-p0-p1-p2-20261121
CODIGO CONFIRMADO: 5986e204459a09a68b52b3c46904a00322754836
COMMIT: https://github.com/provettirodolfo-cmd/nivel-rdgv/commit/5986e204459a09a68b52b3c46904a00322754836
REFERENCIA ANTERIOR: https://docs.google.com/document/d/11aXKm5CTKGoWhxe78bC1zx5Oxe9JSOAM/edit
PR #10 CANONICA: https://github.com/provettirodolfo-cmd/nivel-rdgv/pull/10

## 1. Readback e integridade do trabalho original

O handoff T06 REV01 foi recuperado via Google Drive e branch local estava limpa no HEAD 32bcdc0575b76a09e9177c42362f8eb773d61bda. PR #10 confirmada aberta/draft/sem merge. IA00, P0, P1 e P2 anteriores preservados; nenhuma worktree paralela nem PR independente criados. Readback remoto apos push confirmou HEAD 5986e204459a09a68b52b3c46904a00322754836.

## 2. Incremento tecnicamente implementado

Novo mvp/sace-cloud-master.mjs, e alteracoes em drive-cloud-transport.mjs, sace-cycle.mjs, sace-ingest.mjs, sace-revision-batch.mjs, com testes em sace-cloud-master.test.mjs. Fluxo sob GDRIVE_MASTER_ENABLED=true: validar contrato e relatorios brutos SGB/SACE por identidade, replay e SHA256; armazenar arquivos DWR imutaveis no Google Drive existente; gravar journal por slot de 15 minutos, com readback do Drive; somente depois espelhar publicacoes publicas no D1. Modo mirrorOnly evita novas escritas nas tabelas de evidencia bruta, revisoes e recibos historicos do D1. Modo legado permanece padrao, nao foi modificado em producao. Retry de slot ERROR cloud recupera journal e arquivos do Drive, sem recolher SACE nem duplicar upload; slot FINISHED continua idempotente. Dados D1 legados preservados, nenhuma delecao ou migracao destrutiva.

Pasta mestre EXISTENTE confirmada por conector e no G: https://drive.google.com/drive/folders/1MX5kGFBB0O7SrThWVT0IgTdhrQAlakbh (Meu Drive/GPT/NIVEL RDGV/originais/BANCO_MESTRE_SACE). Baseline e incremento historicos ja existentes e preservados, mas sua consolidacao completa com o servico cloud ainda precisa de aceite operacional.

Dependencias de configuracao por canal seguro: GDRIVE_OAUTH_CLIENT_ID, GDRIVE_OAUTH_CLIENT_SECRET, GDRIVE_OAUTH_REFRESH_TOKEN, GDRIVE_MASTER_FOLDER_ID e ativacao explicita GDRIVE_MASTER_ENABLED=true apos seguranca/restore. Nenhuma credencial solicitada no chat, publicada ou inserida no repositorio. Ultima listagem documental dos secrets do Worker vazia; estado corrente nao revalidado nesta revisao, pois CLI Wrangler nao estava instalada localmente. OAuth REAL / dois ciclos cron em nuvem: NAO VERIFICADOS.

## 3. Testes e evidencias

Node v24.21.0. Suite total com SACE_EVIDENCE_DIR apontado para G:/Meu Drive/GPT/NIVEL RDGV/evidencias/MVP01_A_REV01_20261119: 355 PASS, 0 FAIL, 0 SKIP. Git diff --check PASS; sintaxe dos modulos PASS. Testes cloud com oito relatorios DWR REAIS como fixtures e servidor Google Drive OAuth/HTTP SIMULADO: integridade de SHA, idempotencia, recuperacao de falha D1 sem nova chamada SACE, ausencia de evidencia historica redundante no D1 em modo espelho. Os testes NAO provam gravacao real de arquivos do novo fluxo cloud na plataforma Google nem validam o segredo real do Worker.

P0: gerado HTML de previa local autocontida com snapshot oficial congelado e oito estacoes; SHA256 188a3876bde9d67cc490c1f031a0d9a41c93942f79b097c3089c82dd74b67225. Medicao GV no snapshot era 2026-11-21T17:15:00-03:00 (NAO alegar valor presente). Teste Edge CDP real: PASS desktop 1536x864, desktop 1440x900 e emulacao mobile 390x844; sem overflow, sem excecao JS, com oito estacoes. Este ensaio NAO prova iPhone fisico nem aceite expresso do usuario. Artefatos locais em mvp/.p0-artifacts, nao versionados; copias na pasta oficial de preview se sincronizacao for confirmada.

P1: consulta publicamente acessivel GET https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev/api/history?hours=24 retornou HTTP 200. Porem GET https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev/p1-history.js retornou HTTP 404, logo historico com JS T06 NAO publicado na URL publica. Arquivo na branch e testes de quatro filtros ja implementados, sem reabrir desenvolvimento anterior.

Producao: GET / retornou HTTP 200. Sem deploy, sem merge, sem alteracao de segredos, cron ou D1 remoto nesta revisao. A versao Cloudflare historicamente registrada e 4b46fa54-54de-4229-b284-03394b2fefd3, nao verificada como vigente neste momento. Nao ha prova de SHA do bundle produtivo, quota D1 real, dois ciclos reais de 15 minutos Drive mestre -> D1 espelho, recuperacao real nem saida Cloudflare. Wrangler 4.166.0 foi citado no REV01, mas a invocacao atual npx --no-install falhou sem pacote local: nao inferir segredos ou deploy.

## 4. Matriz unica de aceite T06 (06/07)

| Dimensao | Status | Evidencia/lacuna |
| --- | --- | --- |
| P0 | PARTIAL | Edge real tres viewports PASS; aceitacao final do HTML desktop/mobile e publicacao nao comprovadas |
| P1 | PARTIAL | API historica HTTP 200, JavaScript p1-history.js publico HTTP 404; filtros locais PASS |
| P2 | PARTIAL / BLOCKED | Caminho Drive-first, journal, replay e espelho reduzido implementados e testados em mock, OAuth cloud real ausente de prova |
| Integracao P0+P1+P2 | PARTIAL | Codigo T06 preservado em unica branch; ciclo E2E de producao nao homologado |
| GitHub | PASS | Commit 5986e204... publicado/readback; PR #10 preservada; nenhum merge |
| Cloudflare | NOT_VERIFIED | Versao/SHA atual, segredos, quotas e deploy T06 sem readback atualizado |
| Operacao | PARTIAL | Produção responde, mas 2 execucoes cloud reais Drive-first nao comprovadas |
| Documentacao | PASS LOCAL; READBACK CLOUD PENDENTE | handoff e manifesto SHA256 adjacente gravados no caminho habitual; conferir Drive conector apos sincronizacao |

## 5. Pendencias materiais dentro da MESMA T06

1. Resolver exclusivamente por conexao segura e consentida credenciais OAuth renovaveis do servico, com escopo da pasta institucional ja existente; nao solicitar valores por chat.
2. Conciliar bootstrap historico e incrementos ja existentes ao journal cloud vivo, assegurar restore integral e checkpoints antes de reduzir D1. Medir writes reais D1 antes/depois, sem apagar dados legados antes de recuperar tudo.
3. Validar duas execucoes reais cron cloud sucessivas de 15 minutos, API, site, erro, replay, ausencia de nova medicao e recuperacao sem uso do PC; nao confundir testes mock com operacao hospedada.
4. Finalizar P0 com comparacao visual ao mockup aprovado, aceite desktop/mobile e publicacao somente quando autorizada; P1 grafico real quatro filtros na URL publica apos deploy seguro e version ID.
5. Reconciliar GitHub/Cloudflare version SHA/deploy reais e publicar handoff final, com hashes e readback.
6. So atribuir T06 PASS INTEGRAL se todos os criterios forem demonstrados. T07 (07/07) NAO INICIADA, sem envio, sem T08.

## 6. PROXIMO PROMPT CORRETIVO INTEGRAL DA MESMA T06 (nao e novo prompt principal)

NIVEL RDGV | 20261121-190232 | T06 (06/07) | CONTINUIDADE DA CONEXAO DRIVE CLOUD E ACEITE INTEGRADO P0 P1 P2 | REV02

EMITIDO_EM: 2026-11-21T19:02:32-03:00
DATA E HORA REAIS DE CRIACAO: 21/11/2026 19:02:32, America/Sao_Paulo
PROJETO DESTINO: NIVEL RDGV.
CHAT EXECUTOR EXATO EXISTENTE: Raio X do projeto. Localizar tambem por Mostrar mais e preservar seu titulo real.
QUANDO ENVIAR: Quando a mesma T06 for retomada para concluir as pendencias reais deste handoff; nao criar executor concorrente nem despachar P0, P1 ou P2 de forma separada.
GOVERNANTE: RIZOMA.
TOTAL DE MACROATIVIDADES: 07 (T01-T07). ATUAL: T06 (06/07).
IDENTIDADE: CONTINUACAO DO UNICO PROMPT PRINCIPAL T06. Nao e T06-A, T06-B, T08, nem novo prompt tecnico principal.
OBJETIVO: Concluir P0, P1 e P2 integrado, Drive historico mestre cloud automatico, D1 espelho enxuto, cron 15 minutos, grafico historico publico com 24h/48h/7d/30d, layout fiel em desktop/mobile e aceite operacional comprovado.
FONTES: GitHub https://github.com/provettirodolfo-cmd/nivel-rdgv; branch feat/t06-integracao-p0-p1-p2-20261121 e HEAD verificado 5986e204459a09a68b52b3c46904a00322754836; PR #10 canônica; pasta mestre https://drive.google.com/drive/folders/1MX5kGFBB0O7SrThWVT0IgTdhrQAlakbh; handoff T06 REV01 https://docs.google.com/document/d/11aXKm5CTKGoWhxe78bC1zx5Oxe9JSOAM/edit; Plano de Atividades REV02; P0 REV06 e P2 REV04; este handoff T06 REV02 e manifesto SHA256; evidencias SACE.
DEPENDENCIAS: Confirmar integridade da worktree T06, code push/readback e status da producao. Manter IA00 e outras worktrees inalteradas. Ativar OAuth por canal seguro, com segredos exclusivamente no Worker e consentimento do titular; sem valores no chat. Se autorizacao OAuth nao existir, registrar bloqueio material e continuar outras entregas independentes.
EXECUCAO: (1) Reaproveitar codigo ja versionado, NUNCA recriar P0/P1/P2. (2) Concluir Drive-first com baseline/delta, versionamento, idempotencia e restore e provar dados no Drive real, D1 somente projecao publica. (3) Ensaiar falhas, retry, cron, 2 ciclos de 15 minutos e quotas reais sem PC. (4) Verificar o frontend em Edge desktop/mobile contra design aprovado e obter aceite exigido antes de publicacao. (5) Publicar P1 real em HTTPS somente nas autorizacoes comprovadas, inspecionar 24h/48h/7d/30d na URL oficial. (6) Reconciliar GitHub commit/PR e bundle/version/deploy Cloudflare sem merge/deploy cegos. (7) Fazer matriz de aceite unica T06, handoff real em Meu Drive/GPT/NIVEL RDGV/docs, hash, readback e evidencias completas.
LIMITES: EXATAMENTE 07 MACROATIVIDADES. Sem novo prompt principal, T06-A/B ou T08; sem regressao, microatividades independentes, segredos em chat/repositorio, dados inventados, regras CPRM-SAAE fora da faixa R01 3,38-3,65m, alteracoes produtivas sem autorizacao, exclusao destrutiva de D1, duplicacao de servico e gate administrativo extra.
CRITERIO: T06 PASS INTEGRAL somente com P0 desktop/mobile aprovado e publicado autorizadamente; P1 grafico publico real quatro filtros; P2 mestre Drive e D1 reduzido funcionando automaticamente; dois ciclos hospedados e recovery reais, quota aferida, GitHub e Cloudflare reconciliados, handoff com URL/SHA/readback comprovados. Ate la manter T06 PARTIAL/BLOCKED e continuar correcao.
PRÓXIMO ENCADEAMENTO: Somente apos T06 integralmente PASS, recuperar T07 (07/07) autenticada, gerar seu PROMPT TECNICO PRINCIPAL COMPLETO no fechamento, com timestamp real, projeto, chat executor exato, quando enviar, dependencias, limites e criterios. Nao iniciar T07 nem presumir escopo, nao criar T08.
