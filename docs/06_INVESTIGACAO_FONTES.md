# 06 | INVESTIGAÇÃO TÉCNICA E FONTES | Monitor Rio Doce GV | REV00

Pesquisa realizada em 18/11/2026. `CONFIRMADO` significa que a documentação/fonte afirma; não equivale a prova de endpoint em execução em nossa infraestrutura.

## SACE/SGB: fonte primária

- Site: https://sace.sgb.gov.br/doce/ . A estação de Governador Valadares possui código ANA **56850000**, identificador interno SACE **50** segundo registro de extração de 18/11/2026 fornecido pelo solicitante.
- Uma leitura anterior foi **270 cm em 18/11/2026 às 13h15**, no campo `GV Cota (cm) GOES`, por inspeção externa anterior. **Não é nível atual verificado nesta execução**.
- Limiares: atenção 300 cm, alerta 320 cm, inundação 360 cm, confirmados no relatório SGB 2021–2022 (seção 6.7, p. 74), coincidentes com os valores relatados na consulta anterior de 18/11. Confirmar vigência operacional antes de classificar.
- A página SACE é acessível pelo índice público de busca, mas tentativas de consultar `estacoes_mapa.php` e `relatorio.php` diretamente no browser de pesquisa não produziram resposta verificável. Portanto, **não foi homologado endpoint estruturado, JSON/DWR ou permissão de redistribuição automatizada**.
- Fontes auxiliares de terceiros citam `estacoes_mapa.php` / `relatorio.php` e dados HTML/JavaScript, porém são pistas e **não documentação oficial de API estável**.

## Topologia hidrológica documentada pelo SGB

Fonte principal: relatório SAH Doce 2021–2022, https://rigeo.sgb.gov.br/jspui/bitstream/doc/23793/1/relatorio_anual_sah_doce_2021_2022.pdf, seções 6.4–6.7, figuras de diagramas unifilares 57/62/65/68 (numeração impressa no índice, podendo variar no fluxo visual do PDF).

| Estação | Código ANA | Rio | Relação com GV | Observação |
|---|---:|---|---|---|
| Governador Valadares | 56850000 | Doce | Alvo | BR-116 |
| Belo Oriente | 56719998 | Doce | Montante direta | Modelo SGB histórico 12 h com Naque Velho |
| Naque Velho | 56825000 | Santo Antônio | Tributário a montante | Modelo SGB histórico 12 h com Belo Oriente |
| Cachoeira dos Óculos Montante | 56539000 | Doce | Montante distante | Modelo histórico alternativo 24 h |
| Mário de Carvalho | 56696000 | Piracicaba | Tributário a montante | Modelo histórico alternativo 24 h |
| Nova Era Telemétrica | 56661000 | Piracicaba | A montante de Mário de Carvalho | Fonte auxiliar para série longa |
| Ponte Nova Jusante | 56110005 | Sistema formador do Rio Doce | Montante distante | Fonte auxiliar para Cachoeira dos Óculos |
| Tumiritinga | 56920000 | Doce | Jusante de GV | Não usar como preditor causal a montante |
| Vila Matias Montante | 56891900 | Suaçuí Grande | Contribui a jusante de GV | Não usar como explicação de subida em GV |

Usinas de interesse: Baguari (mais próxima de GV a montante), Porto Estrela e Salto Grande (sistema Santo Antônio), Risoleta Neves (regime da região de Ponte Nova/Cachoeira dos Óculos). Necessário confirmar disponibilidade e direitos de redistribuição das vazões defluentes.

O relatório informa: as estações Belo Oriente+Naque Velho eram usadas para previsão com 12 horas de antecedência em GV e representavam aproximadamente 86% da área de drenagem a montante; alternativa com Cachoeira dos Óculos+Mário de Carvalho+Porto Estrela tinha 24 horas de antecedência e aproximadamente 75% de cobertura. É **contexto histórico**, não prova de desempenho atual. **DIVERGÊNCIA DOCUMENTAL:** a seção 6.7 cita a UHE Porto Estrela para o caminho de 24 h, mas a Tabela 4 do mesmo relatório cita UHE Salto Grande. O projeto não escolherá entre essas fontes sem reconciliação oficial e empírica.

## Meteorologia e alertas

| Fonte | Emprego proposto | Questões pendentes |
|---|---|---|
| Open-Meteo | Precipitação passada/prevista e comparação de modelos por pontos amostrais/sub-bacias | Free não comercial, até 10.000 requisições/dia, sem SLA; conferir atribuição e termos |
| INMET | Chuva medida e avisos oficiais | API e chave por serviço, formato e licença por dado |
| CEMADEN | Chuva em rede de pluviômetros, alertas oficiais | Cadastro/token em endpoints de medição; coordenadas e atualização |
| CPTEC/INPE | Previsão como referência meteorológica | Limitações de resolução e licença |
| ANA (HidroWeb/HidroTelemetria) | Alternativa oficial de dados de cotas e histórico | Auth, token, disponibilidade do posto, defasagem, termos de uso |

Importante: previsão de chuva em Governador Valadares sozinha **não representa** as chuvas que chegarão via Piranga, Carmo, Piracicaba e Santo Antônio.

## Custos atuais: alternativas verificadas

- Cloudflare Pages Free: até 20.000 arquivos/site, conforme documentação de limites consultada em 18/11/2026. https://developers.cloudflare.com/pages/platform/limits/
- Cloudflare Workers Free: 100.000 requests/dia, 10 ms de CPU por requisição/cron e 5 Cron Triggers por conta conforme documentação consultada em 18/11/2026. Triggers são indicados pela própria Cloudflare para coleta periódica. https://developers.cloudflare.com/workers/platform/limits/ ; https://developers.cloudflare.com/workers/configuration/cron-triggers/
- Cloudflare D1 Free: limites diários de leitura/gravação e armazenamento de 5 GB totais, requisições bloqueadas quando quota estoura; dimensionar e monitorar antes de implantar. https://developers.cloudflare.com/d1/platform/pricing/ ; https://developers.cloudflare.com/d1/platform/limits/
- GitHub Pages Free: site em repositório público; limite de site de 1 GB e soft limit de 100 GB/mês, sem garantia de serviço de emergência. https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- GitHub Actions: runner gratuito para repositório público; agendamento pode atrasar e é suspenso após 60 dias de inatividade. Termos restringem atividades não relacionadas a build, teste, implantação ou publicação do próprio projeto. **Não recomendado para cron genérico de operação hidrológica.** https://docs.github.com/en/actions/how-tos/troubleshoot-workflows ; https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows ; https://docs.github.com/pt/site-policy/github-terms/github-terms-for-additional-products-and-features
- Gmail SMTP: `smtp.gmail.com` nas portas 465/587, com autenticação. Contas pessoais até 500 mensagens/dia segundo documentação (não é garantia de capacidade operacional para boletins contínuos), sem integrar diretamente ao Worker antes de teste de transporte. https://developers.google.com/workspace/gmail/imap/imap-smtp

## Georreferenciamento documentado de estações

A Tabela 1 do relatório SGB (p. 28) traz coordenadas decimais: GV (-18.8831, -41.9508), Ponte Nova (-20.3839, -42.9028), Mário de Carvalho (-19.5247, -42.6408), Naque Velho (-19.1881, -42.4228). A Tabela 3 (p. 36–37) registra as demais em graus/minutos/segundos; exemplo: Belo Oriente (-19°19′40″, -42°23′51″) e Cachoeira dos Óculos (-19°46′37″, -42°28′35″). Estes pontos representam a localização documentada em 2022, não posição validada de sensor em tempo real.

## Lacunas reais e riscos

1. Não houve teste vivo do endpoint do SACE nesta sessão: rede externa indisponível no runtime local; browser de pesquisa não acessou os sub-endpoints. **G1 pendente.**
2. Não houve cadastro, prova de cron, ingestão D1, hospedagem Pages nem envio de e-mail. **G3/G4/G7 pendentes.**
3. Dados anteriores a 2026 não garantem topologia ou modelos vigentes; avaliar relatórios anuais e avisos mais novos.
4. Quotas gratuitas são limites, não SLA. Produto deve degradar com honestidade e apontar os canais oficiais.
5. Referenciais SAAE/Defesa Civil e cota da residência 5,30 m: datum desconhecido; manter A CALIBRAR.
