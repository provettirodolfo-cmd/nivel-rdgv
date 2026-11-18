# NIVEL RDGV | P-D01 | BOLETINS | HANDOFF REV01
Data: 2026-11-18. Estado: PASS offline / PARCIAL integração / HOLD publicação e envio.

## Cadeia e localização
- Projeto: NIVEL RDGV, Drive Meu Drive/GPT/NIVEL RDGV.
- Repositório privado: https://github.com/provettirodolfo-cmd/nivel-rdgv
- Base main preservada: c488a7440199fa7d74104246001b19f5c2f630b9.
- Worktree: C:\Users\prove\source\repos\nivel-rdgv-P-D01
- Branch: feat/p-d01-bulletins.
- O renderer REV00 src/monitor.py::generate_preview_email permanece preservado.
- Evolução src/bulletin.py usa o MESMO prototype/public/data/latest.json que o dashboard; não há segunda fonte nem consulta hidrológica no e-mail.

## Entregas
- prototype/src/bulletin.py: HTML responsivo; schema, medição/horários, tendência observada, gráfico tabular acessível com 2+ observações, chuva, montante, limiares e previsão sujeitos a gates.
- prototype/src/bulletin_delivery.py: SQLite privado; pendência, opt-in com prova, opt-out, HMAC, reserva idempotente, recibos e rechecagem de consentimento.
- prototype/scripts/build_bulletin.py: CLI offline; gera dois previews sem enviar.
- prototype/tests/test_bulletin.py: 19 testes P-D01; 10 regressões REV00; total 29/29 PASS.
- prototype/boletim_preview.html: referência histórica explicitamente não atual.
- prototype/boletim_staging_preview.html: snapshot P-B01 de staging com valores brutos ocultos.
- Link público só entra com --public-url HTTPS homologada E publicação operacional autorizada; não há URL pública real confirmada.

## Restrições e qualidade
- Operacional requer mode=operational, publication_allowed=true, health.stale=false, quality validada, timezone e nível numérico finito; rejeita dado >120 minutos do snapshot gerado.
- unverified_staging: nunca promove raw_nivel, raw_chuva, fuso/unidade desconhecidos a medição publicável.
- historical_reference: apenas referência histórica relatada, nunca nível atual.
- Gráfico só com 2+ pontos úteis de qualidade correspondente; conflito entre duplicatas bloqueia gráfico. Tabela em HTML legível em clientes sem SVG.
- Probabilidades apenas se status=validated, probabilities_homologated=true, model_version e validation_evidence presentes.
- Limiares só com verified=true, validity_homologated=true, source_document, datas de vigência válidas e valores consistentes. SAAE, Defesa Civil e cota residencial sempre A CALIBRAR.
- Sem consultas SACE/ANA por destinatário e sem endereços pessoais, tokens ou segredos em Git.
- P-B01 em 18/11/2026: TIMEZONE_UNVERIFIED / UNIT_UNVERIFIED / SOURCE_QC_NOT_EXPOSED / PUBLICATION_HOLD, portanto sem medição atual.

## Cadastro e transporte
- Cadastro já existente no Drive privado: NIVEL RDGV/privado/destinatarios.json, 2 destinatários, opt_in_pendente_de_confirmacao=true e send_enabled=false. Preservado; NÃO copiado ao Git.
- Ledger em SQLite privado sob pasta private/ ignorada no Git; produção dependerá de adaptação para D1 privado com Worker autenticado.
- Cadastro pendente não autoriza envio. Exigir prova auditável de consentimento, horário e ativação explícita. Opt-out bloqueia novas reservas e também bloqueia uma reserva anterior na rechecagem.
- Dedup: SHA-256 do snapshot e HMAC do destinatário; chave única (recipient_id, bulletin_hash), transação atômica BEGIN IMMEDIATE. Tentativa incerta não dispara reenvio sem readback.
- Recibo SIMULATED significa somente ensaio offline, nunca SENT.
- Transporte candidato: HTTPS autenticado (Brevo/Mailjet/Resend ou outro provedor gratuito após homologação), segredo Cloudflare, remetente/domínio verificados, cotas medidas, supressão e opt-out autenticado. NÃO presumir SMTP TCP no Worker.
- Falha/timeout: HOLD de tentativa incerta, conciliação por recibo do provedor, backoff/limite de quotas; sem reenvio cego.
- Endpoint real de cancelamento tokenizado, com proteção contra terceiros e readback, é gate da etapa de transporte e não está publicado.

## Comandos de reprodução PowerShell
Set-Location 'C:\Users\prove\source\repos\nivel-rdgv-P-D01\prototype'
$py='C:\Users\prove\source\repos\nivel-rdgv\prototype\.venv\Scripts\python.exe'
& $py -m unittest discover -s tests -v
& $py -m compileall -q src scripts
& $py scripts\build_bulletin.py
& $py scripts\build_bulletin.py --snapshot 'C:\Users\prove\source\repos\nivel-rdgv-P-B01\prototype\samples\snapshot.v1.evidence.json' --output 'boletim_staging_preview.html'

## Evidências
- 29/29 PASS, compileall PASS. Envio real: 0.
- Preview histórico SHA256 078FA8C258C6D5A3D165D534BC7C2BCE8C70AE7955DE20A689CF0D662DF069F3.
- Preview staging SHA256 B0635D6F0D5FE948D1EF946AECB2717FDB312AA97C5BF83883EE292D7FCC0C9C.
- Snapshot site SHA256 f3293cbff18d8f3547d9d3612a53b37b9afc37af857976f438c392aeeaf0c958.
- Snapshot staging SHA256 eb679bdb983d88c82383a069ecf03fffdd67f72ce10b7d593b8bcbd41f054e2f.
- Ensaio P-B01: STAGING_HAS_RAW_LEVEL=False, STAGING_HAS_GRAPH=False, STAGING_HAS_NOTICE=True, STAGING_HAS_SOURCE=True.

## Classificação e próximos gates
PASS: renderização HTML com snapshot único; supressões hidrológicas; histórico/gráfico; ledger, opt-out, dedup, readback offline, regressões.
PARCIAL: transporte HTTPS, persistência D1, unsubscribe público, HTML em clientes reais, URL real, novo contrato de snapshot após P-B01.
HOLD: envio real, disparo automático, nível corrente e percentuais até homologações P-A01/P-B01/P-C01/P-A03 e autorização da coordenação.
Próximo ato: homologar unidade/fuso/reuso com P-A01; concluir snapshot público com P-B01/P-C01; homologar canal gratuito HTTPS com P-A03; validar opt-in real e apenas então realizar envio único controlado.
