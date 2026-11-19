# NIVEL RDGV | MVP01-A | SGB/SACE | Contrato e reprodução REV01

## Origem e separação de responsabilidades

Coletor isolado, manual, sem cron, D1, Worker produtivo ou e-mails.
A descoberta identificou a rota legada \`/estacoes_mapa.php?bacia=doce\` como indisponível (404). A interface pública atual do próprio SGB/SACE utiliza:
- Identidade e fuso: GET \`https://sace.sgb.gov.br/doce/api/geojson/point\`
- Leitura: POST \`https://sace.sgb.gov.br/doce/dwr/call/plaincall/RelatorioService.gerarRelatorioVerDados.dwr\`
- Serviço e parâmetros públicos: \`RelatorioService.gerarRelatorioVerDados('tableRelatorio', 24, pontoMonitoramentoId)\`, conforme script público da interface SACE \`/doce/jsJawrPath/telas/publicacao/exibirDados/exibirDadosScript.js\`.
- O corpo codificado do POST, os cabeçalhos HTTP, o instante de início e fim, a resposta original e o SHA-256 são preservados por consulta. Não usar a URL isolada de um POST sem o corpo como prova suficiente.

O código independente \`fireprojectx/bacias-mg\` orientou apenas a investigação da rota legada; não é fonte das leituras.

## ID oficial por estação (GeoJSON SACE)

| MVP01 | Nome | DWR point_id | Código ANA pré-cadastrado no MVP01 |
|---:|---|---:|---|
| 102 | Ponte Nova | 102 | 56110005 |
| 8551 | Cachoeira dos Óculos | 8551 | null |
| 150 | Belo Oriente | 150 | 56719998 |
| 8501 | Rio Piracicaba | 8501 | null |
| 153 | Nova Era Telemétrica | 153 | 56661000 |
| 151 | Mário de Carvalho | 151 | 56696000 |
| 152 | Naque Velho | 152 | 56825000 |
| 50 | Governador Valadares | 50 | 56850000 |

A identidade é comprovada por \`feature.id=pm-<id>\`, \`properties.id\` e nome coincidentes. O código ANA pré-existente **não** é derivado do GeoJSON, nem substitui a identidade SACE.
As oito estações têm \`properties.fusoHorario=GMT-3\` no cadastro oficial SACE. O coletor conserva o horário bruto e explicita que a conversão foi baseada nesse campo. Se ele estiver ausente, divergente ou incerto, \`observed_at=null\` e \`status=invalid\`.

## Contrato de saída

\`nivel-rdgv.official-readings.v1\`:
- Topo: \`schema\`, \`source=SGB/SACE\`, \`checked_at\` ISO com offset, \`collector_version\` e \`stations\` com **exatamente oito** entradas.
- Estação: \`station_id\`, \`station_name\`, \`station_code\` (ou null), \`source_station_id\` (GeoJSON e argumentos do serviço), \`status\`, \`level_cm\`, \`observed_at\`, \`observed_at_raw\`, \`source_url\`, \`publication_url\`, \`evidence_sha256\`, \`evidence_ref\`, \`error_code\`, \`error_detail\`.
- Extras documentados: \`checked_at\` individual, \`source_sensor\`, \`time_basis\` e \`warnings\`.
- \`published\`: cota numérica explícita, inclusive zero; horário civil validado; identidade/correspondência conferidas; hash do corpo bruto; nenhuma contradição impeditiva.
- \`unavailable\`: tabela válida, sem cota numérica; \`level_cm=null\`.
- \`invalid\`: tabela incompleta/malformada, relógio inválido, fuso incerto, sensores discordantes, identidade divergente; \`level_cm=null\`.
- \`source_error\`: falha de rede, HTTP diferente de 200 (inclusive 206/429) ou GeoJSON indisponível; \`level_cm=null\`.

**Respostas parciais:** se uma estação falhar, preservar as demais, sem substituir leituras válidas por nulos na integração. Tabelas com linhas sem cota, mas com alguma leitura numérica certificável, retornam a última leitura numérica, com \`warnings=['PARTIAL_ROWS_WITHOUT_COTA']\`; a data antiga permanece antiga. Se há data civil impossível junto de leitura utilizável, sensores discordantes ou HTML truncado, não promover cota. HTTP 206 não é aceito como leitura integral. O consumidor deve manter última leitura verificada quando novo ciclo falhar, mas registrar idade e o erro de nova consulta.

A idade é calculada pelo consumidor a partir de \`observed_at\`, nunca \`checked_at\`. Não misturar réguas, altitude, dados demonstrativos, valores de ANA não reconciliados ou sensores de naturezas diferentes. Preservar bloqueios temporais F01.2.

## Captura manual de 19/11/2026

Consulta iniciada \`2026-11-19T12:17:41.713Z\`, encerrada \`2026-11-19T12:17:59.623Z\`; oito leituras publicadas, sem falhas, oito respostas DWR individuais e um GeoJSON, todos preservados. **Esses valores não são automaticamente atualizados**. Contrato JSON da captura possui \`collector_version=1.0.0\`; o código depois recebeu correções estritamente de tratamento de casos parciais na \`1.0.1\`, testadas offline sem repetir coleta.

Evidências: \`G:\Meu Drive\GPT\NIVEL RDGV\evidencias\MVP01_A_REV01_20261119\`
Pasta sincronizada no Drive: https://drive.google.com/drive/folders/1zWrfZPVi-wcmF8h8Zo4cDLmnYbSV59Bo
Contrato capturado: https://drive.google.com/file/d/1JdC2kkrPCTiQ8tBLUWqKMGAz6YhdOyRA/view

## Reprodução, sem rede

\`\`\`sh
node --test mvp/sace-official-collector.test.mjs
node mvp/verify-sace-evidence.mjs "G:\Meu Drive\GPT\NIVEL RDGV\evidencias\MVP01_A_REV01_20261119"
\`\`\`

Compara hash do corpo original, reexecuta o parser sobre cada DWR bruto, confere identidade/cota/horário e valida oito registros do contrato. O replay não executa fetch.

## Nova captura MANUAL, quando explicitamente necessária

\`\`\`sh
node mvp/sace-official-collector.mjs "<novo-diretorio-isolado>"
\`\`\`

Uma chamada ao cadastro e até oito POSTs públicos, cada um com corpo DWR de consulta e espaçamento de 500 ms; sem retentativa automática. Não ativar produção, cron nem e-mails. Consumidores consultam exclusivamente o backend próprio; a periodicidade de 15 minutos significa intervalo entre consultas lógicas, não nova medição garantida pelo SGB.

## Integração P-C01

Transformar este contrato no esquema de persistência existente após validação adicional. Conciliar os limites distintos (\`stations.mjs\` 0..2000 cm, \`published-reading.mjs\` 0..10000 cm) sem afrouxar identidade, relógios ou hashes. Não atualizar D1 nem publicar a partir desta captura de ensaio. Revisar observabilidade de falha parcial e idempotência, preservar HOLD operacional.
