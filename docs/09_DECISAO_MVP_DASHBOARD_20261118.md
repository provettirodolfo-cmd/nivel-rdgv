# 09 | DECISÃO DE PRODUTO | DASHBOARD PRIMEIRO | NIVEL RDGV

Data: 18/11/2026. Origem: escolha explícita do titular no projeto, opção A.

## Decisão

A primeira entrega pública será um **dashboard online, gratuito e sem login**, com nível do Rio Doce em Governador Valadares (estação ANA 56850000) e curva histórica baseada em observações efetivas. Não haverá dependência do computador pessoal para a operação.

**Não integram o aceite do primeiro release**: boletins automáticos por e-mail, inscrições públicas, probabilidades de subida/descida, previsões numéricas, chuva nas cabeceiras, comparações de cota residencial ou modelos multestações. Essas frentes permanecem no plano diretor e podem avançar independentemente, sem bloquear o MVP de observação.

## Escopo mínimo de produto

1. Nível mais recente comprovadamente obtido pela fonte oficial, em cm, com horário **do sensor** e horário de atualização no site, fonte explícita e status de qualidade.
2. Se não houver fonte operacional aprovada, apresentar INDISPONÍVEL, sem promover a leitura histórica de **270 cm em 18/11/2026 às 13h15** a valor atual.
3. Gráfico histórico somente com dados reais e pelo menos dois pontos; filtros 24 h, 48 h, 7 d e 30 d quando o intervalo estiver disponível. Mostrar lacunas de observação sem interpolação fictícia.
4. Disposição legível em celular e desktop; acessibilidade básica e alternativa textual ao gráfico.
5. Snapshot público padronizado, lido de backend/cache; **cada visitante não consulta SACE/ANA**.
6. Hospedagem estática Cloudflare Pages e ingestão programada Worker/Cron com D1 (KV opcional), sujeitas à homologação e teste em tier gratuito. GitHub somente código, CI/CD e auditoria.

## Caminho crítico e execução

- **A01**: homologar consulta oficial, termos, timestamps, limites e unidades.
- **A03**: aplicar a decisão de custo zero; validar CPU de Worker, quotas e acesso à conta.
- **B01**: adaptador em leitura autorizada com qualidade, timeout e tratamento de ausência.
- **B02**: histórico D1 idempotente e snapshot.v1, sem registros duplicados.
- **C01**: reaproveitar protótipo offline já testado, evoluindo gráfico, responsividade e estados de falha.
- **C02**: integrar snapshot real, stale, cache e testes ponta a ponta.
- **C03**: publicar Pages, validar a URL sem login e registrar evidência de disponibilidade com PC desligado.

A02 (topologia a montante), D01/D02/D03 (e-mail), E/F/G (montante, chuva, previsão) seguem independentes e sem gate para este primeiro release. Não ligar envio de e-mails ou publicar previsão experimental.

## Gate e evidências

- G0: dado antigo não aparece como atual; nenhum limiar não homologado gera classificação.
- G1: requisição oficial autorizada demonstrada, com fonte, contrato e direito de reutilização; se indisponível, permanece HOLD operacional.
- G2: testes de duplicidade, fuso UTC/BRT, falha de rede, dado antigo, atualização e integridade de D1.
- G3: URL pública real, teste em celular e desktop, linha do gráfico confrontada com dados persistidos, monitoramento de atraso e execução sem PC pessoal.
- G7 parcial para a primeira entrega: relatório de consumo R$ 0, limites e degradação quando excedidos.

Critério de aceite: **site real e operacional, não somente mockup, arquivo HTML ou screenshot**, com dados hidrológicos oficiais válidos e timestamp rastreável. Publicação de layout demonstrativo antes do G1 só com aviso de demo, sem usar a expressão 'monitoramento em tempo real'.

## Trabalho sem desperdício de franquia

Executar investigação, código, testes e documentação no CHAT normal e Git/GitHub; Work apenas se uma operação de navegador/conta realmente não for possível pelos conectores disponíveis. Preservar o repositório existente e as alterações locais em main. Toda mudança segue branch/PR, sem promoção automática.

## Estado ao registrar esta decisão

- Confirmação da prioridade: **DECIDIDO**.
- Protótipo offline do projeto: pré-existente, testes prévios relatados como 10/10 PASS (não reexecutados nesta decisão).
- Conexão SACE/ANA e cron em produção: **NÃO HOMOLOGADOS**.
- URL pública: **NÃO PUBLICADA**.
- Boletim e previsão: **POSTERGADOS COMO PRODUTO PÚBLICO**, sem cancelar pesquisa independente.
