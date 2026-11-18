# 04 | PLANO DE ATIVIDADES | NIVEL RDGV | REV00

Data 18/11/2026. Cada atividade tem dono lógico e critério observável. Sem controlador concorrente ou auditorias repetidas.

| ID | Atividade | Execução prioritária | Dependência | Entrega | Estado REV00 |
|---|---|---|---|---|---|
| A01 | Identificar fonte oficial estruturada SACE ou ANA; direitos de reutilização | CHAT normal; Work apenas para UI inacessível | Nenhuma | Prova da consulta e contrato | PARCIAL: fonte histórica provada, endpoint não |
| A02 | Homologar topologia/códigos das estações e UHEs | CHAT normal | Nenhuma | Inventário com rio e posição | PARCIAL: relatório SGB 2022 |
| A03 | Comparar tiers gratuitos, limites e termos | CHAT normal | Nenhuma | Decisão cloud por componente | PARCIAL: fontes verificadas, conta ainda não implantada |
| B01 | Implementar adaptador operacional + validações | CHAT normal | A01 | Coletor executável e testes com resposta real | PENDENTE |
| B02 | Idempotência, armazenamento D1, histórico de fontes | CHAT normal | B01 | Schema/migrations e provas | PENDENTE |
| C01 | Site estático e telas de ausência de dados | CHAT normal | Nenhuma | Protótipo offline rotulado | IMPLEMENTADO NO PACOTE, teste local a verificar |
| C02 | Integrar snapshot real, gráfico, cache, stale, acessibilidade | CHAT normal | B02+C01 | Testes end-to-end | PENDENTE |
| C03 | Publicar Pages com URL independente | Work se CLI/conector não disponível em CHAT | C02+A03 | URL pública e prova de acesso | PENDENTE |
| D01 | Criar HTML e arquivo de distribuição privada | CHAT normal | C01 | Preview sem envio | IMPLEMENTADO NO PACOTE, teste local a verificar |
| D02 | Selecionar transporte gratuito HTTPS/SMTP compatível, LGPD | CHAT normal | A03 | Contrato de envio + opt-out | PENDENTE |
| D03 | Testar opt-in e um envio real controlado | Work apenas se interação externa indispensável | D01+D02+B02 | Recibo real | PENDENTE |
| E01 | Coletar séries multestações e vazões UHE | CHAT normal | A02+B01 | Séries validadas | PENDENTE |
| F01 | Definir polígonos/sub-bacias e API de chuva | CHAT normal | A02 | Cobertura meteorológica | PENDENTE |
| G01 | Estabelecer baseline e backtesting sem vazamento | CHAT normal | E01+F01 | Métricas por horizonte | PENDENTE |
| G02 | Calibrar probabilidades, intervalos e alertas | CHAT normal | G01 | Relatório independente de qualidade | PENDENTE |
| H01 | Publicar previsão homologada no snapshot e nos 2 canais | CHAT normal | C03+D03+G02 | Comparação coerente site/e-mail | PENDENTE |
| I01 | Monitorar uptime, quota, qualidade e documentação | CHAT normal | C03 | Observabilidade e plano de falhas | PENDENTE |
| R01 | Confrontar cotas SGB/SAAE/Defesa Civil e referência 5,30 m | CHAT normal; inspeção especializada se necessária | Documentos oficiais | Matriz de referenciais homologada | HOLD: datum desconhecido |

## Prioridade confirmada pelo titular em 18/11/2026

Primeira entrega pública: **opção A, dashboard online com nível e curva histórica de Governador Valadares**. O caminho crítico é A01 + A03 -> B01 -> B02 -> C01/C02 -> C03. Dependências de dados e de publicação permanecem, sem declarar G1/G3 concluídos. O protótipo offline existente não conta como site operacional. A02 e frentes de boletim/previsão podem prosseguir em paralelo, mas não compõem o critério de primeira entrega. Ver `09_DECISAO_MVP_DASHBOARD_20261118.md`.

## Frentes independentes para execução imediata

A01 (acesso a dados), A02 (topologia), A03 (infraestrutura), C01 (site offline) e D01 (preview) podem prosseguir em paralelo. Bloqueio de acesso SACE não deve interromper layout, contratos ou testes offline. A01 não autoriza publicação de leitura histórica como atual.

## Política Work

Criar missão Work apenas com: ID, justificativa da indisponibilidade de acesso pelo CHAT, link/arquivo/código, escopo estreito, passos, resultado e prova de aceite. Não remeter a totalidade do projeto ao Work. Operações externas já disponíveis por conectores no CHAT devem permanecer no CHAT.

## Dependência de produção

Não habilitar envio automático nem cron externo sem G1/G2 e cota gratuita verificada. Não colocar lista privada em repositório público. Não promover site de demonstração a boletim operacional por alterar texto de interface.
