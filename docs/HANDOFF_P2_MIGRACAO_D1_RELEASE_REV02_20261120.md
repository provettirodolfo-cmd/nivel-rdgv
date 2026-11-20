# NIVEL RDGV | P2 | MIGRAÇÃO D1 EM CLONE E RELEASE SEGURO | REV02
Data da conclusão: 20/11/2026, após 00:01 BRT.
Projeto: NIVEL RDGV. Status: RELEASE OPERACIONAL EFETUADO E VALIDADO (cron atual de 15 minutos preservado).

## 1. Identidade do trabalho
- Repositório: https://github.com/provettirodolfo-cmd/nivel-rdgv
- PR #9: https://github.com/provettirodolfo-cmd/nivel-rdgv/pull/9 (draft/open; não foi mergeado em main).
- Base de implementação: fecf7b76f0a3dd354b3a91b3ac1a02b83c9c0262.
- Commit posterior do verificador de migração: cd630e51e3e55d7a36b32e669a28f0b83eb95b21 (push e ls-remote comprovados).
- Worktree: C:\Users\prove\source\repos\nivel-rdgv-P2-sace-revisoes (ENG-DIG-AVELL).
- A worktree paralela nivel-rdgv-P2-sace-revisions não foi alterada. A worktree de P0 foi lida, não modificada.
- Versão Worker anterior: 7871d25d-7dd7-4ee8-822e-3138c9adf275.
- Versão Worker após release: 93cbcbda-927d-4823-b119-d610b873169b.
- URL operacional: https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev/
- Banco D1 existente: nivel-rdgv-dashboard (ID c619c885-dbb9-4419-85d6-13bfa8519b3b).

## 2. Testes e backup anteriores ao release
- Estado do PR #9 confirmado aberto/draft, branch remota e worktree verificadas, Node v24.21.0.
- Regressão Node com SACE_EVIDENCE_DIR apontado para as oito evidências oficiais na pasta habitual: 59/59 PASS, 0 FAIL, 0 SKIP. A primeira execução sem variável apontou 50 PASS e 9 SKIP; corrigido explicitamente, sem encobrir a diferença.
- Backup integral D1 remoto realizado com Wrangler D1 export para:
  G:\Meu Drive\GPT\NIVEL RDGV\evidencias\D1_PR9_BACKUP_20261119_2350.sql
  Bytes: 2.449.461
  SHA-256: 03A532002C57D5248C3FDA7DD5BF2CC3F7E48A8821317D4DBCABF8DBBC7B8AAE
- Migração testada antes no clone SQLite isolado usando mvp/d1-clone-verify.mjs:
  G:\Meu Drive\GPT\NIVEL RDGV\evidencias\D1_PR9_CLONE_VERIFY_20261119_2350.json
  Clone local: C:\Users\prove\AppData\Local\Temp\D1_PR9_CLONE_20261119_2350.sqlite
  Resultado: PASS; 10 tabelas anteriores preservadas, 0 conteúdos alterados, 79 publicações preservadas, 79 evidências preservadas, 79 versões iniciais, 0 backfills faltantes, integridade SQLite PASS, segunda aplicação 0003 idempotente.
- Migration: mvp/migrations/0003_sace_evolution.sql, SHA-256 018222A158A0A12CC2E856DF5BD84F59FCB1DB3B6BF354EE1053C92CB740AF07.
- Empacotamento Worker com configuração operacional de P0: Wrangler dry-run PASS, binding D1 correto, 9 assets, COLLECTION_ENABLED=true, SUBSCRIPTIONS_ENABLED=false, DELIVERY_ENABLED=false.
- Git: fb6d6e4529c2001dd0a1bc4f877fad47b01e9791 (HEAD P0 publicado) é ancestral de PR #9; preservação da interface P0 verificada.

## 3. Implantação e readback remoto
- Antes do release: D1 com 79 sace_station_published, 79 sace_evidence, 39 ciclos e sem tabela sace_measurement_versions.
- Migration 0003 aplicada ao D1 remoto existente ANTES do deploy do Worker, sem recriar DB. Readback imediato: 79 versões, 79 publicações, 79 evidências, 0 backfills ausentes.
- Deploy do mesmo Worker existente a partir da worktree P2 e config local idêntica à de P0: version ID 93cbcbda-927d-4823-b119-d610b873169b, saída CLI EXIT=0, 6 assets alterados/3 reaproveitados.
- API autenticada Cloudflare confirmou trigger REAL: */15 * * * *, antes e após o release. Não foi alterado para cinco minutos. Slot lógico de cinco minutos na branch não deve ser confundido com cron remoto.
- Primeiro ciclo automático pós-release: slot 2026-11-20T03:00:00.000Z, started_at 03:00:44.489Z, finished_at 03:01:05.686Z, status FINISHED, versus ciclo anterior PARTIAL. As oito linhas de sace_station_checks: status=published, error_code=null, checked_at entre 03:00:47Z e 03:01:03Z.
- Após o primeiro ciclo: sace_measurement_versions 767 (+688 linhas desde baseline), sace_evidence 87 (+8 corpos DWR), sace_cycle_runs 40. Banco D1 de aproximadamente 2,46 MB para cerca de 3,07 MB. Esses números medem o primeiro processamento da janela, NÃO estimam de maneira confiável custo mensal ou quota do plano.
- API pública: / HTTP 200, marcadores CPRM e SAAE preservados; /api/snapshot status published, GV 240 cm em readback posterior; /api/stations 8/8 com leitura; /api/history?hours=24|48|168|720 retornou 93/96/96/96 pontos reais no momento verificado. Sem interpolação deliberada.
- Readback consolidado:
  G:\Meu Drive\GPT\NIVEL RDGV\evidencias\P2_RELEASE_FINAL_READBACK_20261120_0002.json
  SHA-256: C096308108BC6F288AB742D8DEAEA029B255196AD50DB183C5BCC3EE85319B4A
- Readback intermediário:
  G:\Meu Drive\GPT\NIVEL RDGV\evidencias\P2_RELEASE_API_READBACK_20261119_2359.json
  SHA-256: 087D4CD953E20F5E700AC10884A1A97E9B4AF99A15E08FE539981E161ABC4C38
- O ciclo pós-release não registrou CONFLICTING_REPUBLICATION em nenhuma das oito consultas. Janelas móveis, revisões retroativas e replay antigo seguem cobertos pela suíte de regressão. Uma janela de produção não prova ausência de erro para todo comportamento futuro; manter observabilidade.

## 4. Preservação e pendências
- Nenhum e-mail/boletim ativado. COLLECTION_ENABLED=true; SUBSCRIPTIONS_ENABLED=false; DELIVERY_ENABLED=false.
- Sem migração destrutiva, sem alteração de tabelas preexistentes no clone, sem recriação de D1, sem mudança do trigger real.
- PR #8, worktree R01 e regra exploratória SAI não foram alterados por esta atividade. Diferença R01: 1,44 m a subtrair apenas da CPRM entre 3,38 e 3,65 m; fora da faixa, Sem estimativa. Não anunciar medida SAI oficial.
- A interface histórica de P1 continua frente independente. O release P2 preservou o painel P0 e APIs históricas.
- Arquivo mestre de observações no Google Drive: AINDA NÃO EXISTE exportador/reconciliador automático Drive-D1. D1 é o banco operacional e foi salvo um backup verificável em pasta de evidências Drive. Não chamar esse backup de sincronização automática ou de mestre incremental.
- Próxima frente P2 de exportação somente com contrato observation-version.v1/raw-evidence.v1, manifesto por registro, checkpoints, deduplicação, hashes e testes de restart/reprocessamento; não executar junto ao P1 nem alterar cron sem decisão.

## 5. Próximo trabalho técnico principal, destino e momento de envio
PROJETO DE DESTINO: NIVEL RDGV
TÍTULO EXATO DO CHAT EXECUTOR EXISTENTE: NIVEL RDGV | 20261119-1840 | P1 | REGRA SAI E HISTORICO REAL |
QUANDO ENVIAR: somente na continuação do executor P1 já existente, após localizar pelo Mostrar mais e verificar que não está em execução equivalente; não criar outro executor e não sobrescrever suas decisões. Prioridade P1/R01 já estabelecida no handoff público P0 REV06.

### PROMPT INTEGRAL PARA COPIAR E COLAR

NIVEL RDGV | 20261119-1840 | P1 | REGRA SAI E HISTORICO REAL |

PROJETO: NIVEL RDGV

OBJETIVO: concluir na interface pública a identificação explícita do referencial SAI calculado e a apresentação do histórico real, preservando o release P2 SACE/D1 homologado em 20/11/2026.

DEPENDÊNCIAS E FONTES: Repositório https://github.com/provettirodolfo-cmd/nivel-rdgv ; PR #7 (P0), PR #8 (R01), PR #9 (P2); handoff P0 REV06 em Meu Drive/GPT/NIVEL RDGV/docs/HANDOFF_P0_RELEASE_PUBLICO_REV06_20261119.md; R01 docs/NIVEL_RDGV_R01_REFERENCIAIS_REV01_20261119.md; handoff P2 REV02 no mesmo docs; código mvp/site/p0-live.js (refFor), mvp/site/app.js, mvp/sace-public.mjs e mvp/history-dom.test.mjs. Site https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev/ Worker agora version ID 93cbcbda-927d-4823-b119-d610b873169b; D1 migrado 0003 e cron real */15 * * * *; fonte oficial https://sace.sgb.gov.br/doce/.

EXECUÇÃO:
1. Localizar executor P1 e worktree corretos via Mostrar mais, ler os últimos commits/handoffs; não duplicar processos nem substituir trabalho concluído. Preservar HEAD ativo P2, alterações reais do SACE e cron.
2. Comparar interface P0 publicada com R01 PR #8 e implementar apenas delta necessário para rotular “SAI/SAAE-Defesa Civil estimado ≈ CPRM/SGB − 1,44 m”, exclusivamente quando CPRM está entre 3,38 e 3,65 m. Indicar fonte CPRM direta, natureza exploratória não oficial do cálculo, operação e domínio. Em 3,54 m → 2,10 m; em 2,40 m e fora do intervalo → “Sem estimativa”. Não atribuir à régua SAI dado que não mediu.
3. Conectar/validar gráfico histórico real em 24h, 48h, 7d e 30d a /api/history?hours=24|48|168|720; respeitar lacunas, horário, sensor, revisão mais recente, proveniência e disponibilidade. Não interpolar medições ausentes.
4. Testar com dados reais e casos de fronteira, desktop e mobile, compatibilidade de /api/snapshot, /api/stations, /api/history e coleta. Preservar side-by-side CPRM/SAAE aprovado.
5. Executar atualização visual somente com base no código compatível com Worker P2 e D1 0003; não reverter ingestão, não alterar cron de 15 min sem decisão específica, não ativar e-mails, não recriar recursos. Verificar readback real após qualquer deploy.
6. Publicar handoff efetivo na pasta habitual Meu Drive/GPT/NIVEL RDGV/docs com commit, evidência, URL, readback e estado final. Caso o executor P1 já esteja concluído, não repetir trabalho; direcionar a próxima frente de produto conforme o plano vigente.

LIMITES: não extrapolar a diferença de 1,44 m além de 3,38–3,65 m de CPRM, não fazer medida calculada parecer oficial, não sobrescrever histórico ou worktree P2, não reabrir decisões encerradas sobre disposição de réguas.

CRITÉRIO DE CONCLUSÃO: regra SAI visível e corretamente rotulada em desktop/mobile, gráfico histórico real nas quatro janelas, testes completos, site e agendamento P2 preservados, handoff publicado e relido com provas.
