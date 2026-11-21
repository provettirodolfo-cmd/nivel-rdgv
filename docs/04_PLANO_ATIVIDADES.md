# NIVEL RDGV | PLANO DE ATIVIDADES | ADENDO REV02 | 20/11/2026

**DECISÃO POSTERIOR, ESCOPO EXTRAORDINÁRIO:** Rods determinou execução imediata de P2 para corrigir consumo Cloudflare D1 e migrar a persistência integral ao Google Drive, com D1 apenas espelho do site. Esta ordem técnica posterior prevalece sobre a fila P0/P1/P2 **para contenção do incidente de D1 e migração do armazenamento**, sem considerar P0 visual aprovado para nova publicação e sem iniciar P1 prematuramente. Preservar as outras prioridades da tabela REV01 abaixo.

P2, subetapas materiais: (a) corrigir recibos/projeções redundantes; (b) guardar no Google Drive baseline histórico com SHA e provar restore; (c) conciliar novos dados por incrementos idempotentes; (d) ativar OAuth Google seguro, agendamento cloud sem PC e mestre Drive a cada 15 minutos; (e) ativar espelho Drive→D1 exclusivamente dos dados públicos; (f) homologar falhas, restart, duas janelas de cron e métricas de gravação gratuitas; (g) handoff real com próximo prompt. Estado 20/11/2026: **(a), (b), (c) concluídos em código e evidência**, primeiro ciclo real pós-reset FINISHED, site voltou a atualizar 2,27 m; **(d), (e), (f) ainda pendentes**, sem credenciais OAuth configuradas nem desativação do armazenamento integral legado em D1. Referências: `docs/P2_DRIVE_MASTER_BOOTSTRAP_RUNBOOK_REV01.md`, commits `f294269`, `600ccac`, `e9d5f93`, `a0049dc`; handoffs REV03/REV04 na pasta habitual. Não duplicar executor, verificar Mostrar mais, manter IA00 intacta.

---

# NIVEL RDGV | ORDEM CANÔNICA DE ENTREGA | REV01 | 19/11/2026

> **Instrução vigente de Rods, prevalente sobre o REV00 abaixo e sobre handoffs antigos.** A tabela REV00 é histórico documental, **não** é a fila executiva atual da Porrada. Não reiniciar frentes antigas ao concluir uma prioridade.

## Fila de entrega estritamente ordenada

| Prioridade | Entrega material | Condição observável de conclusão | Estado em 19/11/2026 |
|---|---|---|---|
| **P0** | Implementar em HTML/CSS/JS os mockups web/desktop e mobile já aprovados; disponibilizar **prévia privada** navegável nos dois dispositivos; colher ajustes; obter aceite **expresso** de Rods nas duas interfaces; **depois** publicar o novo layout na URL pública existente | URL/HTML privado acessível nos dois dispositivos, aceite de Rods e readback da versão oficial após publicação autorizada | **P0_INTEGRADO_REV05 / HOLD_ACEITE_VISUAL**. Em 19/11/2026, Rods aprovou como direção o mockup programável REV01. Integrado ao código real no commit `de3cb20247b3f9b9f397ae5ec318ce90e9cd8d52`, com HTML privado REV05 e testes desktop/mobile PASS. Falta inspeção final e aceite expresso de Rods (desktop + iPhone) antes de promover o frontend à produção. Não iniciar P1. Produção inalterada |
| **P1** | Integrar e publicar a curva histórica **já desenvolvida** (24 h, 48 h, 7 dias, 30 dias), com dados e datas reais; preservar os commits e testes existentes | `/api/history` e gráfico/filtros operacionais na URL oficial, sem dados inventados | **PENDENTE**, executar após P0 concluído |
| **P2** | Validar continuidade operacional real do serviço existente: ciclos recorrentes de 15 minutos, persistência, crescimento da série, distinção medição/consulta, falhas, recuperação e disponibilidade | Evidência de múltiplos ciclos e consultas independentes, sem prometer medição nova se SGB/SACE não publicar | **PENDENTE**, executar após P1 concluído |

### Evidências P0 (19/11/2026, implementação codificada)

- PR #7: https://github.com/provettirodolfo-cmd/nivel-rdgv/pull/7. Implementação REV02 histórica no commit `b48410a`; interface P0 REV03, gerador offline e testes de navegador no commit `50878f628fbb8b123a7350daf248e5dda3d505a0`.
- Prévia privada via Google Drive (sem implantação HTTPS Cloudflare Access): https://drive.google.com/file/d/1Bofgh73_0Vzna2jROmjJcXy5m5dtoC8-/view. Arquivo HTML autocontido, snapshot oficial congelado; SHA-256 `188f535fd6c9ca1c959f4e9202a06177c23ab7555ddfd33144c8e28a6058b86d`.
- Capturas reais: desktop https://drive.google.com/file/d/19SyUdTKvKVTD5_k_wrrHa2y0nuEokmBd/view e mobile https://drive.google.com/file/d/1qkj1_606q0o9kuXkt4KI0aKU7SiSDswR/view.
- Verificação Playwright/Edge: 1440 × 900 e 390 × 844, sem overflow horizontal nem requisições externas no HTML offline. API histórica não acionada em P0. Node: 42 PASS, 0 FAIL, 9 SKIP.
- Revisão focal P0 REV02 em 19/11/2026: conforme marcação de Rods, os valores SGB/CPRM e SAAE/Defesa Civil foram movidos lado a lado para a área principal escura, preservados também em layout mobile. Prévia offline separada: `NIVEL_RDGV_P0_PREVIA_OFFLINE_REV02.html`, SHA-256 `7494d5ec554746d81e00e5b03258ce5b72aa790033d2d5fdfc225cfb8e5ea127`; capturas `NIVEL_RDGV_P0_DESKTOP_REV02.png` e `NIVEL_RDGV_P0_MOBILE_REV02.png` no Drive `docs/P0_PREVIA_PRIVADA`. Playwright verificou ordenação horizontal em ambas as larguras, ausência de overflow e ausência de requisições externas.
- Revisão focal P0 REV03 (19/11/2026): implementados cabeçalho azul, CPRM/SGB e SAAE/Defesa Civil lado a lado, comparativos SAAE/Defesa Civil, mapa SVG das oito estações reais e estrutura visual do histórico com resumo sem pontos inventados. HTML autocontido em `docs/P0_PREVIA_PRIVADA/NIVEL_RDGV_P0_PREVIA_OFFLINE_REV03.html`; SHA-256 `784f163cbc9aa8582a3ad41b2c99ac3a3460676d700a7e24bd278f03d741c22b`. Capturas `NIVEL_RDGV_P0_DESKTOP_REV03.png`, `NIVEL_RDGV_P0_MOBILE_REV03.png`. CDP/Edge real 1440 × 900 e 390 × 844 PASS, sem overflow horizontal, sem consultas externas, leitura válida/antiga, CPRM/SAAE lado a lado, fallback sem dados e filtro visual 48 h. Node: 42 PASS, 0 FAIL, 9 SKIP. Implementação no PR #7 pelo commit `50878f628fbb8b123a7350daf248e5dda3d505a0`, sem mudança na produção. Prévia privada: https://drive.google.com/file/d/12MAaEOu-ndOcXruI5kf7jQIdGOgnPUKL/view. Capturas: desktop https://drive.google.com/file/d/1nkExnbr0xHrdSdVp8ozsMgf6U32KEPVE/view; mobile https://drive.google.com/file/d/1e2_-oweI_MjxRpIB4E3qqXkQhYqxZoqM/view. Referência gráfica original não recuperada como arquivo nesta execução: fidelidade de pixel ainda não atestada.
- **HISTÓRICO REV04 (SUPERADO PELA REV05):** A REV03 foi reprovada por Rods por divergências visuais. A correção de direção foi decidida depois com o mockup programável REV01 e implementada na REV05, portanto não reexecutar o despacho REV04. Preservadas as fontes visuais originais: https://drive.google.com/file/d/1t0iv57vB_YBkasH_FEJiv2KJOzPQxAfu/view e https://drive.google.com/file/d/1pWyhtdFhlDosL81nrGKDgpf8ESP1U9Sq/view. O bloqueio vigente é somente o aceite visual REV05; nenhum deploy público ou P1 antes do aceite.

- **DECISÃO POSTERIOR VINCULANTE (19/11/2026 18:06 BRT):** Rods respondeu **SIM** à pergunta se o mapa horizontal e a organização dos painéis do mockup programável REV01 eram o caminho visual a seguir. A proposta REV01 em https://drive.google.com/file/d/185qwulPpaG5vbeU_I9gUiV956JbDR9_q/view deve ser usada como baseline codificável para corrigir a REV03 e integrar ao PR #7, em vez de reabrir debate visual. O conteúdo é referência de design; números congelados, relações estimadas e históricos não podem ser inventados. Registro com prompt consecutivo: `docs/NIVEL_RDGV_DECISAO_P0_DIRECAO_VISUAL_APROVADA_HANDOFF_20261119-1806.md`. Continua pendente o aceite final do HTML integrado e a autorização de publicação.

- **REV05 integrada e disponível para inspeção (19/11/2026 18:30 BRT):** commit de código `de3cb20247b3f9b9f397ae5ec318ce90e9cd8d52`, mockup programável REV01 transposto para HTML/CSS/SVG e conectado à API SGB/SACE por `mvp/site/p0-live.js`. HTML privado https://drive.google.com/file/d/1-txei-gAysvs1Z3ehgdxfygLjQhqso5D/view, capturas desktop https://drive.google.com/file/d/1sfUsMgKFRAU2FLQs44LKivq-x8PDh2f0/view e mobile https://drive.google.com/file/d/1bjdxQsRMUr5LDb2g0BovRbPJuCNl9hBz/view. Node: 42 PASS/0 FAIL/9 SKIP; Edge CDP 1536,1440,390 PASS e sem overflow; snapshot offline sem requisições externas. Capturas emuladas não significam teste físico de iPhone. Handoff com prompt consecutivo: `docs/HANDOFF_P0_MOCKUP_PROGRAMAVEL_INTEGRADO_REV05_20261119-1830.md`. **P0 segue em HOLD_ACEITE_VISUAL**; sem publicação na produção e sem P1.

### Frentes resolvidas e fora da fila

- A publicação inicial do dashboard SGB/SACE com 8 estações, Worker, D1 e Cron Cloudflare já foi comprovada e **não** deve voltar à fila como implantação do zero.
- A discussão anterior sobre as três réguas SAAE, Defesa Civil e CPRM/SGB foi dada por **resolvida** por Rods para fins de priorização; **não** recriar automaticamente uma atividade P2 de calibração ou levantamento dessas réguas. Não transformar essa decisão em afirmação técnica de que referenciais altimétricos foram homologados; eventuais valores calculados precisam explicitar fonte, regra e natureza relativa.
- Cadastro, boletins, e-mails, previsões e outras frentes do REV00 permanecem fora do escopo ativo e não são sucessores automáticos de P2.

### Regra de continuidade para a Porrada e executores

1. Após **cada entrega concreta**, conferir esta fila canônica e o estado real mais recente (código, PR, Drive, resultado de execução), nunca escolher tarefas por ordem de chegada de handoff antigo.
2. Continuar na **menor prioridade ainda incompleta**, selecionando a menor atividade técnica que entregue incremento de produto. Não fazer handoff, parecer, gate ou reconciliação circular sem necessidade material.
3. **P0 tem um bloqueio de autorização obrigatório:** antes da aprovação visual **desktop e mobile** de Rods, permitir somente desenvolvimento e prévia **privada**, com acesso protegido (URL não listada não equivale a privado). **Não publicar novo layout oficialmente nem concluir P0** por testes automatizados apenas.
4. Quando a atividade atual terminar, emitir no próprio chat um handoff completo **somente se houver próximo passo concreto e autorizável** para a Porrada consumir, com ID P0/P1/P2, título exato da conversa executora, momento, dependências, fontes, limite e aceite. Se depender só do aceite visual de Rods, declarar `HOLD_ACEITE_VISUAL` e entregar link/HTML revisável, sem despachar deploy nem inventar autorização.
5. A aprovação do mockup estático já ocorreu, mas **não equivale** a aprovação do HTML em desktop/mobile nem do deploy.
6. Não duplicar chat executor já ativo nem sobrescrever trabalho em andamento. Preserve GitHub/Visual Studio e sincronização Google Drive, sem credenciais, cron de preview ou escrita na base de produção.
7. Se Rods alterar prioridades, a decisão explícita mais recente passa a prevalecer imediatamente.

---

## Histórico: Plano de Atividades REV00 (18/11/2026), não usar como fila atual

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

## Frentes independentes para execução imediata

A01 (acesso a dados), A02 (topologia), A03 (infraestrutura), C01 (site offline) e D01 (preview) podem prosseguir em paralelo. Bloqueio de acesso SACE não deve interromper layout, contratos ou testes offline. A01 não autoriza publicação de leitura histórica como atual.

## Política Work

Criar missão Work apenas com: ID, justificativa da indisponibilidade de acesso pelo CHAT, link/arquivo/código, escopo estreito, passos, resultado e prova de aceite. Não remeter a totalidade do projeto ao Work. Operações externas já disponíveis por conectores no CHAT devem permanecer no CHAT.

## Dependência de produção

Não habilitar envio automático nem cron externo sem G1/G2 e cota gratuita verificada. Não colocar lista privada em repositório público. Não promover site de demonstração a boletim operacional por alterar texto de interface.
