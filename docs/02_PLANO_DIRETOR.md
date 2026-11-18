# 02 | PLANO DIRETOR | NIVEL RDGV | REV00

Data 18/11/2026. Mandato: informações comunitárias, gratuitas, auditáveis e compreensíveis para o Rio Doce em GV.

## Definição de sucesso

Morador consulta um site público sem login e entende nível medido, horário, evolução, limites oficiais e chuva na bacia. Destinatário inscrito recebe resumo coerente com o site. Previsão somente quando houver desempenho validado e faixas de incerteza, nunca apenas número extrapolado.

## Estratégia

1. **Confiabilidade antes da previsão**: primeiro medição real, procedência, histórico e estado de atualização.
2. **MVP com valor público**: colocar dashboard básico funcional antes de completar todos os modelos e estações.
3. **Reaproveitamento técnico**: começar da lógica oficialmente documentada no SAH Doce, com pares de 12h (Belo Oriente + Naque Velho) e alternativa de 24h (Cachoeira dos Óculos + Mário de Carvalho + usina ainda a reconciliar entre Porto Estrela (texto) e Salto Grande (Tabela 4)); horizontes não garantidos hoje.
4. **Custo zero verificável**: conferir quotas, periodicidade, termos, tráfego, SMTP, armazenamento e comportamento quando limite for excedido.
5. **Execução econômica**: CHAT normal detém coordenação, arquitetura, implementação e testes possíveis. Work só em missões pontuais, delimitadas, quando indispensável para atuar em interfaces externas.
6. **Governança Rizoma**: cinco documentos orientadores, Git/GitHub, PR/commits e gates proporcionais; mudança arquitetural fundamentada submetida ao usuário, enquanto frentes independentes prosseguem.

## Marcos, dependências e entregas

| Marco | Resultado útil | Pré-requisito | Gate |
|---|---|---|---|
| A, Fontes | Inventário + prova da leitura estruturada e licença | Nenhum | G1 |
| B, Histórico | Ingestor idempotente, armazenamento, horários e falhas | A | G2 |
| C, Site | Dashboard público com dados e gráficos reais, sem login | B | G3 |
| D, Boletim | HTML + teste de entrega real autorizada | B | G4 |
| E, Montante | Rede e estações codificadas, curvas e defasagens | A+B | G5 |
| F, Chuva | Regiões de contribuição e previsão com fontes | A+B | G5 |
| G, Predição | Comparação com base histórica, backtesting temporal | E+F | G6 |
| H, Integração | Previsão validada no mesmo snapshot e canais | C+D+G | G6 |
| I, Comunidade | Disponibilidade observada, inscrição/opt-out, métricas | C+D | G7 |

## Priorização

**Decisão do titular em 18/11/2026: opção A. Primeira entrega pública = dashboard online com nível e histórico de GV.** Ver `09_DECISAO_MVP_DASHBOARD_20261118.md`.

P0: A01 (fonte oficial) + A03 (custo zero) -> B01 (coletor) -> B02 (D1/histórico) -> C01/C02 (dashboard e snapshot) -> C03 (URL pública e aceite G3). A02 continua independente; não é gate obrigatório para o dashboard inicial. P1: montante e chuva, entrega de e-mail opt-in. P2: previsão quantitativa validada. P3: inscrição pública e crescimento. Nenhuma fase de e-mail/previsão condiciona o MVP público de observação.

## Limites fixos

- Orçamento alvo R$ 0 e proibição de depender de trial/crédito.
- O site continua independente do PC do proprietário.
- Não ocultar atraso de sensores, indisponibilidade do motor ou caráter experimental.
- Não estimar cota de inundação da rua sem homologação dos referenciais.
- Avisos e previsões não substituem SGB ou Defesa Civil.

## Critério de mudança de fase

Conclusão exige relatório de execução e prova de aceite, não apenas código, plano ou screenshot. Implantação pública só após URL real e consulta independente; SMTP só após recibo de entrega e controle de consentimento; previsões só após backtesting sem vazamento temporal.
