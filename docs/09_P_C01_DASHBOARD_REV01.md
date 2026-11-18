# NIVEL RDGV | P-C01 | Dashboard REV01 | Handoff
Data: 18/11/2026. Estado: CANDIDATO / PARCIAL, não publicado.

## Baseline e isolamento
- Repositório: `provettirodolfo-cmd/nivel-rdgv` (privado).
- Baseline preservada: `main` em `c488a7440199fa7d74104246001b19f5c2f630b9`.
- Worktree isolada: `C:\Users\prove\source\repos\nivel-rdgv-P-C01`.
- Branch: `feat/p-c01-dashboard-snapshotv1`.
- Referências: protótipo REV00, arquitetura `docs/01_ARQUITETURA.md`, contrato P-A01 REV01 e handoff P-B01 REV00.
- Não fundiu a branch P-B01 nem alterou `main`, cron, produção, origens ou configuração de boletins.

## Arquivos novos e alterados
- `prototype/public/index.html`: layout, navegação por teclado, aviso demonstrativo fixo, seleção de períodos, tabela e ressalvas.
- `prototype/public/dashboard.css`: contraste, legibilidade, focos visíveis, breakpoints 320–1440 px.
- `prototype/public/dashboard-core.js`: validação exclusiva de `monitor-rio-doce.snapshot.v1`, qualidade, frescor, lacunas e vigência.
- `prototype/public/app.js`: leitura única de `data/latest.json`, visualização SVG, tabela espelho e falha segura.
- `prototype/tests/dashboard-core.test.cjs`: 22 testes determinísticos.
- `prototype/tests/browser-smoke.cjs`: 19 cenários no Edge headless com Puppeteer API; fixture in-memory, nenhum dado fake no snapshot público.
- `prototype/tests/evidence/`: screenshots reais da interface e `P-C01_BROWSER_EVIDENCE.json`.

## Regras de visualização
1. **Origem única pública:** `prototype/public/data/latest.json` no contrato `monitor-rio-doce.snapshot.v1`. Nenhum visitante chama ANA/SACE diretamente.
2. **Nível atual:** exige `publication_allowed === true`, `mode=operational`, `health.stale=false`, qualidade validada, estação 56850000, `level_cm` finito, origem e tempos UTC identificados, `health.last_success_at`, coleta posterior ao sensor e envelhecimento máximo de 60 min. O banner de demonstração é preservado nesta revisão independentemente dos testes.
3. **Histórico:** apenas linhas com `quality=validated|VALIDATED|verified|historical_verified`, origem, estação, unidades em cm e hora UTC válida. Registros conflitantes no mesmo timestamp são rejeitados, duplicatas idênticas colapsam; linhas fora de ordem são ordenadas; não ligar trechos separados por mais de duas horas. Menos de dois horários válidos = nenhum SVG com curva.
4. **Janela:** botões 24 h, 48 h, 7 dias e 30 dias, calculados a partir do relógio do navegador; tabela textual com hora de Brasília, centímetros, fonte e qualidade.
5. **Limiar SGB:** bloqueado enquanto não houver `verified=true`, `validity_status=homologated`, `verified_at`, `valid_from`, `valid_until`, `source` e três cotas coerentes; data de vigência deve incluir o instante presente.
6. **SAAE / Defesa Civil / residência:** sempre `A CALIBRAR` até revisão arquitetural. Sem cálculo de equivalência, distância a residência ou classificação operacional.
7. **Previsão:** `Em validação` e nenhuma probabilidade não homologada; referência histórica explicitamente não equivale a nível atual.
8. **Erros:** arquivo ausente, HTTP 503, JSON inválido ou schema v2 = indisponibilidade sem reter valor que poderia ser confundido com atual.

## Comandos executados
Na pasta `prototype`:
```powershell
node --check public/dashboard-core.js
node --check public/app.js
node --test tests/dashboard-core.test.cjs
& 'C:\Users\prove\source\repos\nivel-rdgv\prototype\.venv\Scripts\python.exe' -m unittest discover -s tests -v
$env:RDGV_PUPPETEER_MODULE='C:\Users\prove\AppData\Local\npm-cache\_npx\4b4c857f6efdfb61\node_modules\puppeteer\lib\puppeteer\puppeteer.js'
node tests/browser-smoke.cjs
```
Python do sistema sem `tzdata` falhou por dependência pré-existente; a execução com o ambiente virtual do projeto obteve todos os testes PASS sem modificar o sistema.

## Testes e evidência
- `node --check`: 2/2 PASS.
- Contrato e lógica: 22/22 PASS, inclusive stale, absent/null, duplicidade, fora de ordem, schema incompatível, conflitos e janelas.
- Regressão Python REV00: 10/10 PASS no venv original.
- Edge headless: 19/19 PASS, incluindo desktop, 390 px, 320 px, teclado/link skip, `aria-live`, tabela, seletor, JSON truncado, v2, HTTP 503, SVG com fixture e staging P-B01.
- Screenshots: `P-C01_demo_desktop_1440.png`, `P-C01_demo_mobile_390.png`, `P-C01_falha_json.png`, `P-C01_fixture_curva_sintetica.png`.
- **A curva capturada usa fixture sintética de teste**, com faixa vermelha de aviso; não são valores do Rio Doce nem representam coleta publicada. As capturas desktop e mobile usam o arquivo público REV00, com só uma leitura histórica reportada.

## Gates para publicar
- [ ] P-A01 concluir homologação de timezone, centímetros, qualidade, termos de republicação e periodicidade.
- [ ] P-B01/P-B02 produzir `snapshot.v1` público aprovado, sem `staging_observations` privados, com `publication_allowed` e status de frescor auditáveis; validar em integração.
- [ ] Aprovar quotas e deploy Cloudflare / domínio, sem consulta ANA/SACE por visitante.
- [ ] Confirmar fontes e vigência dos limiares, ou mantê-los ocultos.
- [ ] Fazer rodada manual com leitor de tela real (NVDA/VoiceOver), leitores por teclado, Safari/iOS e auditoria WCAG automatizada, ainda não homologadas.
- [ ] Verificar com P-A02 conteúdo dos modelos 24h, sem promover inferência hidrológica a alerta.
- [ ] Coordenador autorizar release, rollback e publicação pública.

**Parecer:** Interface candidato PASS em ensaio offline, homologação completa PARCIAL, PUBLICAÇÃO HOLD.
