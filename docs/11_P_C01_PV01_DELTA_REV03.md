# NIVEL RDGV | 20261118-212432 | P-C01 | DELTA CORRETIVO P-V01 | HANDOFF REV03

**Projeto:** NIVEL RDGV
**Executor:** MONITOR RIO DOCE GV | P-C01 | DASHBOARD | CHAT NORMAL
**Branch:** feat/p-c01-dashboard-snapshotv1
**Base REV02:** c1dd86d9b56747594d50d79dcacc2c205a73fa77
**Status:** PASS tecnico em ensaio isolado; PARCIAL em acessibilidade manual; HOLD de publicacao e operacao.
**Escopo:** apenas F01, F02 e F03 do parecer independente P-V01 REV00.

## 1. Correcao executada

- **F01, historico em HOLD:** publicationGate() em `dashboard-core.js` agora e compartilhado por currentState(), safeHistory(), thresholds() e safeHistoricalReference(). Exige schema P-B02 v1, contrato P-A01.G1.v2, estacao ANA 56850000, fonte HTTPS, modo operational, stale=false, health.stale=false, publicacao explicitamente autorizada e ausencia de staging ativo. Bloqueia flags de qualidade/publicacao no envelope, saude, fonte, estacao, corrente, historico e referencia historica, inclusive flags desconhecidas e PUBLICATION_HOLD. O historico inteiro fecha em HOLD quando qualquer leitura carregar flag impeditiva.
- **F02, limiares nao homologados:** thresholds() passou a exigir referencia externa verificavel de documento oficial, SHA-256, identidade e aprovacao registrada independentemente do proprio snapshot, estacao, ordem numerica e vigencia. A lista confiavel `APPROVED_THRESHOLD_SHA256` permanece **vazia**, porque nenhum limiar de GV foi documentalmente homologado por P-A01. Marcadores como verified=true, validity_status=homologated, URL ou hash declarado no JSON nao liberam limiares. Registro positivo exige nova aprovacao revisada, nunca inferida.
- **F03, referencia historica:** criada safeHistoricalReference() com gate compartilhado, estacao 56850000, quality=historical_verified, fonte identificavel e nao-staging, nivel numerico valido, timestamps com offset, horario de coleta valido e coerente, flags limpas. app.js usa apenas essa funcao; removida a condicao permissiva que podia mostrar referencia em unverified_staging.

## 2. Regressao e prova

- **Original REV02 preservada:** 43/43 Node (um criterio ajustado para negar limiar apenas declarativo), 10/10 Python, 35/35 Edge/Puppeteer snapshot B02, 19/19 Edge smoke. Total antigo **107/107 PASS**.
- **Nova REV03:** 20/20 cenarios Node adversariais e 15/15 verificacoes Edge adversariais, total incremental **35/35 PASS**.
- **Total esperado apos reexecucao final:** **142/142 PASS**. Testes de navegacao em Edge headless por API Puppeteer, sem Playwright CLI, fixtures sinteticas so em memoria local e servidor localhost. Nenhuma consulta ANA/SACE pelo browser.
- **F01 e F03:** casos de health.stale, PUBLICATION_HOLD, flags desconhecidas, modo unverified_staging, staging nao nulo, qualidade insuficiente, dados nulos, estacao divergente, fuso ausente, origem suspeita, relogio futuro e inversao temporal. Em HOLD o nivel, a referencia, a tabela, a curva SVG e os limiares ficam bloqueados.
- **F02:** teste com documento, hash e aprovacao ficticios declarados apenas no payload. Nenhum threshold e exibido. Nao ha homologacao documental real.
- **Compatibilidade visual:** 404, 503, JSON malformado, schema v2, 320 px, 390 px, 1440 px, teclado, seletor 24h/48h/7d/30d, tabela textual e arvore de acessibilidade Edge CDP. AX tree nao substitui NVDA/VoiceOver nem Safari iOS: **PARCIAL** manual.

## 3. Integridade e limites

- **Snapshot origem P-B02:** commit e3fd8cef05397f898944a1c1b8d400db51efdaac, backend-d1/snapshot.v1.json.
- **Copia P-C01:** prototype/public/data/snapshot.v1.json, mantida integralmente sem transformacao.
- **SHA-256 identico:** `98D2BA6588470058D29503D8EA352A5C355EE4CA8588E6D1531DD8A2C251F5E7`.
- **Blob Git identico:** `ae1e57fd49da2feb0824eca1b76d19161189b0af` em ambos os caminhos.
- **HOLD real P-B02:** mode=unverified_staging, current=null, history=[], historical_reference=null, stale=true, health.stale=true, publication_allowed=false. Previsao nao validada. A existencia de fixture de teste nao transforma dados em atuais.
- Main, P-B01, P-B02, Worker, cron e deploy nao alterados. Nao efetuados merges, boletins, envio de e-mail, credenciais ou consultas legadas recorrentes. Arquivos de evidencia REV02 preservados sem sobrescrita no commit REV03.

## 4. Evidencias versionadas

- `prototype/tests/dashboard-gates-adversarial.test.cjs`, casos F01/F02/F03.
- `prototype/tests/browser-gates-adversarial.cjs`, contraprovas Edge.
- `prototype/tests/evidence/P-C01_REV03_ADVERSARIAL_BROWSER_RESULTS.json`, 15 resultados e checagem de trafego.
- `prototype/tests/evidence/P-C01_REV03_F01_F02_F03_HOLD.png`, bloqueio visual.
- `prototype/tests/evidence/P-C01_REV03_F02_LIMIARES_HOLD.png`, prova contra declaracao de limiares.
- Evidencias REV02 mantidas, inclusive AX tree. Regressao de 107 itens confirmada com suite anterior.

## 5. Gates e decisao

**PASS em ENSAIO:** F01, F02 e F03 bloqueadas; snapshots offline, redirecionamentos de erro, integridade Git e condicoes adversariais testadas.
**PARCIAL:** falta de teste humano NVDA/VoiceOver e Safari iOS; nao se presume acessibilidade manual certificada.
**HOLD OPERACIONAL:** G1 ANA REST e fonte autorizada, fuso, unidade, QC, reuso, limiares/datum, qualquer publicacao de nivel atual, Worker produtivo, cron, alerta, boletim e previsao. Sem mudanca da arquitetura.

## 6. Proximo prompt principal, pronto para copiar e colar

**Projeto:** NIVEL RDGV
**Chat executor exato:** NIVEL RDGV | P-V01 | ACEITE INDEPENDENTE P-C01 E P-B02 | CHAT NORMAL
**Quando enviar:** imediatamente apos commit REV03, push da branch e publicacao das evidencias.
**Objetivo:** reaceite independente do delta de F01, F02 e F03, sem confundir aceite de ensaio com publicacao.

### NIVEL RDGV | 20261118-212432 | P-V01 | REACEITE INDEPENDENTE REV03 | CHAT NORMAL

PROJETO: NIVEL RDGV

DESTINO: NIVEL RDGV | P-V01 | ACEITE INDEPENDENTE P-C01 E P-B02 | CHAT NORMAL

QUANDO ENVIAR: imediatamente apos commit P-C01 REV03 e publicacao de evidencias, sem aguardar ANA.

PRIORIDADE: P0, aceite independente dos gates de exibicao em ensaio isolado.

OBJETIVO: reproduzir as contraprovas adversariais F01, F02 e F03 e confirmar que o dashboard P-C01 nao apresenta nivel, historico, curva, tabela de medicoes, referencia historica ou limiares na ausencia de autorizacao comprovada.

FONTES E DEPENDENCIAS:
- Commit P-C01 REV02 c1dd86d9b56747594d50d79dcacc2c205a73fa77.
- Commit REV03 e handoff docs/11_P_C01_PV01_DELTA_REV03.md na branch feat/p-c01-dashboard-snapshotv1.
- Parecer e contraprovas P-V01 REV00, no ENG-DIG-AVELL.
- P-B02 e3fd8cef05397f898944a1c1b8d400db51efdaac, snapshot.v1.json SHA-256 98D2BA6588470058D29503D8EA352A5C355EE4CA8588E6D1531DD8A2C251F5E7.
- Contrato P-A01.G1.v2 e handoff P-C01 REV02.

LIMITES: verificacao independente, somente leitura do codigo e testes de fixtures em ambiente isolado. Nao alterar main, B01, B02, Worker, cron, deploy ou dados atuais; sem Playwright CLI; nao aprovar publicacao operacional.

EXECUCAO:
1. Confira branch, HEAD REV03, diff desde c1dd86d, estado Git, preservacao de main/B01/B02 e SHA/bytes/blob do snapshot P-B02 original.
2. Reproduza F01 com health.stale=true, PUBLICATION_HOLD em staging/health/leitura, flags desconhecidas, mode unverified_staging, stale e publication_allowed contraditorios. Prove que current, tabela, SVG, reference e thresholds falham fechados.
3. Reproduza F02 com verified=true, validity_status=homologated, datas, origem, URL e hash de documento apenas declarados; confirme que nao existe homologacao documental autoritativa fixada e que os tres limiares continuam ocultos. Inspecione criterios de vigencia, estacao e ordenacao.
4. Reproduza F03 com referencia numerica em unverified_staging, estacao incorreta, fonte, timestamp/fuso, qualidade, fetched_at e flags inconsistentes. Confirme remocao do caminho permissivo em app.js e rejeicao pela funcao unica do core.
5. Reexecute de forma independente 43 Node, 10 Python, 35 Edge/Puppeteer, 19 Edge smoke, 20 Node adversarial e 15 Edge adversarial. Preserve independencia de fixtures, 404/503, JSON invalido, schema, mobile 320/390, desktop, teclado, tabela textual, intervalos 24h/48h/7d/30d e ausencia de rede externa. Nao confunda AX tree com NVDA/VoiceOver real.
6. Emita parecer P-V01 REV01 com PASS/PARCIAL/HOLD e hashes/evidencias verificaveis. Aceite apenas ENSAIO se F01/F02/F03 comprovados; mantenha HOLD operacional. Se houver falha real, descreva contraprova e forneca prompt corretivo integral a P-C01.

CRITERIO DE CONCLUSAO: parecer independente verificavel para integracao offline, com integridade do snapshot, ausencia de publicacao indevida e HOLD operacional preservado.

AO ENCERRAR: fornecer o proximo prompt integral, com NIVEL RDGV | AAAAMMDD-HHMMSS no titulo, destino exato, momento de envio, objetivos, dependencias, limites e criterio de conclusao. Se houver bloqueio, fornecer em vez disso o prompt corretivo para P-C01.
