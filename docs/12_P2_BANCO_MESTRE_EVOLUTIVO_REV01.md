# NIVEL RDGV | P2 | Banco mestre evolutivo e espelho operacional | REV01
Data: 19/11/2026. Estado: desenho e implementação de ingestão em branch isolada, sem migração/deploy remotos.

## Decisão e identidade canônica
- Identificador lógico de observação: (fonte, station_id SACE, source_sensor original, observed_at com fuso comprovado).
- Deduplicação: mesma identidade e mesmo level_cm = mesma medição, independentemente do SHA-256 do relatório completo.
- Revisão: mesma identidade, novo level_cm oficial e consulta posterior = revision_no+1, com checked_at, evidence_sha256, evidence_ref e ingested_at. Registros antigos são imutáveis.
- Troca de sensor: nova identidade; não constitui correção do sensor anterior. Caso dois sensores simultâneos discordem na MESMA resposta, a regra atual CONFLICTING_COTA_SENSORS permanece fail-closed, sem escolher valor arbitrário.
- A janela 24h pode retirar linhas antigas, incluir outras e alterar HTML sem invalidar medidas preservadas. Replay antigo não desfaz revisão com carimbo de consulta mais recente.
- Hash SHA-256 continua a comprovar a integridade da evidência bruta, nunca a identidade da medição.

## Persistência existente e migração aditiva
- `sace_evidence`: corpo DWR bruto imutável identificado por SHA, já existente; retido por resposta válida, inclusive quando as leituras são iguais.
- `sace_measurement_versions`: nova tabela aditiva em `mvp/migrations/0003_sace_evolution.sql`; PK composta (source, station_id, source_sensor, observed_at, revision_no); índice de busca; backfill não destrutivo das últimas publicações pré-existentes com revision_no=1.
- `sace_station_published`: projeção pública legada, mantida por timestamp para compatibilidade com `/api/stations` e `/api/snapshot`; correção chega via UPSERT monotônico de checked_at. Histórico canônico novo consulta a última revisão de cada identidade, sem preencher lacunas e com uma cota por horário na API histórica.
- `sace_station_checks`, `sace_cycle_runs`: não alterados; consulta parcial ou fonte indisponível não apaga leitura válida.
- Não reescrever `0002_sace_official.sql`: aplicação operacional de `0003` deverá preceder o deploy do novo Worker, com backup e conferência em D1 isolado antes da produção.

## Banco mestre consolidado no Google Drive, proposta de sincronização
- Local institucional existente: `Meu Drive/GPT/NIVEL RDGV`. Os registros históricos mestres deverão ser materializados de forma reprodutível e versionada em arquivos/datasets sob a estrutura habitual do projeto, com manifesto (source, station, sensor, UTC/local, revision, SHA, bytes, schema_version, captured_at, exported_at, origem D1, checksum).
- O Drive atua como arquivo mestre auditável e de longa duração após existir exportador/reconciliador implementado, testado e monitorado. Hoje o programa publica D1; **não existe neste PR sincronização automática Drive-D1**.
- O Cloudflare D1 continua espelho operacional consultado pelo site e base de coleta em tempo real: não bloquear o cron operacional vigente por indisponibilidade do Drive. Exportações incrementais autenticadas, idempotentes, com checkpoint e readback, sem credenciais em arquivos públicos.
- Na reconciliação, chave primária (fonte, estação, sensor, horário, revisão); comparar SHA da evidência bruta para integridade; divergência de valor deve virar revisão documentada, nunca substituição destrutiva no mestre. Dados de outras fontes (SAAE/Defesa Civil/ANA) terão identidades e referenciais separados, sem fusão implícita de datums.
- Proposta de contratos para fase do sincronizador: `nivel-rdgv.observation-version.v1` e `nivel-rdgv.raw-evidence.v1`; exigir testes de reprocessamento histórico, checkpoints, cópia completa, custo e limites, antes de ativar.

## Ordem para entrega segura
1. CI/testes Node de novas revisões + replay DWR real 8/8; `git diff --check`.
2. Testar migração 0003 contra cópia D1, contagem e readback antes/depois; **não aplicar remotamente enquanto o Worker atual não for compatível**.
3. Deploy coordenado: backup remoto, migração D1, publicação do Worker compatível, verificação de leituras e do intervalo do cron operacional vigente (5 min na branch PR #7, conferir trigger remoto antes do deploy), rollback somente de código (dados aditivos ficam).
4. Implementar exportação incremental ao Drive e conferência Drive x D1 em tarefa distinta, sem alterar site/cron enquanto ainda não estiver testada.

## Estado verificável em 19/11/2026
- Implementação e migração em branch isolada `feat/p2-sace-revisoes-20261119`.
- Evidência após integração com a HEAD atual PR #7: 59/59 testes Node PASS, 0 FAIL, incluindo provas reais de oito estações. Merge local 9d9c80f. Não significa que 0003 ou o sincronizador tenham sido implantados.
- Projeto vivo P0 publicado com cron e histórico; P1/R01 (regra SAI e interface histórica) é prioridade independente, não será sobrescrito por este trabalho P2. A mudança PR #7 para slot lógico de 5 minutos foi preservada; não afirmar que foi aplicada ao remoto sem readback.
