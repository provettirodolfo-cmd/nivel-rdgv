# 05 | PLANO DE PROMPTS EXECUTÁVEIS | Monitor Rio Doce GV | REV00

Data 18/11/2026. Prioridade CHAT NORMAL, Work restrito. Prompts completos, independentes quando possível. Todos devem preservar a origem documental e registrar evidência antes de declarar PASS.

---

## P-A01 | CHAT NORMAL | Contrato de extração hidrológica

**Destino:** executor de dados em CHAT normal. **Dependência:** nenhuma; inventário REV00. **Aceite:** fonte real consultável, esquema provado e limites declarados, ou HOLD explícito com teste pendente.

```text
MONITOR RIO DOCE GV | P-A01 | EXTRACAO OFICIAL | CHAT NORMAL
1. Consuma o inventário REV00 e a prova histórica da estação ANA 56850000/SACE interna 50, sem tratar 270 cm em 18/11/2026 13h15 como atual.
2. Investigue o tráfego documentado e os serviços oficiais SACE e ANA. Compare HTML, DWR, JSON e API da ANA, sem contornar bloqueios de acesso.
3. Teste uma requisição real autorizada em ambiente de leitura, registrando endpoint, método, formato, campos, unidades, fusos, timestamps, status e limites; preserve somente amostra sem dados privados.
4. Determine a fonte mais estável, termos de reutilização, frequência segura e plano de fallback. Se não conseguir consultar, descreva tentativa e causa, sem criar endpoint fictício.
5. Especifique contrato de adaptador e testes determinísticos para valor, data/hora, duplicidade, erros e desatualização.
6. Entregue evidence log, proposta de integração e PASS/PARCIAL/HOLD; continue com atividades independentes sem elevar a medição histórica a atual.
```

## P-A02 | CHAT NORMAL | Rede hidrológica a montante

**Destino:** executor de hidrologia. **Dependência:** nenhuma. **Aceite:** tabela de códigos oficiais + posição em rede comprovada + hipóteses testáveis de defasagem.

```text
MONITOR RIO DOCE GV | P-A02 | TOPOLOGIA A MONTANTE | CHAT NORMAL
1. Consuma relatório SAH Doce SGB 2021–2022, sobretudo seções 6.4–6.7 e Figura 68, sem inferir direção do escoamento pela cor dos pinos.
2. Confirme estações, códigos e rios: GV 56850000, Belo Oriente 56719998, Naque Velho 56825000, Cachoeira dos Óculos 56539000, Mário de Carvalho 56696000, Nova Era 56661000 e Ponte Nova Jusante 56110005.
3. Separe tronco principal, tributários, usinas e pontos a jusante; localize a confluência do Santo Antônio e identifique Porto Estrela, Baguari e Salto Grande na topologia e reconcilie divergência do relatório SGB: seção 6.7 cita Porto Estrela na previsão 24 h, mas Tabela 4 cita Salto Grande.
4. Verifique metadados oficiais, coordenadas, drenagem e telemetria operacional atual; registre qualquer mudança desde 2022.
5. Esboce rede em formato processável e priorize pares históricos de previsão 12 h/24 h somente como hipóteses de modelagem.
6. Entregue inventário com fonte por estação, lacunas, mapa lógico, e PASS/PARCIAL/HOLD.
```

## P-A03 | CHAT NORMAL | Infraestrutura custo zero

**Destino:** executor de infraestrutura. **Dependência:** nenhuma. **Aceite:** decisão técnica baseada em tier e prova de viabilidade sem custo.

```text
MONITOR RIO DOCE GV | P-A03 | CUSTO ZERO | CHAT NORMAL
1. Verifique termos e cotas atuais de Cloudflare Pages, Workers, Cron, D1/KV; compare GitHub Pages e uso de Actions apenas compatível com CI/CD.
2. Dimensione 1 coleta a cada 15 min, novos registros por dia, crescimento de histórico e leitura por usuários, distinguindo requisições, CPU, armazenamento e egress.
3. Verifique uma arquitetura que rode com PC pessoal desligado e que nunca faça cada visitante consultar o SACE.
4. Investigue opções legítimas gratuitas para envio de e-mails por HTTPS/SMTP, limites, autenticação, listas opt-in e opt-out; não atribua SMTP TCP nativo ao Worker sem teste.
5. Redija configuração sem tokens em repositório, tratamento de quota excedida, fallback, cron e observabilidade.
6. Entregue decisão justificada e o único passo de operação externa que efetivamente exigir Work, se houver.
```

## P-B01 | CHAT NORMAL | Coletor real e histórico

**Destino:** executor de backend. **Dependência:** P-A01 aprovado. **Aceite:** dados reais, íntegros e idempotentes sem falsos níveis atuais.

```text
MONITOR RIO DOCE GV | P-B01 | COLETOR E HISTORICO | CHAT NORMAL
1. Abra o pacote REV00 e o contrato de fonte aprovado por P-A01, preservando Git e baseline verificada.
2. Implemente adaptador com timeout, backoff, limites de consultas e cache; nunca inclua senha/token em logs.
3. Normalize código ANA, centímetros, observed_at_utc, fetched_at_utc, fonte e flag de qualidade; diferencie hora do sensor e hora da consulta.
4. Implemente persistência idempotente por estação/horário/fonte com auditoria da proveniência e readback.
5. Teste medição válida, nula, repetida, antiga, fora de ordem, falha de rede e reinício. Se a fonte falhar, preserve leitura anterior como antiga e marque indisponibilidade.
6. Emita snapshot.v1 com dados reais quando comprovados, evidência de testes, commit candidato e PASS/PARCIAL/HOLD.
```

## P-C01 | CHAT NORMAL | Dashboard real

**Destino:** executor frontend. **Dependência:** protótipo REV00; dados reais para ativação via P-B01. **Aceite:** tela pública acessível, sem valor atual fictício.

```text
MONITOR RIO DOCE GV | P-C01 | DASHBOARD | CHAT NORMAL
1. Abra o protótipo REV00 e mantenha o aviso de demonstração até conectar a fonte real validada.
2. Evolua responsividade, acessibilidade, contraste, gráfico histórico SVG/canvas, seleção 24 h/48 h/7 d/30 d e tabelas textuais.
3. Use exclusivamente snapshot.v1 como origem pública; se não houver dois pontos, não desenhe curva histórica artificial.
4. Exiba limiares do SGB apenas quando a vigência estiver homologada; mantenha SAAE, Defesa Civil e cota residencial em A CALIBRAR.
5. Teste atraso, ausência, falhas de JSON, mobile, leitores de tela e incompatibilidade de schema.
6. Entregue código, screenshots reais de testes, comandos, commit candidato e critérios de prontidão de publicação.
```

## P-D01 | CHAT NORMAL | Boletim e distribuição

**Destino:** executor de notificações. **Dependência:** snapshot.v1; envio real exige P-A03/P-B01. **Aceite:** HTML fiel ao snapshot, duplicidade e consentimento testados.

```text
MONITOR RIO DOCE GV | P-D01 | BOLETINS | CHAT NORMAL
1. Reaproveite o gerador de preview REV00 e consuma o mesmo snapshot usado no site.
2. Produza HTML responsivo com medição, horários, tendência, gráfico quando houver série suficiente, chuva, estações a montante, limiares verificados e link público.
3. Bloqueie probabilidades não homologadas, conversão SAAE/Defesa Civil e distância residencial sem datum confirmado.
4. Configure destinatários apenas em storage privado, com opt-in/opt-out, deduplicação por hash e recibos; nunca publique endereços pessoais em GitHub.
5. Execute testes offline de preview e reenvio controlado. Envio real apenas com canal gratuito homologado e autorização operacional compatível.
6. Entregue prévia, testes, estratégia de transporte e registro PASS/PARCIAL/HOLD.
```

## P-E01 | CHAT NORMAL | Dados multestações

**Destino:** executor hidrologia/backend. **Dependência:** P-A02 e P-B01. **Aceite:** séries reais comparáveis, topologia e qualidade.

```text
MONITOR RIO DOCE GV | P-E01 | MONTANTE | CHAT NORMAL
1. Consuma a topologia homologada e o contrato de ingestão de P-B01.
2. Capture leituras oficiais de Belo Oriente, Naque Velho, Cachoeira dos Óculos, Mário de Carvalho e outras estações necessárias, preservando cada rio e datum.
3. Identifique registros faltantes, latência, timezone e consistência, separando níveis de vazões e altura de chuva.
4. Calcule atrasos observados mediante correlação temporal e eventos comparáveis, explicitando incerteza e variação por cheia.
5. Compare os modelos históricos de 12 h/24 h do SGB sem declarar resultado validado antes de backtesting.
6. Entregue base multiestação, métricas, fontes, testes e recomendações para P-G01.
```

## P-F01 | CHAT NORMAL | Chuva na bacia

**Destino:** executor meteorológico. **Dependência:** P-A02. **Aceite:** cobertura espacial, horários e fonte licenciada.

```text
MONITOR RIO DOCE GV | P-F01 | CHUVA E SUB-BACIAS | CHAT NORMAL
1. Mapear sub-bacias efetivamente contribuintes para GV, não usar somente a previsão do município.
2. Verificar dados gratuitos de INMET, CPTEC/INPE, CEMADEN e Open-Meteo, termos, acesso e horários.
3. Produzir coletores com chuva acumulada de 24 h/72 h/7 dias e previsão 6/12/24/48/72 h por sub-bacia ou pontos amostrais justificáveis.
4. Validar unidades, fusos, cobertura espacial, ausência de dados e comparação entre modelos.
5. Preparar contrato meteorológico para previsão hidrológica, sem confundir correlação com causalidade comprovada.
6. Entregar provas de dados, tabelas, testes e limitações explícitas.
```

## P-G01 | CHAT NORMAL | Modelo preditivo auditável

**Destino:** executor científico. **Dependência:** P-E01+P-F01, e histórico suficiente. **Aceite:** métricas e probabilidade somente se calibrada.

```text
MONITOR RIO DOCE GV | P-G01 | PREVISAO AUDITAVEL | CHAT NORMAL
1. Defina datas de treino, validação e teste sem vazamento temporal, incluindo episódios de cheia e seca e lags das fontes.
2. Implemente baselines de persistência, tendência e regressão com estações a montante e chuva; documente versões e inputs.
3. Compare erros MAE/RMSE por 6/12/24/48/72 h, calibragem de probabilidades, cobertura de intervalos e ultrapassagem de cotas.
4. Confronte o desempenho com o desenho histórico do SGB; não atribua 12 h/24 h garantidas ao sistema.
5. Se a amostra não sustentar probabilidades, mantenha o motor em experimental/indisponível e entregue somente tendência qualitativa explicada.
6. Entregue relatório de backtesting, código, métricas por cenário, limites e gate recomendado para publicação.
```

## P-W01 | WORK NECESSÁRIO, SOMENTE CONDICIONAL | Inspeção de interface inacessível

**Destino:** GPT Work, apenas se P-A01 demonstrar que CHAT + conectores disponíveis não conseguem obter o endpoint ou que inspeção gráfica é indispensável. **Dependência:** tentativa documentada P-A01. **Aceite:** evidência delimitada do endpoint e retorno do controle ao CHAT.

```text
MONITOR RIO DOCE GV | P-W01 | INSPECAO SACE | WORK CONDICIONAL
ID: P-W01. Objetivo: identificar de forma verificável a requisição responsável pela tabela GV Cota (cm) GOES no SACE.
Justificativa: executar SOMENTE se CHAT normal e conectores já disponíveis não conseguirem inspecionar os requests da página.
Entradas: https://sace.sgb.gov.br/doce/ ; estação ANA 56850000; identificador SACE 50; investigação P-A01; tabela acessada via ponto e Ver dados.
Escopo: leitura e inspeção; não cadastrar serviços, não enviar e-mails, não escrever em produção.
1. Abra a estação correta em sessão isolada, observe a tabela e os requests de rede necessários.
2. Identifique endpoint, método, payload, response, identificadores e fusos; registre evidência suficiente sem segredos ou dados pessoais.
3. Teste se a mesma leitura é possível por requisição estruturada moderada; não contorne bloqueios nem assume acesso permanente.
4. Registre termos e riscos de redistribuição, limites técnicos e fallback ANA.
5. Entregue somente contrato e evidência, com PASS/PARCIAL/HOLD e próxima ação concreta.
6. Devolva controle à coordenação em CHAT; sem nova missão Work genérica.
```

## Sequenciamento executivo

Primeira onda paralela: P-A01 + P-A02 + P-A03 + P-C01 (somente layout). Segunda onda: P-B01, depois P-E01/P-F01 e P-D01. Terceira: P-G01; publicação condicionada a gates e testes reais. P-W01 só se evidência de bloqueio concreto.
