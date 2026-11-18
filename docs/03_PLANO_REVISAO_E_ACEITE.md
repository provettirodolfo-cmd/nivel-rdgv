# 03 | PLANO DE REVISÃO E ACEITE | Monitor Rio Doce GV | REV00

Data: 18/11/2026. Homologação por evidências e testes reexecutáveis.

## Estados

`PENDENTE` sem execução; `EM_TESTE` execução iniciada; `PASS` com prova; `PARCIAL` requisito parcialmente satisfeito; `HOLD` impedimento com causa e ação; `NAO_HOMOLOGADO` não apto para produção. É proibido transformar teste unitário com dados inventados em prova de coleta real.

## Matriz de aceite

| Gate | Requisito | Prova exigida | Bloqueador |
|---|---|---|---|
| G0 | Dado corretamente rotulado | Fixture histórica com aviso de data e sem `current`/previsões falsas | Qualquer valor antigo classificado atual |
| G1 | Extração operacional SACE/ANA | Requisição real, URL/resposta anonimizada, metadados, campos, fuso, frequência, licença/termos | Endpoint indisponível ou sem permissão de reutilização |
| G2 | Dados e persistência | Testes de unidade, duplicidade, idempotência, leitura inválida, timeout, downtime, UTC/BRT e recuperação | Inconsistência histórica ou perda silenciosa |
| G3 | Site público | URL acessível sem login, resposta em celular, gráfico contra backend, atualização cron, stale flag | Apenas protótipo local |
| G4 | Boletins | Prévia HTML, destinatário opt-in, entrega SMTP comprovada, recibo e teste de não duplicidade/descadastro | Não enviar para produção sem credencial e consentimento |
| G5 | Montante/chuva | Códigos e coordenadas oficiais, topologia/defasagem, provas de leitura; precipitação por sub-bacia, não só GV | Confundir tributário a jusante com montante |
| G6 | Predição | Backtest por janelas temporais, MAE/RMSE, intervalos com cobertura observada, calibração e falsos alarmes | Probabilidade não calibrada ou extrapolação apresentada como modelo |
| G7 | Operação gratuita | Logs de períodos de execução, cotas 0 custo, falhas/recuperação, consentimento e retirada | Custos ocultos, plano trial, cron suspenso |
| G8 | Cotas/referenciais | Documento atual da régua, cota do SAAE/Defesa Civil, marcos verticais, evidência da cota residencial | Comparação 5,30 m com SGB sem datum comum |

## Cenários de regressão obrigatórios

- R01: leitura histórica de 18/11/2026 às 13h15 de 270 cm **não** aparece como nível atual.
- R02: mesmo registro importado duas vezes não duplica a série.
- R03: dois horários de medição no mesmo dia preservam a ordem cronológica.
- R04: `thresholds.verified=false` bloqueia classificação oficial e qualquer cálculo residencial.
- R05: erro de rede mantém snapshot anterior com `stale=true` e horário anterior explícito; não inventar atualização.
- R06: previsão vazia = `not_validated`, sem percentuais probabilísticos fictícios.
- R07: duas consultas consecutivas sem novo dado não disparam e-mail duplicado.
- R08: falha de SMTP marca tentativa incerta para reconciliação, sem reenvio cego.
- R09: servidor de conteúdo público não inclui e-mails, senha, token ou log privado.
- R10: data/hora UTC na persistência, BRT apenas na apresentação.
- R11: modelo treinado até T não usa observações posteriores a T na previsão de T+H.
- R12: fontes de chuva nas cabeceiras são localizadas por sub-bacia hidrológica comprovada.

## Modelo de validação preditiva

Definir antes do treino: horizontes de 6/12/24/48/72 horas; baseline persistência do último nível, baseline tendência e modelos oficiais comparáveis. Divisões de treino/validação/teste separadas por tempo e eventos de cheia, sem amostragem aleatória entre períodos contíguos. Calcular MAE/RMSE por horizonte, erros nos extremos, cobertura de intervalos, Brier Score/reliability para probabilidades, sensibilidade/especificidade para ultrapassagem de cotas e estabilidade em regime seco/chuva. Não divulgar `P(subida)` sem calibração e suporte por tamanho de amostra.

## Formato de evidência

Cada atividade entrega ID, commit/branch, ambiente, comando, resultado PASS/PARCIAL/BLOQUEADO, arquivo/log com hash, timestamp, limitações e ação seguinte. Somente gates com evidência de execução operacional permitem chamar o serviço de ativo.

## Progresso REV00

- G0: PASS no protótipo offline quando suite verde; ver `07_CHECKPOINT_REV00.md` para resultado real.
- G1–G8: PENDENTE ou HOLD específico, sem publicação nem envio.
