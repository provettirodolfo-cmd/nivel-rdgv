# NIVEL RDGV | P-E01 | MONTANTE | HANDOFF REV01
Data: 18/11/2026. Ambiente: ENG-DIG-AVELL. Estado: PASS para captacao e staging; PARCIAL integracao; HOLD previsao.

## Fontes e contratos
P-A02 REV00: https://drive.google.com/file/d/1zL79EWFWk1Thix-Do7jbTP9o0nBiXwWV/view
P-A01 REV01: https://docs.google.com/document/d/17ZHo1QtdRE-7ihpdO0uEUx_HDwoDG_3RCF20c3n3BbU/edit
P-B01 REV00: https://docs.google.com/document/d/1eahFOuC7ceQKaEhN1-P9BhA2opaTOI2hh_XB54bgHK0/edit
SGB, SAH Doce 2021-2022, Tabela 4 e secoes 6.5-6.7:
https://rigeo.sgb.gov.br/jspui/bitstream/doc/23793/1/relatorio_anual_sah_doce_2021_2022.pdf
ANA legado GET, pagina de contrato:
https://telemetriaws1.ana.gov.br/ServiceANA.asmx?op=DadosHidrometeorologicos
ANA REST nova, manual 20/02/2026:
https://www.gov.br/ana/pt-br/assuntos/monitoramento-e-eventos-criticos/monitoramento-hidrologico/orientacoes-manuais/manuais/manual-hidrowebservice_publica.pdf

## Execucao efetiva, 18/11/2026
Requisicoes reais: 7 GET HTTPS ANA legado (uma por estacao), intervalo requisitado 17/11 a 18/11/2026, HTTP XML, sem credenciais, leitura apenas.
HTTP Date das seis respostas a montante: 19:46:14 a 19:46:17 UTC. HTTP Date do alvo GV: 19:47:20 UTC. Este e horario da resposta, nao de observacao.
7/7 HTTP retornaram dados. 1110 elementos XML encontrados, 1109 registros inseridos SQLite, 1 registro nulo descartado e auditado.

Estacao (codigo) | Rio | XML/SQLite | Nivel ausente | Vazao ausente | Chuva ausente | Gaps estimados, relogio bruto
GV (56850000) | Doce | 162/162 | 0 | 0 | 0 | 0
Belo Oriente (56719998) | Doce | 158/157 | 157 | 157 | 0 | 5
Naque Velho (56825000) | Santo Antonio | 162/162 | 0 | 0 | 0 | 0
Cachoeira dos Oculos (56539000) | Doce | 162/162 | 0 | 0 | 0 | 0
Mario de Carvalho (56696000) | Piracicaba | 155/155 | 0 | 0 | 0 | 8
Nova Era (56661000) | Piracicaba | 150/150 | 0 | 0 | 0 | 12
Ponte Nova Jusante (56110005) | Piranga | 161/161 | 0 | 0 | 0 | 0

A grade modal e 15 minutos, calculada exclusivamente por posto com DataHora sem fuso. Gaps nao incluem intervalos externos a cada serie. A janela efetiva vai de 17/11 00:00 ate ultimos dados entre 18/11 16:00 e 16:30, sempre horario bruto, nao UTC certificado.
Belo Oriente e bloqueio grave: uma linha integralmente vazia e 157 contendo apenas Chuva, sem Nivel/Vazao. Nao transformar chuva em cota.
Todos os registros preservam observed_at_raw; observed_at_utc, level_cm, discharge_m3s, rain_mm, gauge_vertical_datum e age_minutes_verified permanecem nulos. Unidades, QC e timezone nao comprovados para XML legado. Datum geografico historico nao e zero da regua. Sem publicacao.

## SHA-256 XML integrais (staging privado, Get-FileHash confirmado)
56850000 a1affc82b98dfe17213b9d47700541853c9a5850ee7697986c9fa2f3370e44d8
56719998 07b454d54843e99665e16361ee6b3cab895c215d93c2f6f7256ae304ce4e39f0
56825000 00da9cdc36b67eeba47ea5c853e1e3c2a567bc084ecb987d4f99d88dc86c5415
56539000 d54e7cbe77497ff6426a9d16a722ebc8e0de465e424481ef436912e9ea7f4d4c
56696000 b18bd44603d1cc204e5739c3f9a1df2b51d402dd74b98328aa0427725c2e0349
56661000 f73f7e929e0ee16c8f32ae3ba51ecbdb49e5ea0519c5024334471e3b202c2d11
56110005 d3656d47447c8e9fbf1cf5f83e79d47ea3aa796a099dc88579298fdac880189a

## Hipoteses e avaliacao de lag
H12 historico SGB: Belo Oriente + Naque Velho -> GV, horizonte 12h. HOLD porque nao ha niveis BO no lote.
H24a SGB secao 6.7: Cachoeira dos Oculos + Mario de Carvalho + defluencia Porto Estrela -> GV, horizonte historico 24h.
H24b SGB Tabela 4: Cachoeira dos Oculos + Mario de Carvalho + defluencia Salto Grande -> GV, horizonte historico 24h.
H24a/H24b divergem no mesmo relatorio e nao ha serie das usinas. Preservar ambos os modelos separados.
Atrasos observados NAO CALCULADOS: apenas aproximadamente 40h, sem tres cheias independentes, fuso/semantica sem homologacao e BO sem Nivel. Horizonte de previsao historico do SGB nao equivale a tempo empirico de viagem de onda. Correlacao so com UTC certificado e series comparaveis, sem somar cotas de reguas de diferentes zeros.

## Artefatos e testes
Worktree isolada: C:\Users\prove\source\repos\nivel-rdgv-P-E01
Branch: feat/p-e01-montante
Base commit P-B01: 4e673916e140d7cccc5425fa8900c9a78963d03b.
prototype/src/montante.py: sete postos/rios, parser seguro, decimais, controle por estacao, SQLite idempotente, auditoria, flags e HOLD, grade e cobertura.
prototype/scripts/collect_montante.py: flag --live explicita, timeout 10s, 2MB, uma requisicao por estacao, sem credenciais, cron nem publicacao.
prototype/tests/test_montante.py: testes offline de fixtures sinteticas.
prototype/data-staging: p-e01-montante.sqlite3, p-e01-summary.json e 7 XML, privados, ignorados no Git.
Comandos: python -m unittest discover -s tests -v ; python -m compileall -q src scripts.
Resultado executado: 49/49 PASS incluindo regressao P-B01; compileall PASS; 7 hashes conferidos; main, B01, site publico e boletins nao modificados.
A funcao estimate_lag retorna HOLD_BACKTEST: nao representa previsor calibrado.

## Recomendacoes P-G01
1. P-A01 confirma timezone de DataHora, unidades, QC, licenca, cadencia e equivalencia do REST nova; manter origem legada como ensaio.
2. Investigar com ANA/SGB por que Belo Oriente transmite Chuva e nao Nivel/Vazao. Validar identidade do posto e fonte alternativa oficial antes de habilitar H12.
3. P-A02 valida topologia/datum; homologar series de defluencia UHE Baguari, Porto Estrela e Salto Grande com relogios, qualidade e operacao.
4. P-G01 formar base de multiplas temporadas e ao menos tres eventos hidrologicos independentes, cobrindo fases subida/pico/descida e estiagem; UTC, deduplicacao, controle de gaps, outliers e mudancas de sensor.
5. Estimar lag por evento sobre variacao de nivel padronizada ou vazao comparavel, com correlacao cruzada de atrasos positivos fisicamente plausiveis; intervalos por bootstrap de eventos e efeito das usinas/chuvas; nenhum lag operacional baseado em dois dias.
6. Backtest rolling-origin separado por eventos, H12 e H24a/H24b comparados com persistencia e baseline sem montante. Reportar MAE, RMSE, erro de horario do pico, cobertura, vies por cheia e intervalo de confianca. Probabilidade de subida/descida so apos calibracao Brier/reliability.
7. Integracao P-B01/P-C01 preserva snapshot.v1 e sua trava; apenas dados homologados passam ao site/boletins. Falha upstream => STALE, links oficiais e zero previsao operacional.

Estado: PASS coleta local e testes; PARCIAL staging multiestacao; HOLD latencia certificada, lag, historico de cheias, modelos 12/24, publicacao.
Destino: P-G01. Proximo gate: P-A01 + P-A02 + P-B01 + coordenacao.
