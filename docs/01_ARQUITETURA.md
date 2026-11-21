# 01 | ARQUITETURA | NIVEL RDGV | ADENDO REV01 | 20/11/2026

**DECISÃO SUPERVENIENTE DE RODS, VIGENTE.** O armazenamento integral oficial do produto é o Google Drive institucional `Meu Drive/GPT/NIVEL RDGV`, contendo medições, evidências brutas, revisões oficiais, versões e proveniência. O Cloudflare D1 é apenas espelho operacional reduzido do site, com publicações/estações e janelas 24h, 48h, 7d e 30d. A passagem mestre Drive → D1 deve ser incremental, idempotente e reversível. O modelo candidato REV00 abaixo que chama D1 de banco de histórico integral fica superado **somente nesse componente**.

A coleta SGB/SACE permanece a cada 15 minutos pelo serviço cloud, sem dependência de computador pessoal, com custo financeiro zero. Nunca perder último valor válido, não apagar histórico enquanto o Drive não restaurar integralmente, e jamais versionar segredo. OAuth Google renovável ainda está **NOT_CONFIGURED** no Worker, por isso o mestre completo é hoje bootstrap + incremento manual verificáveis, e não uma sincronização cloud já ativa. O hotfix de redução de gravações está publicado no Worker `7a72de1c-bdf0-48c0-aa6c-0babbdc38e68`; não confundir deploy do hotfix com migração completa. Fontes e provas: `docs/P2_DRIVE_MASTER_BOOTSTRAP_RUNBOOK_REV01.md`; https://drive.google.com/drive/folders/1J1Y6nzy53y1FBttHjB9LGKxuOujvLNWs e https://drive.google.com/drive/folders/1QRME0hmBzu7CUvpcJDKYD393P7GIx313. Preservar os demais componentes e limites desta arquitetura.

---

# 01 | ARQUITETURA | NIVEL RDGV | REV00

Data: 18/11/2026. Status: arquitetura candidata, não homologada para produção.

## Missão e condições de contorno

Site público sem login, boletins opt-in, uma única fonte de dados processados, custo financeiro zero, disponibilidade independente do computador pessoal, dados originais rastreáveis e previsões somente após calibração. A qualidade hidrológica prevalece sobre velocidade de publicação. Separação entre **observado**, **previsto** e **posteriormente verificado**.

## Diagrama lógico

```mermaid
flowchart LR
  S[SGB/SACE + ANA] --> C[Coletor confiável e limitado]
  M[INMET / CPTEC / Open-Meteo / CEMADEN] --> C
  C --> V[Validação: fonte, unidade, horário, duplicidade]
  V --> H[(Histórico D1)]
  H --> T[Tendências e modelos versionados]
  T --> P[Snapshot público com procedência e TTL]
  P --> W[Cloudflare Pages: dashboard]
  P --> E[Boletim HTML: mesmo snapshot]
  E --> SMTP[Distribuição autenticada e opt-in]
  A[Alertas oficiais] --> P
```

## Decisão candidata por componente

- **GitHub público:** código, PRs, revisão, testes e releases. GitHub Actions dedicado a build/test/deploy, **não adotado como cron genérico de operação** devido a limitações dos Termos.
- **Cloudflare Pages Free:** interface estática em HTML/CSS/JS acessível a visitantes; dados lidos de snapshot público, sem consultas SACE por visitante.
- **Cloudflare Worker Free + Cron Trigger:** coleta moderada a cada 15 minutos (sujeita à disponibilidade, latência, quota e validação do endpoint), marcação de dados antigos e geração de snapshot de leitura. 10 ms de CPU free por execução na documentação consultada em 18/11/2026: coletor deve ser leve.
- **Cloudflare D1 Free:** histórico de observações, previsões, logs agregados e snapshots; chaves únicas por estação+horário+fonte, consultas indexadas. Limites diários precisam ser monitorados.
- **Cloudflare KV opcional:** cache do último snapshot, sujeito a cotas e consistência eventual; não obrigatório no primeiro deploy.
- **Python offline/CI:** ETL, validação, visualização, backtesting e desenvolvimento do motor de previsão; eventual execução online exige decisão adicional compatível com o plano gratuito.
- **SMTP:** módulo desacoplado e secreto, com volume/limites e opt-in. **Não** pressupor que Cloudflare Worker execute SMTP TCP diretamente; validar solução de envio gratuita adequada (por exemplo serviço HTTPS legítimo e de quota comprovada) antes da implantação.

## Canais e contrato de dados proposto

Um único JSON público `snapshot.v1` gerado a partir do histórico validado:

```json
{
  "schema": "monitor-rio-doce.snapshot.v1",
  "generated_at": "2026-11-18T16:15:00-03:00",
  "mode": "operational|historical_reference",
  "source": {"name": "SGB/SACE", "url": "https://sace.sgb.gov.br/doce/"},
  "current": null,
  "history": [],
  "thresholds": {"verified": false, "attention_cm": 300, "alert_cm": 320, "flood_cm": 360},
  "forecast": {"status": "not_validated", "horizons": {}},
  "reference_conversion": {"status": "A CALIBRAR"},
  "health": {"collector": "not_integrated", "last_success_at": null}
}
```

`current` só pode ser preenchido por coleta operacional real, com carimbo de leitura do **sensor** e de coleta, fonte, fuso, validade e status de qualidade. Datas antigas nunca são promovidas a nível atual. Limiares oficiais são versionados com evidência de vigência. Sem `thresholds.verified=true`, classificação operacional e distância a cotas bloqueadas. Cota residencial 5,30 m sem referencial não é comparável com a régua SGB.

## Modelo de persistência mínimo

- `stations(station_code PK, name, river, latitude, longitude, topology_verified_at, upstream_of_gv, source)`.
- `observations(station_code, observed_at_utc, level_cm, source, quality, ingested_at_utc, UNIQUE(station_code, observed_at_utc, source))`.
- `rainfall(station_id, observed_at_utc, accumulated_mm, window_hours, source)`.
- `forecasts(model_version, produced_at_utc, horizon_hours, target_at_utc, predicted_cm, lower_cm, upper_cm, validation_status)`.
- `alerts(source, reference, issued_at_utc, severity, content_hash)`.
- `email_delivery(hash, recipient_hash, status, attempted_at_utc)` restrito e privado, nunca disponibilizado na API pública.

## Regras de segurança / falha

Dados ausentes ou antigos -> interface mostra `INDISPONÍVEL` e última medição com hora explícita. Não extrapolar estado atual; sem previsão validada, mostrar `PREVISÃO AINDA NÃO DISPONÍVEL`. Armazenar UTC; exibir horário local de Minas Gerais em `America/Sao_Paulo`. Sem credenciais ou e-mails pessoais em commit, snapshot, logs públicos ou dashboard. Rate-limit de consultas oficiais e cache. Alertas próprios separados de avisos da Defesa Civil/SGB, nunca comandar evacuação. Respeitar direitos de uso dos dados.

## Arquitetura evolutiva

M0: importar leitura histórica offline e testar layout. M1: conexão hidrológica e histórico; M2: dashboard ativo. M3: boletins com confirmação real de envio; M4: rede multestações, chuva e propagação; M5: backtesting/validação, probabilidades condicionadas, expansão comunitária.

## Portões ainda não encerrados

G1 SACE: demonstrar endpoint/termos e parsing; alternativa ANA oficial quando necessário. G2 meteorologia: confirmar contrato e timezone. G3 infraestrutura: teste completo de quotas gratuitas. G4 SMTP: provedor seguro, privacidade, opt-out. G5 hidrologia: baseline oficial e validação temporal. G6 publicação pública: monitorização e qualidade.

Referências: `06_INVESTIGACAO_FONTES.md`.
