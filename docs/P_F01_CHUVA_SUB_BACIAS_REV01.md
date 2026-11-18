# NIVEL RDGV | P-F01 | CHUVA E SUB-BACIAS | HANDOFF REV01

Apuração: 18/11/2026, 19:48 UTC. Classificação: PARCIAL. Destino: P-G01 e P-E01. Não habilitar probabilidade de cheia, alerta ou boletim operacional.

## 1. Baseline e execução

- Repositório privado: https://github.com/provettirodolfo-cmd/nivel-rdgv
- Worktree: `C:\Users\prove\source\repos\nivel-rdgv-P-F01`
- Branch: `feat/p-f01-rain-basins`, derivada de `main` c488a7440199fa7d74104246001b19f5c2f630b9
- Fonte de topologia: `P_A02_TOPOLOGIA_MONTANTE_REV00.md`, https://drive.google.com/file/d/1zL79EWFWk1Thix-Do7jbTP9o0nBiXwWV/view
- Contrato de dados hidrológicos B01: https://docs.google.com/document/d/1eahFOuC7ceQKaEhN1-P9BhA2opaTOI2hh_XB54bgHK0/edit
- Nenhum arquivo em main, controlador produtivo ou dashboard público foi modificado; não houve envio de e-mail.

## 2. Hidrologia: bacias e recorte dos pontos

| Grupo | Pontos amostrais | Interpretação |
| --- | --- | --- |
| piranga_carmo | Piranga, Ponte Nova Jusante, Mariana | Formadores Piranga/Carmo, três pontos, não equivalem à chuva média de toda DO1 |
| piracicaba | Nova Era, Mário de Carvalho | Tributário principal, DO2 |
| santo_antonio | Conceição do Mato Dentro, Naque Velho | Cabeceira e jusante; influência de usinas, DO3 |
| corrente_grande | Sabinópolis | Cabeceira aproximada; foz no Doce na divisa Periquito/GV, a montante da régua de GV a confirmar geoespacialmente |
| doce_calha | Cachoeira dos Óculos, Belo Oriente | Amostras da calha principal, sobreposta às bacias dos tributários, NÃO somar como contribuição independente |
| gv_local | Governador Valadares | Diagnóstico de chuva local, NÃO substituir chuva a montante |

Há 11 pontos, 6 grupos, 5 usados como indicadores amostrais a montante e 1 local. Coordenadas históricas de 7 estações SGB 2022 podem estar em datums não-WGS84; 4 centros municipais vieram de respostas de geocodificação Open-Meteo em 18/11/2026. Nenhum está confirmado por interseção com polígonos ottocodificados; a média é aritmética dos pontos, NÃO média espacial por área drenante e NÃO deve ser somada entre grupos.

Fontes adicionais: ANA https://www.gov.br/ana/pt-br/sala-de-situacao/rio-doce/rio-doce-saiba-mais ; IGAM https://portalinfohidro.igam.mg.gov.br/bacias-hidrogr%C3%A1ficas-dos-afluentes-do-rio-doce-do1-a-do6- ; CBH Suaçuí https://cbhsuacui.org.br/a-bacia ; Estudo Corrente Grande https://guanhaesenergia.com.br/wp-content/uploads/2025/01/HBR069-22-FOR-REL001.pdf .

## 3. Fontes meteorológicas: acesso e limitações verificadas

| Fonte | Acesso real em 18/11/2026 | Frequência e uso | Restrição |
| --- | --- | --- | --- |
| Open-Meteo | PASS: 3 GETs HTTPS para 11 pontos, modelos Best Match, GFS e ECMWF IFS, JSON UTC e mm | Série horária, estimativa de chuva anterior 24/72/168h e previsão 6/12/24/48/72h | Gridded forecast/model, NÃO observação de pluviógrafo; free apenas não comercial, CC BY 4.0, atribuição, <10.000 chamadas/dia, 5.000/h, 600/min, sem SLA |
| INMET | PARCIAL documental: dados automáticos horários pelo portal, últimos 90 dias; BDMEP permite exportação anual | Referência observacional e QA da chuva real por estação | Endpoint/chave de API de terceiros não homologados. INMET descreve concessão de chaves; nenhum GET de dado validado neste pacote |
| CEMADEN | PASS documental + GET real Swagger JSON HTTP 200 (PED 2.0.2); teste sem parâmetros de acumulados-recentes devolveu HTTP 400 | Pluviômetros com dados UTC, download por município e período pelo Mapa Interativo; API de acumulados recentes 1,3,6,12,24,48,72,96,120h | Swagger informa header JWT `token` obrigatório e `codibge` em acumulados-recentes. Não há token autorizado e nenhum dado foi coletado pela PED; não inferir unidade/cadência do payload sem amostra |
| CPTEC/INPE | PARCIAL: documentação oficial de produtos gratuitos; GET do endpoint legado dbws.cptec.inpe.br devolveu HTTP 410 | Fonte de comparação de previsão/gráficos após escolher produto quantitativo específico | Sem endpoint operacional e sem grade/timestamp/unidade certificados no pacote; não usar cidade de GV como proxy de cabeceiras |

Links: https://open-meteo.com/en/docs ; https://open-meteo.com/en/terms ; https://portal.inmet.gov.br/servicos/esta%C3%A7%C3%B5es-autom%C3%A1ticas ; https://bdmep.inmet.gov.br/ ; https://www2.cemaden.gov.br/mapainterativo/ ; https://sws.cemaden.gov.br/PED/api/ui/swagger.json ; https://www.gov.br/pt-br/servicos/consultar-previsao-numerica-de-tempo-e-clima-inpe .

## 4. Medições de modelo obtidas, não observação pluviométrica

Consulta iniciada em 18/11/2026 19:48:21 UTC (16:48:21 Brasília). Janela de referência 19:00 UTC. Unidade precipitação mm, intervalo de integração da hora PRECEDENTE, timestamp UTC.

Valores do `best_match`, média ARITMÉTICA dos pontos disponíveis, mm:

| Grupo | passado24h | passado72h | passado7d | prev6h | prev12h | prev24h | prev48h | prev72h | GFS/ECMWF diferença abs prev24h |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Piranga/Carmo | 6.10 | 34.067 | 51.30 | 0.767 | 7.60 | 11.10 | 27.40 | 30.60 | 1.467 |
| Piracicaba | 12.70 | 32.20 | 45.55 | 2.25 | 5.10 | 6.80 | 23.90 | 38.25 | 8.90 |
| Santo Antônio | 6.65 | 21.45 | 36.20 | 3.20 | 10.90 | 12.05 | 28.80 | 41.65 | 4.85 |
| Corrente Grande | 5.90 | 29.80 | 46.40 | 1.20 | 2.50 | 6.60 | 25.30 | 44.70 | 4.30 |
| Doce calha | 3.10 | 18.90 | 25.45 | 3.55 | 6.15 | 7.20 | 27.15 | 41.75 | 6.15 |
| GV local | 6.40 | 16.70 | 24.20 | 4.50 | 9.40 | 15.40 | 81.60 | 92.80 | 7.10 |

Esses acumulados passados vêm de `past_hours` da API de *forecast*: representam retrospectiva meteorológica modelada; **NÃO** chuva medida. A comparação GFS/ECMWF é discordância entre modelos, **NÃO** validação de previsão nem probabilidade hidrológica. Os pontos são temporariamente suficientes para PROTOTIPAGEM, não espacialmente homologados.

## 5. Evidência verificável e código

- `prototype/meteorology/points.v1.json`: ids, grupos, coordenadas, origem, flags geoespaciais.
- `prototype/meteorology/collector.py`: batch em 3 modelos, timeout 12s, 2 tentativas apenas em falhas transitórias, max payload 5MB, UTC/mm estritos, chuva >=0, ausência como null, média bloqueada quando grupo incompleto.
- `prototype/meteorology/tests/test_collector.py`: suíte de unidade, timezone, falhas, ausências, agregações e divergência.
- `prototype/meteorology/evidence/rain_features_rev01.json`: snapshot de pesquisa real, imutável como evidência desta consulta, sem uso em site público.
- Hash SHA256 do snapshot: `D12D7561FB1EDB96C2B30A0458B2B6349B3CAE808C777894FE32EE9950619C33`.
- SHA256 bytes da resposta original de cada modelo:
  - Best Match: `b4c55de495dfb465757e70c2892a327aa756b1770cbcaeea199796db05a13c4b`.
  - GFS: `88c18af58b9ce3c95d71f27780fd8e8caa3eeb78d4ac59380d0c372670054dfd`.
  - ECMWF: `f4aa48d57965c2130402968707ca8dad53298b6c7108029eb60aafdcdb461172`.
- As três respostas brutas foram preservadas localmente em `prototype/meteorology/raw/`, ignorada por Git. O snapshot versionado preserva variáveis e hashes.

Reproduzir em PowerShell na worktree:

```powershell
python -m unittest discover -s prototype/meteorology/tests -v
python prototype/meteorology/collector.py
python -m compileall -q prototype/meteorology
```

Na execução de 18/11/2026: 18/18 testes específicos PASS, 3/3 GET do Open-Meteo com JSON processado; sem validação por pluviógrafo e sem implantação cron.

## 6. Contrato meteorológico para P-G01

Schema `rain_features.v1` em arquivo JSON, campos:
- `status=RESEARCH_ONLY_NO_FLOOD_FORECAST`; `hydrological_forecast_ready=false` obrigatórios nesta fase.
- `fetched_at_utc` é hora de consulta, `reference_hour_utc` é hora truncada usada como corte; `model_run_utc=null` enquanto não houver metadado válido do ciclo de inicialização, nunca inventar hora de emissão.
- `models.{model}.sha256_raw_response`, `points.{point_id}.windows.past_{24,72,168}h` e `forecast_{6,12,24,48,72}h`.
- `sum_mm` individual só com todas as horas não nulas; caso contrário `null` e `valid_hours` / `expected_hours`. `partial_sum_mm` não deve ser publicada como total.
- `groups.{group}.windows.{janela}.sample_mean_mm` só com todos os pontos completos; `valid_points`, `expected_points` e flag `SAMPLE_MEAN_NOT_AREAL`.
- `model_comparison.{group}.forecast_{24,72}h.abs_difference_mm` não é probabilidade nem dispersão calibrada.
- `coordinate_geometry_verified=false`. Nenhuma série de chuva é cota do rio, vazão ou previsão de cheia.

Para observações oficiais futuras, integrar `meteorological_observation.v1` via INMET/CEMADEN: `source`, `station_id`, `observed_at_utc`, `fetched_at_utc`, `precip_mm`, `interval_seconds`, `rain_semantics=incremental|accumulated_window`, `original_timezone`, `quality_flags`, `raw_sha256`. Não misturar acumulado móvel de 24h com pulsos de 1h, não somar janelas sobrepostas, não transportar timezone sem documentação.

### Gates antes do uso hidrológico

1. P-A02: obter polígonos BHO/ANA, espacializar 11 amostras, corrigir datums e confirmar posição foz do Corrente Grande e jusante de GV.
2. P-F01: aferir cobertura por sub-bacia, aumentar densidade nos formadores, definir média ponderada de grade ou Thiessen sobre polígonos, distinguir chuva medida, estimada e prevista.
3. INMET/CEMADEN: amostra real com timestamp, timezone, flags e licença de republicação; construir adaptadores tipados, calcular observação acumulada com proveniência.
4. P-G01 junto a P-E01: alinhar janela de chuva e tempo de resposta, séries de níveis/defluência/solo, ajustar atrasos por evento; validação temporal fora da amostra antes de previsões; jamais inferir causalidade de correlação isolada.
5. P-C01/P-D01: mostrar chuva como estimativa claramente rotulada, não publicar probabilidade de subida/descida, cotas de alerta ou boletim preditivo até gates homologados.

## Aceite

| Critério | Estado | Evidência |
| --- | --- | --- |
| Grupos hidrológicos contribuintes | PARCIAL | Classificação lógica + ponto Corrente Grande; polígonos e datums pendentes |
| Open-Meteo acesso real | PASS | Três JSONs, 11 pontos, hashes e snapshot |
| Intervalos 24/72/7d e 6/12/24/48/72h | PASS técnico de agregação de modelo | 18 testes offline, séries completas |
| INMET | PARCIAL | Documentação oficial, sem dado real novo |
| CEMADEN | PARCIAL | Swagger 200, API exige token; sem dado real novo |
| CPTEC/INPE | HOLD | Endpoint legado 410; produto quantitativo aberto não integrado |
| Confiabilidade observacional/área e model skill | HOLD | Sem pluviômetros, BHO, backtest ou pesos |
| Previsão de nível e probabilidade de cheia | HOLD | Sem hidrologia validada |

**Decisão P-F01:** PARCIAL, aceitável como insumo experimental de pesquisa para P-G01, proibido como resultado de cheia operacional.
