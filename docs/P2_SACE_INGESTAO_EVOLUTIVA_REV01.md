# NIVEL RDGV | P2 | SACE: ingestão evolutiva e revisões oficiais | REV01

Data: 19/11/2026 (BRT). Escopo: somente branch isolada, sem deploy nem alterações remotas de D1.
Fonte: repositório `provettirodolfo-cmd/nivel-rdgv`, base `feat/mvp01-b-sace-d1-api-metro` (PR #7).
Estação/sensor/tempo e evidência SACE são identidades distintas.

## Falha corrigida

A regra antiga comparava o SHA-256 do **relatório completo** para decidir `CONFLICTING_REPUBLICATION`. O DWR SACE é uma janela móvel de várias observações: nova linha, mudança de layout ou republicação altera o hash mesmo que a medição seja idêntica. O hash continua obrigatório para atestar cada documento, mas não serve como identidade da medição.

A implementação agora identifica cada leitura por `source=SGB/SACE`, `station_id`, `source_sensor`, `observed_at` (GMT-3 atestado). Conteúdo bruto e seu SHA são registros de evidência independentes.

## Migração D1 e dados históricos

`mvp/migrations/0003_sace_evolution.sql` é aditiva, preserva `0002_sace_official.sql` e:
- Cria `sace_measurement_revisions`: versões imutáveis de cota, com revisão sequencial por identidade de medição, carimbo de consulta, SHA e referência de evidência.
- Cria `sace_evidence_receipts`: liga cada relatório bruto às várias leituras da janela, sem duplicar evidência idêntica.
- Realiza backfill da versão 1 a partir de todas as medições já aceitas em `sace_station_published`.
- Mantém `sace_evidence` como armazenamento original de corpo bruto; preserva `sace_station_checks` e `sace_cycle_runs`.
- Mantém `sace_station_published` como projeção operacional compatível com a API e com o histórico, com atualização condicionada à consulta não ser anterior à já registrada.

A aplicação em D1 remoto **não** foi feita. O novo Worker exige que a migração 0003 tenha sido aplicada **antes** do deploy, caso contrário a ingestão retornará erro D1. O arquivo 0002 e os dados existentes não foram alterados.

## Política de ingestão

1. Validação original da identidade da estação, contrato, origem HTTP 200, relógio, corpo e SHA-256 é mantida.
2. Replay integral do DWR certificado, com extração de todas as leituras válidas da janela de 24 horas. Mudança de ordem de Data/Hora/Cota é aceita quando os nomes de coluna são inequívocos.
3. Uma mesma fonte/estação/sensor/horário/valor é deduplicada. Nova cota para a **mesma identidade** cria revisão imutável mesmo que não seja a última leitura da janela.
4. Uma revisão não apaga versão anterior. Dois sensores para o mesmo horário preservam identidades separadas; conflito simultâneo de cotas não causa seleção arbitrária para a projeção pública.
5. A última leitura válida por horário continua sendo exibida; falha ou ausência em consultas posteriores não inventa valor nem apaga publicação anterior.
6. Uma nova resposta completa pode gerar novo SHA e recibos sem alterar qualquer versão de medição. Ingestão da estação é transacional em lote com parâmetros JSON1 no SQLite/D1.

## Banco mestre no Google Drive e espelho Cloudflare

**Papel previsto**: o Google Drive na pasta habitual `Meu Drive/GPT/NIVEL RDGV` é o mestre consolidado de longo prazo e auditoria; Cloudflare D1 é o espelho operacional de baixa latência para coleta, APIs e site.

Contrato recomendado para a futura sincronização:
- `measurement_key` estável: fonte, estação, sensor, instante GMT-3/UTC normalizado.
- `revision_event` append-only: versão, valor, hash da prova, carimbos de origem/consulta/ingestão, predecessor, situação de validação.
- `evidence_event`: SHA-256, bytes brutos, HTTP status, identidade de estação, referência de relatório DWR, timestamp de coleta.
- `projection_state`: último dado válido por estação e série histórica corrigida, apontando a versão escolhida.
- `sync_receipt`: sequência monotônica, ID do lote, SHA do manifesto, URI de Drive, confirmação de gravação/readback, status de reprocessamento.

Fluxo futuro: D1 recebe lote atestado; exportador idempotente emite pacotes JSONL/manifestos ordenados ao Drive, valida readback e marca ACK no espelho. Um ACK ausente não autoriza descartar eventos; recuperação reenvia pelo mesmo ID e SHA. O armazenamento bruto deve ser preservado, sem sobrescrita. A sincronização Drive/D1 e os ACKs **ainda não estão implementados** nesta revisão: apenas o contrato e a preparação do esquema D1 foram estabelecidos.

## Testes e limites de liberação

Execução local na worktree isolada sob Node 24; usar `SACE_EVIDENCE_DIR=G:\Meu Drive\GPT\NIVEL RDGV\evidencias\MVP01_A_REV01_20261119` para replays reais 8/8. Casos obrigatórios: janela móvel, mesma leitura com SHA diferente, republicação idêntica, alteração retroativa de horário não atual, reversão de valor, troca de sensor, mudança de colunas, último dado válido, SHA adulterado, preservação dos 8 relatórios oficiais e D1/API.

Antes da produção: realizar backup/export com prova de leitura do D1 atual, testar migração 0003 contra cópia de estrutura e dados reais em staging, conferir cardinalidade e idempotência, acompanhar ao menos um ciclo real com recibos e sem falso conflito, verificar APIs e site desktop/mobile e plano de rollback do Worker. Preservar crons, flags de envio desativadas e publicação atual; não executar deploy automaticamente nesta branch.

Estado: código candidato e testes locais; sem deploy e sem modificação do Worker, domínio, site em produção, cron ou banco D1 remoto. Handoff operacional na pasta habitual deve conter o commit/PR e readback.
