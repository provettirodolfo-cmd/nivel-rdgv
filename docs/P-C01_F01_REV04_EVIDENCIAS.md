# NIVEL RDGV | P-C01 | DELTA F01 REV04 | 2026-11-18

## Escopo e proveniência
- Projeto: NIVEL RDGV, executor P-C01, exclusivamente ENSAIO offline.
- Branch: feat/p-c01-dashboard-snapshotv1, base P-C01 REV03 `03b447beff5fa82b53e077d9ee3cde17ea51513e`.
- Relatório independente P-V01 REV01: https://docs.google.com/document/d/1HIjv05z9XsyppM_3s2DT1gFzwTIJhoHy9z7-XiqgsNI/edit
- Auditoria P-V01: `7246904793f49e2da4dc93427e8172bd99fd334b`, branch `audit/p-v01-rev01-20261118`.
- P-B02: `e3fd8cef05397f898944a1c1b8d400db51efdaac`, snapshot original SHA-256 `98D2BA6588470058D29503D8EA352A5C355EE4CA8588E6D1531DD8A2C251F5E7`, cópias binárias P-B02 e P-C01 idênticas.

## Delta estrito F01
1. `prototype/public/dashboard-core.js`: `carrierSafe()` substitui regex permissiva por enumeração positiva de qualidade `validated`, `VALIDATED`, `verified`, `historical_verified`; flags vazias e booleanos de impedimento expressamente falsos quando presentes. Nenhuma enumeração positiva de `publication_status` ou `last_event` está homologada por P-A01.G1.v2; qualquer campo desses presente mantém HOLD, inclusive supostos `AUTHORIZED` ou `COLLECTION_SUCCESS`. A autorização contratual positiva permanece `publication_allowed===true` e `mode==='operational'`, além dos demais gates.
2. Aplicação uniforme a snapshot, saúde, fonte, estação, nível, todas as leituras históricas, referência, limiares e previsão. Um único portador contraditório fecha todas as superfícies.
3. `clockOrderOK()`, `clockFresh()`, `readingClockOK()`: `health.last_success_at_utc` obrigatório e UTC explícito; coleta não posterior à geração; qualquer leitura obtida não pode ter `fetched_at_utc` posterior ao último sucesso. O último sucesso deve ser no máximo 1 h anterior à geração; histórico e referência também exigem geração/coleta frescas em relação ao relógio de avaliação. Mantida distinção `generated_at` / `fetched_at_utc` / `observed_at_utc`.
4. `prototype/public/app.js`: aviso de previsão experimental nunca é mostrado quando o gate compartilhado está em HOLD.
5. `prototype/tests/b02-snapshot.test.cjs`: correção somente de fixture positiva, para atualizar `generated_at` fictício após `last_success_at_utc`; anteriormente a fixture misturava a geração do snapshot original HOLD (23:27:34Z) e uma coleta fictícia posterior (23:30Z). Todas as asserções originais permanecem, sem alterar o snapshot P-B02.

## Provas finais
- Node antigo: 63/63 PASS (43 preexistentes + 20 adversariais REV03); novos Node F01 REV04: 191/191 PASS. Total Node: 254/254 PASS.
- Python antigo: 10/10 PASS; dependência `tzdata` isolada já existente, sem instalação em produção.
- Edge original B02: 35/35 PASS; smoke: 19/19 PASS; adversarial REV03: 15/15 PASS. Execução de cópias transitórias do runner em `evidence/REV04_REPLAY`, preservando integralmente as evidências REV02/REV03.
- Original 142/142 PASS (63 Node + 10 Python + 35 + 19 + 15 Edge).
- Novo Edge REV04: 16/16 cenários adversariais PASS, 64 verificações de janelas históricas (24h/48h/7d/30d), controle positivo preservado. 103 requisições registradas, todas localhost; zero consulta externa.
- Script P-V01 `pv01-independent-probes.cjs` executado intacto contra o código REV04 por cópia transitória: controle positivo habilitado; oito casos negativos bloquearam gate, atual, histórico, referência e limiares.
- F02: `APPROVED_THRESHOLD_SHA256=Object.freeze([])`, sem homologação de documento fictício; F03: referência só via `safeHistoricalReference()`. PASS técnico de ENSAIO anterior preservado, dependente do reaceite independente do gate compartilhado.
- `git diff --check` sem erros; snapshot P-B02 original e cópia P-C01 mantêm SHA-256 idêntico.

## Arquivos de execução reproduzível
- `prototype/tests/dashboard-f01-rev04.test.cjs`, `prototype/tests/browser-f01-rev04.cjs`.
- `prototype/tests/evidence/P-C01_REV04_NODE_RESULTS.txt`, `P-C01_REV04_PYTHON_RESULTS.txt`, `P-C01_REV04_F01_EDGE_LOG.txt`, `P-C01_REV04_F01_BROWSER_RESULTS.json`, `P-C01_REV04_PV01_PROBES.jsonl`, `P-C01_REV04_F01_HOLD.png`.
- `prototype/tests/evidence/REV04_REPLAY`: saídas e capturas de replay preservadas em subpasta separada.

## Decisão e limites
- Candidato F01 REV04: CORRIGIDO/TESTADO em ENSAIO, **sem aceite independente neste documento**.
- HOLD operacional continua. Proibido merge, main, Worker produtivo, cron, deploy, boletins reais, publicação de nível atual, Playwright CLI e consultas recorrentes ao legado.
- G1/ANA REST, horário/fuso e datum reais, qualidade por estação, limiares, licença/cadência e testes humanos de acessibilidade continuam não homologados/PARCIAIS conforme documentação específica.
- Encaminhamento: ao P-V01 existente, reaceite independente REV04 com decisão PASS/PARCIAL/HOLD restrita a ENSAIO.
