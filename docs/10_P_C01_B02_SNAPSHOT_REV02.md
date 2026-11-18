# NIVEL RDGV | P-C01 | SNAPSHOT SEGURO P-B02 | HANDOFF REV02

**Data:** 18/11/2026. **Execução:** CHAT normal no ENG-DIG-AVELL. **Estado:** PASS em ensaio offline; PARCIAL em acessibilidade manual; HOLD em publicação operacional. **Sem deploy, cron, nível atual publicado ou boletim enviado.**

## 1. Identidade e conservação
- Repositório oficial: `provettirodolfo-cmd/nivel-rdgv` (privado).
- Frente: `feat/p-c01-dashboard-snapshotv1`; worktree `C:\Users\prove\source\repos\nivel-rdgv-P-C01`.
- HEAD anterior P-C01: `a673d026609ba237852fafac219474c407e34750`, worktree limpa antes das alterações.
- Main preservada: `c488a7440199fa7d74104246001b19f5c2f630b9`.
- P-B02 preservado: `feat/p-b02-d1-worker-ensaio`, `e3fd8cef05397f898944a1c1b8d400db51efdaac`.
- Fontes: [handoff P-B02 REV00](https://docs.google.com/document/d/14YPR7dQPaG2EkgVCTojN-BDBcQp0_6xd_Qz2FG15eJ4/edit), [PR #4 draft](https://github.com/provettirodolfo-cmd/nivel-rdgv/pull/4), [P-A01.G1.v2](https://docs.google.com/document/d/12TV6bnLlZfw0F5PK1GbLLZ6XcojVxsp36NKBgum54hA/edit), [snapshot original](https://github.com/provettirodolfo-cmd/nivel-rdgv/blob/e3fd8cef05397f898944a1c1b8d400db51efdaac/backend-d1/snapshot.v1.json).
- Integração **por cópia fiel offline**, sem link operacional com Worker e sem consumo de endpoint ANA/SACE.

## 2. Snapshot e identidade criptográfica
- Origem em ensaio: `C:\Users\prove\source\repos\nivel-rdgv-P-B02\backend-d1\snapshot.v1.json`.
- Único arquivo consumido pela interface: `prototype/public/data/snapshot.v1.json`.
- SHA-256 **igual na origem e na cópia:** `98D2BA6588470058D29503D8EA352A5C355EE4CA8588E6D1531DD8A2C251F5E7`.
- Corpo: `schema=monitor-rio-doce.snapshot.v1`; `contract=P-A01.G1.v2`; `station.code=56850000`; `generated_at=2026-11-18T23:27:34Z`.
- Resultado versionado: `mode=unverified_staging`, `current=null`, `history=[]`, `historical_reference=null`, `health.stale=true`, `stale=true`, `publication_allowed=false`, `forecast.status=not_validated`, `forecast.probabilities=null`.
- `generated_at` é **geração do snapshot**, jamais horário da leitura do sensor. `observed_at_utc`, `last_fetched_at_utc` e `health.last_success_at_utc` estão nulos no arquivo original.
- O `prototype/public/data/latest.json` da REV00 foi retirado desta branch. O gerador `build_demo.py` passou a produzir `samples/snapshot.rev00.demo.json` fora do diretório público, evitando substituição acidental do dado B02.

## 3. Código e regras novas
- `prototype/public/dashboard-core.js`: valida schema, contrato P-A01.G1.v2, estação, geração, fonte, tipos de `stale/publication_allowed`, integridade de `history`, `forecast`, `health`, campos anuláveis e `last_success_at_utc`. Falha fechada.
- `prototype/public/app.js`: lê apenas `data/snapshot.v1.json`; apresenta estado `ENSAIO P-B02: publicação em HOLD`; mantém banner fixo, consulta ao SACE só como link de navegação humana e nenhuma chamada externa automática.
- `current` apenas com `publication_allowed=true`, `mode=operational`, `stale=false`, `health.stale=false`, ausência de `PUBLICATION_HOLD` e flags de staging incompatíveis, qualidade validada, origem, estação e relógios de sensor/coleta; frescor máximo 60 min.
- `history` somente com gate de publicação aprovado, medições válidas de identidade e qualidade; duas medições em horas distintas para desenhar SVG; lacunas >2 h não conectadas; tabela espelha cada ponto.
- `historical_reference` não exibida enquanto publicação estiver em HOLD; previsão indisponível e experimental sempre rotulada como não operacional; nenhuma probabilidade exibida.
- SGB, SAAE, Defesa Civil e cota residencial: limiares sem vigência homologada ocultos; equivalências continuam `A CALIBRAR`. Nunca sugerir distância residencial.
- `prototype/public/index.html`: previsão rotulada indisponível no estado inicial. Estilos, navegação por teclado, contraste, seleção 24/48 h, 7/30 dias e tabelas herdados de P-C01 REV01.

## 4. Resultados reproduzidos
- `node --check`: arquivos `dashboard-core.js`, `app.js`, `browser-b02-hold.cjs` com sintaxe PASS.
- `node --test tests/dashboard-core.test.cjs tests/b02-snapshot.test.cjs`: **43/43 PASS** (22 anteriores + 21 novos).
- `python -m unittest discover -s tests -q` no venv existente: **10/10 PASS**.
- `node tests/browser-b02-hold.cjs`: **35/35 PASS**, Edge headless/Puppeteer API (sem Playwright CLI): snapshot B02 real em HOLD, 1440/390/320 px, árvore de acessibilidade via CDP, teclado, leitor estrutural, formulário de períodos, 404/JSON inválido/schema v2/503, stale, 0/1/2 pontos e tabela. Fixtures de níveis ficam somente em memória, nunca no arquivo público.
- `node tests/browser-smoke.cjs`: **19/19 PASS**, regressão da versão anterior agora sobre o snapshot B02.
- **Total de cenários automatizados executados: 107/107 PASS**, mais 3 checks de sintaxe PASS. Isso não constitui teste manual com NVDA/VoiceOver real nem aceite hidrológico.

### Comandos usados, PowerShell (ENG-DIG-AVELL)
```powershell
cd C:\Users\prove\source\repos\nivel-rdgv-P-C01\prototype
node --check public/dashboard-core.js
node --check public/app.js
node --check tests/browser-b02-hold.cjs
node --test tests/dashboard-core.test.cjs tests/b02-snapshot.test.cjs
& 'C:\Users\prove\source\repos\nivel-rdgv\prototype\.venv\Scripts\python.exe' -m unittest discover -s tests -q
$env:RDGV_PUPPETEER_MODULE='C:\Users\prove\AppData\Local\npm-cache\_npx\4b4c857f6efdfb61\node_modules\puppeteer\lib\puppeteer\puppeteer.js'
node tests/browser-b02-hold.cjs
node tests/browser-smoke.cjs
```
O caminho Puppeteer acima é o módulo local instalado no dispositivo de teste. Para outra máquina, fornecer caminho equivalente em `RDGV_PUPPETEER_MODULE`; não se deve assumir dependência global. Não é necessário acesso à internet para as suítes depois de preparado o ambiente.

## 5. Capturas e trilha de teste
Todos em `prototype/tests/evidence/` e versionados nesta branch:
- `P-C01_B02_REV02_HOLD_desktop.png` (real, 1440 px).
- `P-C01_B02_REV02_HOLD_mobile390.png` (real, 390 px; 320 px verificado sem overflow).
- `P-C01_B02_REV02_HOLD_sem_snapshot.png` (HTTP 404).
- `P-C01_B02_REV02_FIXTURE_2PONTOS.png` (curva apenas de **fixture sintética**, com faixa vermelha explicativa, não representa Rio Doce).
- `P-C01_B02_REV02_BROWSER_RESULTS.json` (35 cenários, execução e status).
- `P-C01_B02_REV02_AX_SUMMARY.json` (árvore de acessibilidade: main/table/controles; **não é teste NVDA real**).
- As quatro capturas de regressão REV01 também foram renovadas usando o snapshot B02. Sem leitura pública de ANA e sem alteração em produção.

## 6. Matriz de decisão
| Requisito | Parecer |
| --- | --- |
| Contrato P-B02, cópia offline idêntica | PASS |
| Estado HOLD em desktop/mobile, ausência de curva e histórico | PASS |
| Erros de JSON, HTTP, schema, stale e timezone | PASS |
| Seletor de janela, tabela, keyboard e árvore AX | PASS |
| Teste manual NVDA/VoiceOver e Safari/iOS | PARCIAL, ainda não realizado |
| Backend D1/Worker real no domínio e snapshot homologado | HOLD, não ativado |
| Fonte ANA REST autenticada, relógios, unidade, QC, reuso | HOLD, depende P-A01 |
| Limiares oficiais, referencial residencial e previsão | HOLD |
| Deploy, cron produtivo, boletins reais, merge em main | NÃO EXECUTADOS, proibidos neste mandato |

### Bloqueios residuais e critério de promoção
**Não promover esta branch nem remover aviso de demonstração** sem novo aceite formal, conferência de relógios/unidade/QC/reuso e snapshot público de fonte autorizada. Plano A admite levantamento manual oficial com evidência e aprovação; Plano B, ANA REST, aguarda retorno do credenciamento. Os dois permanecem independentes da prontidão do layout.

## 7. Prompt condicionado de desbloqueio, somente após retorno oficial ANA
**Projeto:** NIVEL RDGV. **Destino:** `MONITOR RIO DOCE GV | P-A01 | EXTRACAO OFICIAL | CHAT NORMAL` (existente). **Quando:** apenas após resposta ANA ou credenciamento REST; não reenviar agora.

```text
NIVEL RDGV | P-A01 | FECHAR G1 APÓS RESPOSTA ANA | CHAT NORMAL
PROJETO: NIVEL RDGV
DESTINO: MONITOR RIO DOCE GV | P-A01 | EXTRACAO OFICIAL | CHAT NORMAL
MOMENTO: somente após retorno oficial ANA sobre credenciamento, termos, relógio, unidade e QC.
OBJETIVO: avaliar autorização e homologação da fonte, sem promover dados por inferência.
FONTES: P-A01.G1.v2, documentos ANA recebidos por canal privado, P-B02 REV00, P-C01 REV02.
LIMITES: sem expor tokens, CPF, senha ou dados pessoais em Git/Drive público; sem cron legado, boletins, deploy ou alteração de main.
1. Registre teor e validade da resposta formal da ANA, sem reproduzir credenciais. Separe garantia documental de hipótese.
2. Se acesso REST foi autorizado, teste uma única consulta autenticada da estação 56850000 em ensaio, com hora física, atualização, unidade, QC e proveniência, preservando payload privado e hash. Não reutilize credenciais em logs.
3. Concilie os campos e a licença de republicação no P-A01.G1.v2; classifique o que continua não comprovado. Não forçar valor operacional se algum gate falhar.
4. Encaminhe somente contrato homologável e evidência suficiente a P-B02 para ensaio de novo snapshot, com readback e publicação ainda desabilitada até novo aceite.
5. Publique parecer PASS/PARCIAL/HOLD e o próximo prompt completo, com destino exato e momento de envio. Não acione deploy, cron ou boletins.
CRITÉRIO: parecer formal auditável e decisão explícita sobre fonte; nenhum dado publicado sem autorização.
```

## 8. PRÓXIMO PROMPT PRINCIPAL, pronto para enviar
**Projeto:** NIVEL RDGV. **Destino:** novo CHAT normal `NIVEL RDGV | P-V01 | ACEITE INDEPENDENTE P-C01 E P-B02 | CHAT NORMAL`. **Quando:** imediatamente após o commit candidato P-C01 REV02 e a publicação deste handoff; não depende de resposta ANA.

```text
NIVEL RDGV | P-V01 | ACEITE INDEPENDENTE P-C01 E P-B02 | CHAT NORMAL
PROJETO: NIVEL RDGV
DESTINO: NIVEL RDGV | P-V01 | ACEITE INDEPENDENTE P-C01 E P-B02 | CHAT NORMAL
ENVIO: imediatamente após o commit candidato do P-C01 REV02; independente da resposta ANA.
PRIORIDADE: verificar a segurança da integração offline sem atrasar as frentes independentes.
OBJETIVO: auditar o dashboard P-C01 sobre o snapshot P-B02 e decidir somente a aptidão para ENSAIO, sem promoção operacional.
FONTES: P-C01 REV02 (docs/10_P_C01_B02_SNAPSHOT_REV02.md e branch feat/p-c01-dashboard-snapshotv1), P-B02 REV00, PR #4, snapshot e3fd8cef, P-A01.G1.v2 e evidências de Edge.
LIMITES: somente leitura e testes isolados; proibido merge, mudança em main/B01/B02, deploy público, cron, reconsulta ao ANA legado, envio de boletins ou publicação de leitura atual. Não presumir teste manual NVDA quando só existir árvore AX.
1. Confirme HEAD, branch, integridade da fonte B02 e SHA-256 idêntico da cópia consumida pelo dashboard. Verifique que o REV00 histórico não está mais em arquivo público acessado pela UI.
2. Faça inspeção independente dos gates e do contrato: schema, contrato, estação, current, history, historical_reference, forecast, publication_allowed e stale; tente contraexemplos falsificados que poderiam exibir nível sem aceite.
3. Reproduza as suítes offline e confira capturas reais desktop/mobile, estado de falha, navegação por teclado, árvore AX, seletor e tabela. Se leitor de tela real não for exercitado, registre PARCIAL de acessibilidade sem bloquear o aceite estritamente offline.
4. Comprove que não houve mudança em main, B01/B02, Worker produtivo, cron, e-mail, fonte legada ou credencial. Reconcilie mudanças de commit com o handoff e não repita teste sem delta.
5. Emita parecer PASS/PARCIAL/HOLD exclusivo para a prontidão de integração em ENSAIO, enumerando apenas falhas residuais comprovadas. NÃO autorize publicação operacional.
6. Encerre com o próximo prompt INTEGRAL da tarefa prioritária, indicando projeto, título exato do executor, dependências, limite e momento de envio; se encontrar bloqueio, entregue prompt específico da correção.
CRITÉRIO: validação independente e rastreável do snapshot seguro, sem efeito produtivo e sem confundí-lo com liberação de dados reais.
```
