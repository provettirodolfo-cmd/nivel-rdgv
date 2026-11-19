# NIVEL RDGV | 20261119-000856 | P-V01 | PARECER INDEPENDENTE REV03 | ENSAIO

DECISÃO: F01.2 PASS TÉCNICO DE ENSAIO. PUBLICAÇÃO OPERACIONAL HOLD.
Escopo exclusivamente ENSAIO. Nenhum PASS técnico equivale à autorização de publicação.

## 1. Proveniência e independência

Candidato inspecionado: P-C01 REV05, commit 980a0a51bc5f4be8ff0a028068f44d45edad9ed2, base REV04 d23d0e7268c526976390dc4b91ef2ed490be5c03.
Fonte: https://github.com/provettirodolfo-cmd/nivel-rdgv/commit/980a0a51bc5f4be8ff0a028068f44d45edad9ed2
Parecer P-V01 REV02, HOLD F01.2: https://docs.google.com/document/d/1Mc49XqTT55GOYHEQ1zkq_mhznkbnPlyZgXa0XOM1lpg/edit
Auditoria precedente: a7831bc97695d2cf3dd68b083c389402e7f437bb, worktree nivel-rdgv-P-V01-REV04, branch audit/p-v01-rev02-20261118, preservadas sem modificação.
Nova worktree segregada: C:\Users\prove\source\repos\nivel-rdgv-P-V01-REV05, branch audit/p-v01-rev03-20261118, originada da REV05. Não houve edição de branch P-C01.
Handoff do candidato: https://docs.google.com/document/d/19NffRPctRMA8RJTjZZIitXm9iIt2hRaGI0BwLqTP1ws/edit

## 2. Inspeção do gate F01.2

Em prototype/public/dashboard-core.js, publicationGate(data) permanece contratual e independente de nowMs por decisão de interface. displayGate(data,nowMs) exige publicationGate positivo e clockFresh positivo, além de coerência entre geração/coleta e leituras âncora. currentState, safeHistory, safeHistoricalReference e thresholds dependem de displayGate.
Em prototype/public/app.js, o aviso de forecast experimental exige displayGate positivo, currentState.valid=true e forecast.status=experimental; publicationGate isolado não libera superfície. clearDynamic zera o conteúdo em cada render; troca de janela revalida e temporizador a cada 30 segundos revoga conteúdo vencido sem fetch adicional.

## 3. Testes próprios realmente independentes

Node: prototype/tests/pv01-rev03-independent.test.cjs, 30/30 PASS, exit 0, usando fixture sintética própria de 314 cm. Testados controle positivo, expiração ao avançar relógio, 26 cenários negativos e nowMs inválido; janelas 24h, 48h, 7d e 30d. Negativos abrangem snapshot 120 min/coleta 121 min internamente coerentes porém vencidos, geração ou coleta individualmente vencidas, last_success ausente/nulo/inválido, clock reverso, coleta posterior à geração, futuro além da tolerância, leitura obtida depois de last_success, estados BLOCKED/UNKNOWN/DENIED/REJECTED, HOLD e flags contraditórias. Nenhuma superfície liberada quando gate negado; positivo legítimo preservado.

Edge/CDP: prototype/tests/pv01-rev03-independent-browser.cjs, 8 negativos PASS, 37 verificações de janela PASS, controle positivo PASS, 66 requisições localhost, zero externas. Fixture própria 314 cm, sem API real. Em cada negativa, corrente, referência, SVG, tabela, limiares e indicação de previsão bloqueados. Testes de aba aberta cobriram revogação pelo callback do temporizador de 30 segundos e por troca de janela, ambos sem fetch. Captura: prototype/tests/evidence/P-V01_REV03/PV01_REV03_EXPIRED_EDGE.png. JSON: PV01_REV03_EDGE_RESULTS.json. Sem Playwright CLI.

## 4. Regressões e replay histórico

Node candidato: 277/277 PASS, exit 0, compostos por 63 preexistentes + 191 REV04 + 23 REV05.
Python: 10/10 PASS, exit 0. Primeira tentativa da REV03 falhou apenas por caminho errado de tzdata; repetição com dependência isolada pré-existente em %TEMP%\rdgv-pv01-20261118-pydeps passou, sem instalação global.
Edge B02 HOLD: 35/35 PASS, exit 0.
Edge smoke: 19/19 PASS, exit 0.
Edge adversarial REV03: 15/15 PASS, exit 0.
Edge F01 REV04: 16/16 PASS, exit 0, 64 verificações de janela.
Edge F01 REV05: 14/14 negativos PASS, exit 0, 57 verificações de janela.
Script Edge ORIGINAL P-V01 REV02 de expiração: PASS, exit 0, quatro janelas.
Os 142 regressivos originais correspondem a 63 Node + 10 Python + 35 Edge B02 + 19 Edge smoke + 15 Edge adversariais, evitando duplicidade de totais.

As seis suítes Edge foram executadas por script de replay auditável prototype/tests/pv01-rev03-replay.ps1, em staging temporário isolado, com Edge/CDP e zero alterações nos scripts originais. Índice: prototype/tests/evidence/P-V01_REV03/PV01_REV03_EDGE_HISTORICAL_REPLAY.log. SHA-256 do script original pv01-rev02-expired-browser.cjs antes do replay: 5BE846A70131C5957807820ABBD7D10AB6872411CC93B856D86FEE7938809B88.
O script Node original pv01-rev02-clock-forecast.cjs conserva expressão estática da REV04 baseada em publicationGate sem relógio: não foi reutilizado como se fosse teste atualizado de displayGate. Contraprovas independentes avaliam diretamente displayGate.

## 5. Integridade e limites

Snapshot P-C01 prototype/public/data/snapshot.v1.json = snapshot P-B02 backend-d1/snapshot.v1.json, SHA-256 binariamente idêntico 98D2BA6588470058D29503D8EA352A5C355EE4CA8588E6D1531DD8A2C251F5E7. P-B02 base e3fd8cef05397f898944a1c1b8d400db51efdaac.
app.js SHA-256: 23DC4AA32A0601256A02D8D8CE7A04D4ACE241B502FA35876B38D3447AEA1DDB.
dashboard-core.js SHA-256: 46B9042C7B3F5B755B79C3A1D704B44AC24C868EBC1A8AC85C8A320E935F1A84.
Whitelist APPROVED_THRESHOLD_SHA256=Object.freeze([]) preservada, nenhum limiar real liberado.
Zero solicitações externas automáticas no Edge independente; nenhum GET ANA/SACE, boletim, previsão real, cron, Worker produtivo ou deploy foi acionado. Nenhuma modificação de main, P-C01, B01 ou B02.

## 6. Matriz de decisão

F01.2: PASS TÉCNICO ENSAIO, contraprovas Node e Edge próprias + replay original, quatro janelas, previsão bloqueada, controle positivo e revogação em aba aberta.
F02: PASS TÉCNICO ENSAIO, whitelist de limiares vazia e imutável.
F03: PASS TÉCNICO ENSAIO, referência histórica segura, identificada como não atual.
Integração offline P-B02: PASS TÉCNICO, snapshot binariamente idêntico e suite B02 reproduzida.
Regressões: PASS, 277 Node candidatos, 30 Node independentes, 10 Python e seis suites Edge.
Acessibilidade humana: PARCIAL/NÃO HOMOLOGADA, Edge automatizado não substitui NVDA, VoiceOver ou Safari iOS humanos.
Publicação operacional: HOLD, G1 ANA REST, unidade/fuso/QC/reuso, integração e demais autorizações não homologadas. Não há GO de release.

## 7. Próximo gate da arquitetura

Próximo despacho condicional: P-I01, integração R1 e matriz G1/G2/G3/G7, conforme guia REV03 https://docs.google.com/document/d/1_k5okUmEBvyjevEiBmBPedcrsPAZvlqwm5UUKFafOlk/edit . Antes de enviar, conferir recebimento efetivo dos handoffs P-A01, P-A03, P-B02 e P-C01 e procurar o chat existente em Mostrar mais. Se P-A03 estiver ativo, não interromper: preparar a matriz e aguardar. P-I01 pode reconciliar em branch isolada e sem merge, cron ou deploy; G1 HOLD impede publicação.
Acessibilidade humana necessita aceite próprio antes de qualquer G3 operacional.

DECISÃO FINAL: P-V01 REV03 PASS técnico de F01.2/F02/F03 e integração offline em ENSAIO. RELEASE OPERACIONAL HOLD.
