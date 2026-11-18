# NIVEL RDGV | P-B01 | G1 REV02 | Handoff staging e replay integral

Data: 18/11/2026 | Prioridade P0 | Resultado: PASS staging offline, HOLD publicacao.
Autoridade: P-A01.G1.v2, parecer https://docs.google.com/document/d/12TV6bnLlZfw0F5PK1GbLLZ6XcojVxsp36NKBgum54hA/edit
Pasta da captura: https://drive.google.com/drive/folders/1IGRkJ9jpkGFOxeNabgyiXhCnKNZFbCzS
PR existente: https://github.com/provettirodolfo-cmd/nivel-rdgv/pull/2, draft, sem merge.

## 1. Baseline preservada
Worktree: C:\Users\prove\source\repos\nivel-rdgv-P-B01
Branch: feat/p-b01-collector-staging
HEAD de partida: 4e673916e140d7cccc5425fa8900c9a78963d03b
main: c488a7440199fa7d74104246001b19f5c2f630b9, preservada.
O banco anterior p-b01.sqlite3 e o codigo REV00/REV01 continuam intactos. Nova base g1_v2.sqlite3 usa tabelas g1_v2_* separadas.

## 2. Prova de captura
Original G:\Meu Drive\GPT\NIVEL RDGV\evidencias\P-A01_REV02\ana_56850000_20261117_18_integral.xml
URL Drive https://drive.google.com/file/d/1wT9TV_xYECzZvvpovBVkOWe4sKg-S3Sr/view
Corpo HTTP original 53591 bytes, SHA-256 F0CEB068D36BF462AD1D6A9111D554BD5547EE416649E9D71274C91391397687, igual no original/copia local/readback.
Manifesto SHA-256 C46A3C8F0DCDF53C7CEE1B38C45039B2DF129F887E8B6416E6EB9FDF8DDC4712.
GET, HTTP 200, Content-Type text/xml; charset=utf-8, Date header Wed, 18 Nov 2026 20:45:28 GMT.
Request client start 2026-11-18T20:45:04.1558477Z; end 2026-11-18T20:45:07.5821329Z.
fetched_at_utc = end do cliente, nao DataHora do sensor nem Date HTTP.
166/166 observacoes originais, estacao 56850000, ordem descendente, sem duplicatas no corpo.
Primeira no XML: 2026-11-18 17:15:00, Nivel bruto 271.00. Historica 13:15, Nivel bruto 270.00. Nao homologadas para nivel atual.
Nenhuma consulta de rede foi executada nesta rodada. Nao commitamos XML bruto no GitHub (politica de reuso ainda pendente).

## 3. Implementacao delta v2
src/replay_g1_v2.py, scripts/replay_g1_v2.py, tests/test_g1_v2_replay.py e samples/snapshot.v1.g1v2.json.
Preservados metadados de origem, URL da requisicao, metodo/status, cabecalhos documentados, horario do cliente com 7 casas decimais e raw_http_sha256; copia privada do corpo integral em data-staging/raw.
Staging SQLite WAL com chave (source_id,station_code_ana,observed_at_raw,variable) e hash por valor.
Tres variaveis por observacao: level, flow, rain. 166 observacoes = 498 linhas.
Duplicata identica: no-op auditado; divergente: CONFLICT auditado sem sobrescrever; escrita em transacao e readback de hash/bytes/flags.
Contrato obrigatorio: observed_timezone=null, observed_at_utc=null, level_cm=null, source_quality_status=null, stale=true, publication_allowed=false.
Flags: TIMEZONE_UNVERIFIED, UNIT_UNVERIFIED, QC_NOT_EXPOSED, SOURCE_LEGACY_EOL, PUBLICATION_HOLD.
snapshot.v1: mode=unverified_staging, current=null, history=[], forecast.probabilities=null, nenhuma curva ou alerta operacional; source SACE para verificacao humana.

## 4. Testes e comandos
Diretorio: C:\Users\prove\source\repos\nivel-rdgv-P-B01\prototype
.\.venv\Scripts\python.exe -m unittest discover -s tests -q
.\.venv\Scripts\python.exe scripts\replay_g1_v2.py --xml "G:\Meu Drive\GPT\NIVEL RDGV\evidencias\P-A01_REV02\ana_56850000_20261117_18_integral.xml" --manifest "G:\Meu Drive\GPT\NIVEL RDGV\evidencias\P-A01_REV02\capture_manifest.json"
.\.venv\Scripts\python.exe -m compileall -q src scripts
44/44 PASS (33 regressao preexistente e 11 delta com XML integral); compilacao Python PASS.
Replay 1: 166 registros, 498 insercoes, zero conflitos; readback hash correto e 0 violacoes de gate.
Replay 2: 0 insercoes, 498 duplicatas, zero conflitos. Idempotencia comprovada no mesmo storage.
Teste divergencia: 1 conflito auditado, original mantido. Falha de rede/Auth: dados persistidos, stale=true e upstream_available=false.
Reinicio: SQLite reaberto, 498 linhas e corpo bruto com mesmo SHA. Manifesto/XML adulterados: falha antes da gravacao.
Hash SHA-256 snapshot seguro: 1AB1E1C02035806BEED4768C64F47033F73C94F3291F3F615928214BA610D387.
Hash SHA-256 evidence JSON privado: 9F0A1587F79A845286BE105ECF3C043AEC0C9E2705846660388D7AFB5D5FA336.
Caminhos locais privados (ignorados pelo Git): prototype/data-staging/g1_v2.sqlite3, raw, g1_v2_replay_evidence.json.

## 5. Aceite e dependencias
PASS, integracao tecnica B01 offline com bytes reais, proveniencia, integridade, audit, staging e snapshot seguro.
PARCIAL, cadeia operacional: falta D1/KV/Worker integrado e ensaio REST autorizado.
HOLD, publicacao/cron legado/emails reais: termo de reuso, periodicidade, fuso DataHora, unidade Nivel, QC e ciclo de vida do legado nao homologados.
HOLD, nao inferir relacao SAAE/Defesa Civil, cota residencial, limiares, risco ou probabilidades.
Proximo ato P-B02: consumir armazenamento e contrato v2 em ensaio isolado D1/KV sem publicar current. P-A01: obter credenciamento da ANA para HidroWebService, GET real da estacao 56850000, confirmar hora/unidades/QC/quotas/licenca. Coordenacao decide liberacao apos provas end-to-end.
