# NIVEL RDGV | P-V01 | PARECER INDEPENDENTE REV02 | 2026-11-18

**Decisão: F01 HOLD de ENSAIO, aceite integral REV04 HOLD. Publicação operacional em HOLD, sem exceções.**

## 1. Objeto e proveniência
- Candidato P-C01 REV04: `d23d0e7268c526976390dc4b91ef2ed490be5c03`; anterior REV03: `03b447beff5fa82b53e077d9ee3cde17ea51513e`.
- P-V01 REV01: `7246904793f49e2da4dc93427e8172bd99fd334b`; parecer original https://docs.google.com/document/d/1HIjv05z9XsyppM_3s2DT1gFzwTIJhoHy9z7-XiqgsNI/edit .
- P-B02: `e3fd8cef05397f898944a1c1b8d400db51efdaac`.
- Auditoria independente na worktree `C:\Users\prove\source\repos\nivel-rdgv-P-V01-REV04`, branch `audit/p-v01-rev02-20261118`, sem edição da P-C01 ou da main.
- Scripts `pv01-independent-probes.cjs` e `pv01-independent-browser.cjs` copiados byte a byte sem alterar os originais, SHA-256 `8999BC4597F3BFCD2DC423C228964B16FBD53961867F92167F58F4EF32D92196` e `3D3848BF39BD27FD85A4474EF80B62E39FCF0FA5A684B68FDB1CCC8A37875A77`.
- Os scripts browser foram executados em cópia transitória isolada em %LOCALAPPDATA%/Temp/rdgv-pv01-rev02-replay, não nas saídas históricas da worktree P-C01.

## 2. Reaceite de F01, parte aprovada
O script Node original de P-V01 REV01 reproduziu controle positivo válido e oito contraprovas negativas: BLOCKED, UNKNOWN, REJECTED, DENIED em health, current, history, source e snapshot; ausência de health.last_success_at_utc. Nas oito negativas, publicationGate=false, current=false, history=0, historical_reference=null e thresholds=null. As suítes Edge REV04 confirmam 16/16 cenários e 64 janelas negativas. Foram 103 requisições na suite original, todas localhost.
A execução literal do script browser original P-V01 REV01 encerra com assertion exit 1 porque o código antigo do script procurava EXPOR 2,75 m e SVG para demonstrar a falha. O estado corrigido fornece «—», portanto essa falha de asserção é evidência de correção, não uma nova falha de segurança. Não se modificou o script original.

## 3. Nova falha temporal independente F01.2
**Arquivo:** `prototype/public/app.js:140`.
**Causa comprovada:** previsão experimental é desenhada com a condição `C.publicationGate(data) && data.forecast?.status === 'experimental'`. `publicationGate()` em `dashboard-core.js:59` valida ordem de geração/coleta, mas não recebe `nowMs` nem executa `clockFresh(data,nowMs)` definida em `dashboard-core.js:49`. Os demais consumidores correntes e históricos já usam `clockFresh`.
**Cenário de contraprova:** fixture sintética local operacional, station 56850000, qualidade validada; evaluation `2026-11-19T02:01:47.299Z`; snapshot generated_at `2026-11-19T00:01:47.299Z`, last_success_at_utc `2026-11-19T00:00:47.299Z`, duas leituras coerentes mais antigas; forecast.status='experimental'. O snapshot tem aproximadamente 120 min, acima do máximo de 60 min.
**Esperado:** bloquear nível atual, referência histórica, curva SVG, tabela de níveis, limiares e qualquer apresentação de previsão até que a validade temporal seja positiva.
**Observado:** nível atual «—», histórico «—», sem SVG, sem nível em tabela e sem limiar, mas a previsão exibe «Experimental, não operacional» em **24h, 48h, 7d e 30d**. O controle positivo fresco mostra 2,75 m, tabela, SVG e referência, confirmando que a fixture sintética válida não foi indevidamente sacrificada.
**Reprodução:** `prototype/tests/pv01-rev02-clock-forecast.cjs`, Node exit 1 (assert temporal esperada); `prototype/tests/pv01-rev02-expired-browser.cjs`, Edge exit 1 (assert forecast_blocked esperada). JSON e screenshot em `prototype/tests/evidence/P-V01_REV02`.
**Risco:** metadado de previsão sobrevive à validade temporal do snapshot. Não há previsão numérica real, consulta ANA ou boletim, mas viola o requisito de bloqueio integral e impede PASS técnico integral.
**Observação preventiva:** `thresholds(data,nowMs)` também depende de publicationGate sem clockFresh, mas `APPROVED_THRESHOLD_SHA256=Object.freeze([])` impede exibição atualmente. Não classificar isso como vazamento real; exigir a mesma proteção temporal antes de futura homologação de limiares.

## 4. Regressões, dados e independência
- Node: 254/254 PASS: 63 preexistentes, 191 novos REV04.
- Python: 10/10 PASS, invocado a partir de prototype com dependência tzdata isolada. Primeira tentativa com diretório de trabalho incorreto falhou por import `src`, depois corrigida sem tocar o código.
- Edge browser-b02-hold: 35/35 PASS. Edge smoke: 19/19 PASS. Edge adversarial REV03: 15/15 PASS. Edge REV04: 16/16 PASS e 64 verificações de janela.
- Totais preservados: regressão original 142/142 PASS, novos Node 191/191 PASS, novos Edge 16/16 PASS.
- Browser adicional de F01.2: 13 requisições, todas localhost. Não se detectou requisição externa nas suites executadas.
- Snapshot `prototype/public/data/snapshot.v1.json` e `nivel-rdgv-P-B02/backend-d1/snapshot.v1.json` com SHA-256 idêntico `98D2BA6588470058D29503D8EA352A5C355EE4CA8588E6D1531DD8A2C251F5E7`.
- `APPROVED_THRESHOLD_SHA256=Object.freeze([])` mantido.
- F02: PASS técnico de ENSAIO, sem SHA de limiar confiável e sem regressão. F03: PASS técnico de ENSAIO para referência histórica, sem regressão. Integração offline P-B02: PASS. Acessibilidade humana: PARCIAL, ainda não homologada.

## 5. Matriz de decisão
| Gate | Decisão | Fundamentação |
| --- | --- | --- |
| F01 | **HOLD ENSAIO** | Estados contraditórios corrigidos, mas F01.2 exibe indicação de previsão sob snapshot vencido |
| F02 | PASS ENSAIO | Whitelist imutável de limiares vazia, testes mantidos |
| F03 | PASS ENSAIO | Referência histórica segura nos cenários testados |
| P-C01/P-B02 | PASS ENSAIO offline | Cópias binárias do snapshot idênticas |
| Regressão 142 + novos 191 Node + 16 Edge | PASS | Logs anexados |
| UX acessibilidade manual | PARCIAL | Sem teste humano NVDA/VoiceOver/Safari iOS |
| Aceite integral REV04 | **HOLD ENSAIO** | Depende de correção e reaceite independente F01.2 |
| Publicação operacional | **HOLD** | G1 ANA REST, permissões, tempo, datum/QC, limiares e demais autorizações continuam pendentes |

## 6. Encaminhamento corretivo
Enviar ao chat P-C01 existente uma REV05 estritamente focada na proteção temporal do forecast e no alinhamento de todos os consumidores do gate de exibição. Criar contraprovas Node e Edge de snapshot vencido, quatro janelas, controle positivo fresco, ausência de requisições externas, e repetir 142 regressivos + 191 Node REV04 + 16 Edge REV04. Não mexer em main, P-B01, P-B02, trabalhador produtivo, cron ou deploy, não usar Playwright CLI, não publicar níveis ou boletins reais. Após commit + handoff REV05, retornar à mesma conversa P-V01 para reaceite REV03 do parecer.

## 7. Índice das evidências
- `prototype/tests/evidence/P-V01_REV02/ORIGINAL_PROBES.jsonl`: oito bloqueios independentes e controle positivo.
- `.../P-V01_REV02_NODE_REPLAY.txt`: 254/254 Node.
- `.../P-V01_REV02_PYTHON_REPLAY.txt`: 10/10 Python.
- `.../browser-b02-hold.cjs.log`, `browser-smoke.cjs.log`, `browser-gates-adversarial.cjs.log`, `browser-f01-rev04.cjs.log`: suites Edge.
- `.../pv01-independent-browser.cjs.log` + `ORIGINAL_BROWSER_FIXED.png`: contraprova REV01 em software corrigido.
- `.../P-V01_REV02_EXPIRED_FORECAST_NODE.txt`, `P-V01_REV02_EXPIRED_EDGE.json`, `P-V01_REV02_EXPIRED_EDGE.png`, `pv01-rev02-expired-browser.cjs.log`: falha temporal F01.2 reproduzível.

**Escopo:** ENSAIO exclusivamente. Sucesso das regressões não autoriza operação. Nenhuma produção foi modificada.
