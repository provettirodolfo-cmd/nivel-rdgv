# NIVEL RDGV | 20261118-233748 | P-C01 | F01.2 REV05 | ENSAIO

**Estado:** correção implementada e regressões locais PASS. **Aceite independente pendente (P-V01 REV03). Publicação operacional: HOLD.**

## Linhagem e fontes

- Base P-C01 REV04: `d23d0e7268c526976390dc4b91ef2ed490be5c03`.
- Auditoria independente P-V01 REV02: `a7831bc97695d2cf3dd68b083c389402e7f437bb`.
- Parecer P-V01: https://docs.google.com/document/d/1Mc49XqTT55GOYHEQ1zkq_mhznkbnPlyZgXa0XOM1lpg/edit
- P-B02: `e3fd8cef05397f898944a1c1b8d400db51efdaac`; contrato P-A01.G1.v2/adendo G1 REV03.
- Branch exclusiva: `feat/p-c01-dashboard-snapshotv1`; worktree AVELL `C:\Users\prove\source\repos\nivel-rdgv-P-C01`.
- A execução não usou ANA/SACE no navegador; o servidor de testes respondeu somente em `127.0.0.1`.

## Delta implementado

1. `dashboard-core.js`: `displayGate(data,nowMs)` combina `publicationGate(data)` e `clockFresh(data,nowMs)`; a API contratual `publicationGate` permanece estática para não alterar a semântica do contrato G1.
2. `currentState`, `safeHistory` (24h, 48h, 7d e 30d), `safeHistoricalReference` e `thresholds` passam pelo mesmo gate temporal. Relógios da medição corrente e referência não podem ser ausentes, reversos ou futuros além da tolerância contratual de 5 min. Linhas históricas isoladas inválidas continuam filtradas individualmente conforme comportamento preexistente.
3. `app.js`: o aviso de previsão experimental exige `exposureAllowed` (gate temporal) e `state.valid`. Limpeza de todas as superfícies a cada renderização, revalidação em trocas de janela e revogação de visualização de aba aberta em até 30 s após vencimento, sem novas requisições automáticas.
4. `APPROVED_THRESHOLD_SHA256=Object.freeze([])` mantido; nenhum limiar real liberado. F02/F03 e integração offline P-B02 preservados.

## Testes, contraprovas e saídas

- **Node**: 277/277 PASS, 63 regressões originais + 191 REV04 + 23 novos REV05; `tests/evidence/REV05/REV05_NODE_REPLAY.txt`. Novos testes: `tests/dashboard-f01-rev05.test.cjs`.
- **Python**: 10/10 PASS, com `tzdata` isolado da auditoria anterior, sem instalação global; `tests/evidence/REV05/REV05_PYTHON_LOG.txt`.
- **Edge/CDP, suites anteriores em cópia temporária sem sobrescrever os originais**: B02 35/35 PASS, smoke 19/19 PASS, adversarial REV03 15/15 PASS, REV04 16/16 PASS (64 verificações de janela); saídas com exit code 0, logs `REPLAY_*.log`.
- **Regressões anteriores totais**: 142/142 PASS, além dos 191 Node REV04 e 16 cenários Edge REV04.
- **Edge/CDP REV05**: controle positivo e 14/14 cenários negativos PASS, **57 verificações** de janelas incluindo aba aberta com tempo avançado, **96 solicitações localhost e zero externas**; `P-C01_REV05_EDGE_RESULTS.json`, captura `P-C01_REV05_EXPIRED_EDGE.png` e runner `tests/browser-f01-rev05.cjs`.
- **Replay independente P-V01 REV02 Edge original**: script copiado byte a byte para staging temporário, **PASS**, 12 requisições localhost, bloqueio de previsão nas quatro janelas; `P-V01_REV02_EXPIRED_EDGE.json`, `P-V01_REV02_ORIGINAL_EDGE.log` e screenshot.
- **Replay Node P-V01 REV02**: o script original contém uma asserção estática da expressão defeituosa REV04 `C.publicationGate(expired) && ...`. Para avaliar o *novo* gate sem alterar o original, uma **cópia transitória** substituiu somente a expressão por `C.displayGate(expired,NOW) && ...`, mantendo a pré-condição `publicationGate(expired)===true`. Cópia PASS (exit 0). O original permanece com SHA-256 `C111A0B847608BA6F3081754D216957BA2480FC7317BF68FD344C293EFDB9FBF`; o Edge original permanece com `5BE846A70131C5957807820ABBD7D10AB6872411CC93B856D86FEE7938809B88`.
- O primeiro ciclo Edge REV05 detectou horário reverso corrente e motivou fechamento adicional de `clockOrderOK`; o log da descoberta é preservado em `REV05_EDGE_INITIAL_FAIL.log`. Após delta e nova execução: Node 277/277 PASS, Edge REV05 PASS.

## Integridade e hashes SHA-256

- `prototype/public/app.js`: `23DC4AA32A0601256A02D8D8CE7A04D4ACE241B502FA35876B38D3447AEA1DDB`.
- `prototype/public/dashboard-core.js`: `46B9042C7B3F5B755B79C3A1D704B44AC24C868EBC1A8AC85C8A320E935F1A84`.
- `prototype/tests/dashboard-f01-rev05.test.cjs`: `116C23A54ED91B96D64BD30981563DA2FAD712519E666EC58FBE90158D58E2C1`.
- `prototype/tests/browser-f01-rev05.cjs`: `9C0B197B962AB0BDAE9BCC76AE7DB9801BAA748763B878BC6D5A34CBD403A48E`.
- `prototype/public/data/snapshot.v1.json` e `nivel-rdgv-P-B02/backend-d1/snapshot.v1.json`: `98D2BA6588470058D29503D8EA352A5C355EE4CA8588E6D1531DD8A2C251F5E7`, idênticos.
- `git diff --check`: sem erros.

## Limites, decisão e próximo gate

F01.2 foi corrigida no candidato de **ENSAIO**, sem aceitar independentemente F01. O reaceite é responsabilidade exclusiva de P-V01 REV03. F02 e F03 mantêm PASS técnico de ENSAIO; acessibilidade manual permanece PARCIAL. Nenhuma alteração de `main`, P-B01, P-B02, worker produtivo, cron, deploy, boletins reais ou publicação de níveis reais. Nenhum uso de Playwright CLI.

**Próxima ação:** reaceite P-V01 REV03 na conversa existente `NIVEL RDGV | P-V01 | ACEITE INDEPENDENTE P-C01 E P-B02 | CHAT NORMAL`, após commit, push e handoff REV05 verificados. Produção permanece **HOLD**.
