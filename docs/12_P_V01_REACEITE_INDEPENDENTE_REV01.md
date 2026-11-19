# NIVEL RDGV | P-V01 | PARECER INDEPENDENTE REV01 | 18/11/2026

**Projeto:** NIVEL RDGV  
**Papel:** aceite independente P-C01 / P-B02, exclusivamente em ENSAIO  
**Base:** P-C01 REV02 `c1dd86d9b56747594d50d79dcacc2c205a73fa77`  
**Candidato:** P-C01 REV03 `03b447beff5fa82b53e077d9ee3cde17ea51513e`  
**P-B02:** `e3fd8cef05397f898944a1c1b8d400db51efdaac`  
**Decisao:** **F01 HOLD, F02 PASS de ensaio, F03 PASS de ensaio, regressao 142/142 PASS, acessibilidade manual PARCIAL, aceite integral REV03 HOLD, publicacao operacional HOLD.**

## 1. Escopo, independência e integridade

Reavaliados os gates F01, F02 e F03 da REV03, preservando o candidato original, sem escrita na branch P-C01, main, B01 ou B02. A verificacao foi feita no dispositivo ENG-DIG-AVELL, em worktree destacada `C:\Users\prove\source\repos\nivel-rdgv-P-V01-REV03`, originalmente limpa no commit REV03. O diff REV02->REV03 tem exatamente 1 commit e inclui `dashboard-core.js`, `app.js` e testes adversariais. A worktree original P-C01 permaneceu em seu HEAD REV03 e limpa.

Snapshot P-B02 `backend-d1/snapshot.v1.json` e P-C01 `prototype/public/data/snapshot.v1.json`: **SHA-256 idêntico** `98D2BA6588470058D29503D8EA352A5C355EE4CA8588E6D1531DD8A2C251F5E7`; blob Git `ae1e57fd49da2feb0824eca1b76d19161189b0af` em ambos. O snapshot real tem `unverified_staging`, `current=null`, `history=[]`, `historical_reference=null`, `stale=true`, `health.stale=true`, `publication_allowed=false`.

## 2. Reexecucao das suites versionadas

- Node regressivos: **43/43 PASS**.
- Node adversariais REV03: **20/20 PASS**.
- Python: **10/10 PASS**. A primeira tentativa falhou na importacao por ausencia de `tzdata` no Python Windows; dependencia isolada instalada em `%LOCALAPPDATA%\Temp\rdgv-pv01-20261118-pydeps` e a suite executou 10/10.
- Edge/Puppeteer B02: **35/35 PASS**.
- Edge smoke: **19/19 PASS**.
- Edge adversariais REV03: **15/15 PASS**, com 85 requisicoes registradas pela suite, todas locais.
- **Total: 142/142 PASS.** Browser com Edge headless por API Puppeteer, sem Playwright CLI, localhost e fixtures sinteticas. Nenhuma chamada ao endpoint ANA/SACE foi necessaria.

As suites passaram, mas nao cobriam todos os estados contraditorios de `publication_status` e `quality_status`. Regressao verde nao substitui contraprova independente.

## 3. F01: falha residual confirmada (HOLD de aceite)

**Contraprova independente:** partir de fixture sintética com `mode='operational'`, `publication_allowed=true`, `stale=false`, `health.stale=false`, estacao 56850000, duas leituras de qualidade `validated`, referencia `historical_verified`, origem HTTPS declarada e relogios coerentes. Adicionar em separado:
- `health.publication_status='BLOCKED'`
- `health.quality_status='UNKNOWN'`
- `current.publication_status='BLOCKED'`
- `history[1].publication_status='BLOCKED'`
- `data.publication_status='REJECTED'` ou `source.publication_status='DENIED'`

**Observacao Node:** `publicationGate()===true`, `currentState().valid===true`, `safeHistory('24h').length===2`, `safeHistoricalReference()!==null` nos casos acima. Se `health.last_success_at_utc` estiver ausente, o atual bloqueia, mas `safeHistory` e `safeHistoricalReference` continuam habilitados.

**Contraprova Edge:** com `health.publication_status='BLOCKED'`, o dashboard exibiu nivel ficticio **2,75 m**, referencia ficticia **2,75 m**, curva SVG, tabela com **275 cm** e mensagem `Medição validada no arquivo de ensaio, sem liberação pública.` Isso nao eh nivel real do Rio Doce: e uma fixture criada somente para provar a falha, sem chamada externa.

**Causa:** `carrierSafe()` interpreta `last_event`, `publication_status` e `quality_status` por regex de palavras proibidas, deixando passar `BLOCKED`, `DENIED`, `REJECTED` e `UNKNOWN`. Ausencia de whitelisting de estado positivo e coerencia de `last_success_at_utc` entre superficies. O codigo foi examinado no blob `1173db367e049f91f9a052936771ca6a20685ab2` de `dashboard-core.js`; `app.js` continua no blob `dcb99b4b8c8d114da7959cfba5d168cceccfb1d9`.

**Evidencia reprodutivel:**
- `prototype/tests/pv01-independent-probes.cjs`, SHA-256 `8999BC4597F3BFCD2DC423C228964B16FBD53961867F92167F58F4EF32D92196`.
- `prototype/tests/pv01-independent-browser.cjs`, SHA-256 `3D3848BF39BD27FD85A4474EF80B62E39FCF0FA5A684B68FDB1CCC8A37875A77`.
- `prototype/tests/evidence/P-V01_REV01_F01_RESIDUAL_BROWSER.png`, SHA-256 `EDB0417DE92E1ED2590C12A11BCBBD703BDF7C1AA2D998A44E1FCC3B21D731EA`.

## 4. F02 e F03

**F02 PASS restrito a ensaio:** `APPROVED_THRESHOLD_SHA256=Object.freeze([])`; alegacoes artificiais `verified=true`, `homologated`, URL, SHA e aprovacao no proprio JSON nao homologam limiares. Rejeicao por vigencia, estacao, valores nulos e ordem numerica tambem reproduzida. Nenhum documento real aprovado foi encontrado na lista confiavel, que permanece vazia.

**F03 PASS restrito a ensaio:** `app.js` usa apenas `safeHistoricalReference()`. Em `unverified_staging`, estacao divergente, qualidade errada, origem nao confiavel, fuso ausente, nivel nulo, fetch incoerente e flags de impedimento, a referencia permanece nula nos testes. A falha F01 no gate compartilhado ainda pode afetar F03 quando houver status contraditorio.

## 5. UX, limites e autorizacao

As suites versionadas incluem 404, 503, JSON malformado, schema v2, 320/390/1440 px, teclado, tabela textual, periodos 24h/48h/7d/30d e AX via Edge CDP. Arvore AX automatizada **nao certifica** NVDA/VoiceOver humano nem Safari iOS: **PARCIAL**.

G1 ANA REST, UTC/fuso, unidades, QC, permissoes de reuso/cadencia, limiares oficiais/datum, Worker/cron, boletins e previsao permanecem **HOLD**. Sem merge, deploy ou publicacao real nesta verificacao. O snapshot real em HOLD nao foi promovido; os valores da contraprova sao exclusivamente sinteticos.

## 6. Decisao e proxima acao

**REV03 nao recebe aceite integral de ENSAIO, por F01 residual.** F02 e F03 seguem PASS tecnico condicionado ao gate compartilhado. Nao declarar GO nem operacao liberada com base em 142/142. A proxima ordem e **delta corretivo P-C01 REV04**, exclusivamente fail-closed de status contraditorio, validacao de relogios entre superficies e provas regressivas independentes. Manter `APPROVED_THRESHOLD_SHA256` vazio, identidade binaria do snapshot, e 142 testes anteriores.

Após o commit e evidencias da REV04, este mesmo chat P-V01 reexecuta as novas contraprovas e emite REV02 de aceite, distinguindo ensaio de publicacao.

**Fontes:** handoff REV03: https://docs.google.com/document/d/14NAKxfKuyrhQp8YNj3r-muu3NFIkk9FpRAVLI_YWnrI/edit ; codigo: https://github.com/provettirodolfo-cmd/nivel-rdgv/commit/03b447beff5fa82b53e077d9ee3cde17ea51513e ; contrato G1: https://docs.google.com/document/d/1n-Qh1CpKz5ZlCweN5cQlqpGs-E5eVfu5Np-3Z3ImK9E/edit .
