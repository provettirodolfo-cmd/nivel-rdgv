# NIVEL RDGV | P-B01 | Coletor e historico | Handoff REV00
Data: 18/11/2026. Estado de entrega: PARCIAL (coletor e staging PASS offline; ativacao real e publicacao HOLD).

## 1. Cadeia e baseline
- Original preservado: main em c488a7440199fa7d74104246001b19f5c2f630b9, igual a origin/main no inicio.
- Worktree independente: C:\Users\prove\source\repos\nivel-rdgv-P-B01
- Branch de implementacao: feat/p-b01-collector-staging
- Repositorio privado: https://github.com/provettirodolfo-cmd/nivel-rdgv
- Contrato externo: P-A01 REV01, https://docs.google.com/document/d/17ZHo1QtdRE-7ihpdO0uEUx_HDwoDG_3RCF20c3n3BbU/edit
- O contrato P-A01 e candidato de ensaio: sem homologacao de timezone, cm, QC da origem ou licenca de republicacao.
- Nao houve escrita na origem ANA, Cloudflare, envio de e-mail nem alteracao do site publico.

## 2. Arquivos do candidato
- prototype/src/collector.py: source_url, fetch_ana, parse_ana_xml, Contract, Staging, run_once.
- prototype/tests/test_collector.py: suite deterministica, sem trafego real.
- prototype/samples/ana_legacy_public_two_rows.xml: ENVELOPE XML RECONSTRUIDO de valores verdadeiros citados no P-A01, NAO copia da resposta de 51.055 bytes.
- prototype/scripts/build_staging_snapshot.py: replay documental em SQLite; nao chama o endpoint externo.
- prototype/samples/snapshot.v1.evidence.json: resultado readback do replay, nao "nivel atual".
- .gitignore: isolado prototype/data-staging/, db/wal e arquivos privados.

## 3. Regras implementadas
- Origem fixa HTTPS ANA legado, estacao 56850000, no maximo dois dias de janela; timeout 10 segundos, payload maximo 2 MB, ate duas tentativas totais, so 408/429/5xx transitorios; 401/403 interrompem sem retry.
- Retry-After acima de 30 s nao e truncado: adia ate proximo ciclo. Falhas mantem snapshot anterior e indicam upstream indisponivel.
- Reserve de polling em SQLite com transacao e intervalo minimo de 30 min. Nenhum visitante consulta a ANA.
- XML sem DTD/ENTITY; valida identidade, decimal finito, DataHora, valor 0..10000 apenas como dominio defensivo (nao homologacao de cota).
- Campo observado_at_raw e distinto de fetched_at_utc. Sem fuso, observed_at_utc=null. Sem cm homologado, level_cm=null. Raw_nivel fica conservado, com TIMEZONE_UNVERIFIED, UNIT_UNVERIFIED, SOURCE_QC_NOT_EXPOSED, PUBLICATION_HOLD.
- Staging SQLite em WAL, PRIMARY KEY(source,station_code_ana,observed_key), observed_key = RAW:DataHora enquanto nao homologado; depois do gate, UTC para novos registros. Migracao historica precisara gate distinto.
- Duplicata literal = no-op auditado, divergencia = CONFLICT auditado sem sobrescrever, dado nulo nao e gravado como medicao. SHA-256 documenta o payload de cada ingestao (quando fixture, hash e da fixture; nao do HTTP original).
- INSERT com leitura readback, trilha audit imutavel append-only. Reinicio reabre storage, preserva dados, throttle e falhas.
- snapshot.v1: current=null, history=[], mode=unverified_staging, staging_observations em ordenacao por sensor, health.stale=true e publication_allowed=false, sem previsao.
- Nenhuma credencial/token em arquivo, URL parametrizada ou log. Historico bruto preservado localmente em area ignorada pelo Git.

## 4. Evidencia real versus fixture
O P-A01 registrou GET real do ANA ServiceANA (HTTP 200) e duas observacoes da estacao 56850000:
- 18/11/2026 13:15:00, raw Nivel=270.00; ver E05.
- 18/11/2026 15:15:00, raw Nivel=272.00; ver E03.
Header HTTP Date de E04: 18/11/2026 18:38:28 UTC, nao e o horario do sensor.
Neste P-B01 foi usado somente um XML minimizado/reconstruido para replay deterministico. NAO houve nova consulta HTTP e o evento de auditoria e REPLAY_FIXTURE, jamais FETCH_OK.
Ate que ANA valide timezone e unidades, nenhum desses numeros e exibivel como nivel atual certificado.

## 5. Testes, reproduzir
No Windows, em prototype:
- python -m venv .venv
- .\.venv\Scripts\python.exe -m pip install -r requirements.txt
- .\.venv\Scripts\python.exe -m unittest discover -s tests -v
- .\.venv\Scripts\python.exe scripts/build_staging_snapshot.py
- .\.venv\Scripts\python.exe -m compileall -q src scripts

33/33 PASS no ambiente virtual isolado (23 testes P-B01, 10 regressao REV00); compileall PASS.
Hash SHA-256 do snapshot de evidencia: 8D6C5159C2AB9C74CE53B96D7B14EDE197E8E65A94041EA3C9232895E1599117.
Hash SHA-256 da fixture reconstruida: c76390ba94fb70c1978ecd2b478cdd510d85992f72b7559b682f4bcdc71a2e10.
Cobertura: validacao de observacao; nulo; repetida; conflito; retroatividade; fora de ordem; falhas de rede; 403; 429/Retry-After; XML invalido; restart; cache de 30min; readback; dados historicos sem publicacao. Sem teste de carga em Cloudflare/D1; SQLite e somente referencia de staging local.

## 6. Decisao e proximos atos
PASS: parser/adapter isolado, limites, backoff, cache central, normalizacao prudente, audit/SQLite idempotente, readback, snapshot.v1 de ensaio, testes offline.
PARCIAL: integracao com D1/KV/Worker para cron sem PC; limites da origem nao homologados; compatibilidade exata com XML integral (amostra completa indisponivel).
HOLD: ligacao cron real, publicacao de nivel/alerta, reuso do dado, disparo de boletins, qualquer relabel de observed_at_utc ou level_cm como confirmado.
Proximos atos: responsavel dados P-A01 confirmar timezone, unidades, reuso, periodicidade, controle de qualidade e payload integral. P-B02 adaptar storage a D1/KV e manter sem promocao; P-C01 consumir snapshot com a mesma trava. Coordenacao decide gate explicito. Main nao foi alterada.
