# NIVEL RDGV | MVP01-B | Integração SGB/SACE → D1 → API → dashboard REV01

**Escopo:** ensaio local, sem deploy, cron, D1 remoto, inscrições ou e-mails. 19/11/2026.

## Base certificada e identidade

- PR MVP01 #5, commit `ac46b670356be57a2ddaba2b263ba51dcd301112`.
- PR P-A01 #6, commit `61243eb4827114bbc531f2662c51f5f3e3d46928`.
- Contrato real, **não simulado**: [official-readings.v1.json](https://drive.google.com/file/d/1JdC2kkrPCTiQ8tBLUWqKMGAz6YhdOyRA/view).
- [Pasta com as oito respostas originais e manifesto](https://drive.google.com/drive/folders/1zWrfZPVi-wcmF8h8Zo4cDLmnYbSV59Bo).
- IDs: 102 Ponte Nova, 8551 Cachoeira dos Óculos, 150 Belo Oriente, 8501 Rio Piracicaba, 153 Nova Era Telemétrica, 151 Mário de Carvalho, 152 Naque Velho, 50 Governador Valadares.
- Captura única em 19/11/2026, entre 09:17:41 e 09:17:59 BRT. Horários de medição preservados, **não transformados no horário da consulta**.
- Fuso verificado no GeoJSON SACE: `fusoHorario=GMT-3`. A cota em cm é relativa à régua local e não é altitude.

## Componentes

1. `sace-core.mjs`: parser DWR puro, sem `node:fs` ou `Buffer`, comparado no replay 8/8 com o parser manual original. `sace-official-collector.mjs` P-A01 permanece independente e inalterado.
2. `sace-cycle.mjs`: uma consulta GeoJSON e até oito DWR POST por ciclo de 15 min, sequenciais, timeout individual 12 s, espaçamento padrão 350 ms, nenhuma retentativa ilimitada, desaceleração em HTTP 429. **Não há rota HTTP que invoque a coleta.**
3. `sace-ingest.mjs`: identidade de cada estação, fonte, fuso, relógios, cota e proveniência. Para armazenar `published`, exige resposta bruta fornecida, HTTP 200, SHA-256 calculado e replay equivalente ao registro. Interseção explícita dos limites existentes: **0 a 2000 cm**, inclusive zero real. Ausência permanece nula. Leituras contraditórias ou malformadas não substituem evidência já validada.
4. `migrations/0002_sace_official.sql`: `sace_station_published` (idempotência por estação+fonte+horário), `sace_station_checks` (última consulta separada), `sace_evidence` (corpo original verificado para auditoria) e `sace_cycle_runs` (reserva única por slot).
5. `sace-public.mjs`: projeção das últimas publicações verificadas ao `/api/stations` e de GV ao `/api/snapshot`. A idade usa exclusivamente `observed_at`. Estado da última consulta inclui `published`, `unavailable`, `invalid` ou `source_error` sem apagar última leitura boa. Sem consulta ao SGB por visitante.
6. `site/estacoes.js`, `site/app.js`: oito paradas de metrô, cotas por régua, fonte, horário original, idade, estado da leitura e da consulta; GV na capa; texto **Nível indisponível** em ausência de prova. Requisição de navegador somente à API própria, a cada 15 minutos.

## Regressões e ensaio reproduzível

O ensaio usa um banco SQLite **em memória** com o formato de chamadas D1 e executa ambas as migrations sem alterar D1 remoto. Evidências reais são lidas localmente da pasta sincronizada, sem rede.

```powershell
$env:SACE_EVIDENCE_DIR='G:\Meu Drive\GPT\NIVEL RDGV\evidencias\MVP01_A_REV01_20261119'
node mvp/verify-sace-evidence.mjs $env:SACE_EVIDENCE_DIR
node --test mvp/stations.test.mjs mvp/sace-official-collector.test.mjs mvp/sace-integration.test.mjs
```

**Resultado executado em ENG-DIG-AVELL em 19/11/2026: 37/37 testes PASS, 8/8 hashes reais PASS, 8/8 replays DWR reais PASS, migrações SQL aplicadas ao SQLite em memória, git diff --check PASS.**

Coberturas focais: 8/8 correspondências contrato/D1/API/DOM, 8/8 respostas DWR e hashes, idempotência, últimas leituras antigas, falha de estação, zero versus ausente, hash adulterado, relógio futuro, identidade divergente, DWR truncado, sensores conflitantes, HTTP 206 e 429, visita ao site sem coleta de origem, slot de 900 segundos, gates F01.2 e HOLD.

## HOLD e limites ainda aplicáveis

- `wrangler.jsonc`: `triggers.crons=[]`; `COLLECTION_ENABLED=false`, `DELIVERY_ENABLED=false`, `SUBSCRIPTIONS_ENABLED=false`; ID D1 propositalmente provisório. Não se executou `wrangler deploy`, `d1 execute --remote` ou e-mail.
- O ensaio local **não comprova** provisionamento de banco D1 Cloudflare nem a conectividade do Worker com a rota DWR em produção. Isso deverá ser validado em janela autorizada de homologação, sem alterar o resultado da coleta pública já certificado pelo P-A01.
- Não se afirma atualização contínua atualmente. O slot de 15 minutos é um mecanismo lógico **desativado**, não promessa de nova medição SGB.
- Migração em banco de ensaio remoto e publicação operacional seguem em HOLD. Credenciamento ANA não é pré-requisito para a fonte pública SGB/SACE.

## REV02 | Recebimento e correções focais (19/11/2026)

A revisão do PR #7, baseada no commit `a907d165`, reproduziu integralmente os **37/37 testes anteriores** em ENG-DIG-AVELL. Quatro regressões adversariais novas foram implementadas e demonstraram falhas reais antes da correção; depois, **41/41 PASS**. O verificador P-A01 independente confirmou novamente **8/8 identidades, hashes e replays DWR reais**.

Correções em branch `feat/mvp01-b-sace-d1-api-metro`, sem alterar P-A01:

1. `sace-ingest.mjs`: normalização de `checked_at` para UTC antes da ordenação lexical no SQLite/D1, preservando o horário original da medição.
2. `sace-cycle.mjs` e `worker.mjs`: separação entre slot previsto de 900 segundos e horário efetivo da consulta, impedindo que disparos atrasados atestem coleta com relógio fictício.
3. `worker.mjs`: fallback ao banco legado somente quando a migração SACE está ausente; falha real do novo D1 devolve indisponível, sem promover dados de outra tabela.
4. `site/estacoes.js`: exige estado coerente da publicação para exibir cota no mapa. Consulta malsucedida continua sem apagar leitura boa já validada.

Teste focal adicional positivo comprova a compatibilidade do fallback na ausência da migração. Total após inclusão: **42/42 testes** quando executados com as evidências originais.

**Limites inalterados:** D1 remoto não testado, Worker não publicado, `crons=[]`, `COLLECTION_ENABLED=false`, `SUBSCRIPTIONS_ENABLED=false`, `DELIVERY_ENABLED=false`. Não houve nova consulta ao SGB/SACE nem manipulação do contrato P-A01.

## REV03 | Fallback parcial fail-closed (19/11/2026)

A REV03 restringe o fallback legado: ele é permitido somente quando a consulta ao catálogo `sqlite_master` confirma que **nenhum** dos objetos `sace_station_published` e `sace_station_checks` existe. A presença de apenas um deles caracteriza esquema parcial/inconsistente e mantém as APIs indisponíveis. Erros genéricos/timeout na leitura e qualquer falha na verificação do catálogo também bloqueiam o fallback. O sentinela de leitura legada dentro da tabela nova não autoriza migração reversa.

As contraprovas REV03 exercitam as funções `publicStations`/`publicSnapshot` e as rotas `/api/stations`/`/api/snapshot` com fixture legada de 199 cm: publicação presente + checks ausente; publicação ausente + checks presente; erro genérico de leitura; timeout na consulta ao catálogo. Nos três estados impeditivos foram observadas zero consultas legadas e nenhuma exposição de 199 cm. A prova positiva mantém o fallback quando ambas as tabelas SACE estão ausentes.

**Verificação REV03:** suite focal `sace-receipt-rev02.test.mjs` **8/8 PASS**; quatro suites `stations.test.mjs`, `sace-official-collector.test.mjs`, `sace-integration.test.mjs` e `sace-receipt-rev02.test.mjs` **45/45 PASS**, 0 FAIL, 0 SKIP. `verify-sace-evidence.mjs` executado offline sobre a pasta original P-A01: oito identidades, hashes e **8/8 replays DWR reais PASS**. Nenhuma nova coleta ao SGB/SACE.

A pasta original de evidências P-A01 permaneceu somente leitura. Produção, D1 remoto, Worker, cron, inscrições, boletins e e-mails continuam em HOLD.

## Critério de aceite desta REV01

Integração de código, migração SQL e replay E2E local com evidências reais, regressões focais PASS, branch isolada e PR draft. O gate de publicação/serviços permanece não autorizado.
