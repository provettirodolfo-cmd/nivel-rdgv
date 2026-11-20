# NIVEL RDGV | P0 | DECISÃO VISUAL APROVADA E HANDOFF | REV01 | 19/11/2026 18:06 BRT

## Ato de Rods e alcance exato

Pergunta recebida: **“esse mapa horizontal e essa organização dos painéis são o caminho visual que você quer seguir?”**.

Resposta de Rods: **“Sim”**.

**DECISÃO:** o **mockup programável REV01** é aprovado como **direção visual de implementação**: mapa horizontal estilo metrô, ramificações/confluências dos rios, estações e legenda lateral, organização dos painéis, CPRM/SAAE lado a lado e adaptação mobile. A proposta é tecnicamente codificável em HTML/CSS/SVG/JS, sem gerador de imagem.

**NÃO APROVADO NESTA DECISÃO:** aceite final da página codificada integrada ao PR #7, exatidão pixel a pixel, homologação dos dados/fórmulas, publicação do frontend na URL pública ou avanço a P1/P2. Essas decisões seguem condicionadas ao resultado técnico e ao aceite de Rods em desktop e iPhone.

Esta decisão é posterior à crítica da REV03 e prevalece onde houver conflito com ordens para reproduzir literalmente um render conceitual impossível. A imagem 2 original continua como referência de linguagem, mas o mockup programável REV01 escolhido é a base factível para a implementação.

## Artefatos aprovados como direção, não como publicação operacional

- HTML programável REV01: https://drive.google.com/file/d/185qwulPpaG5vbeU_I9gUiV956JbDR9_q/view
- Captura desktop: https://drive.google.com/file/d/1aBxmjcKsGniYb7bqpcBli8AzL-7-Qlnb/view
- Captura mobile: https://drive.google.com/file/d/1u5tUnXTOTF6f1V1Uvf59x_Fbcc_9pYwl/view
- Handoff precedente: https://drive.google.com/file/d/10M_LuHWxNmRBK7YoSEGb1znkKkIqQfBH/view

O HTML REV01 é um snapshot estático/autocontido, com dados congelados do SGB/SACE, sem operação contínua. Não tratá-lo como produção ou valor atual.

## Baseline e continuidade

Repositório: https://github.com/provettirodolfo-cmd/nivel-rdgv, PR #7, branch `feat/mvp01-b-sace-d1-api-metro`. HEAD observado na consulta imediata: `21834f96f12ec1f9d186c96ff8fb25d4e6591da7`, após um registro documental REV04. Revalidar antes de criar commits.

Plano canônico: `docs/04_PLANO_ATIVIDADES.md`, ordem P0 → P1 → P2. Pastas habituais: `Meu Drive/GPT/NIVEL RDGV/docs` e `docs/P0_PREVIA_PRIVADA`. Não criar pasta alternativa. Produção atual intocável sem aceite final.

**Estado:** `P0_DIRECAO_VISUAL_APROVADA`; integração ao aplicativo real e aceite final **PENDENTES**, `HOLD_ACEITE_VISUAL` para publicação. Próxima tarefa P0 é agora executável, sem pedir novamente se o mapa horizontal é a direção desejada.

## Destino do próximo executor

- **Projeto:** NIVEL RDGV
- **Título exato do chat executor:** `NIVEL RDGV | 20261119-1747 | P0 | ADEQUAR MOCKUP PROGRAMAVEL E INTEGRAR PREVIA |`
- **Quando enviar:** na próxima passagem elegível da Porrada pelo projeto, após verificar com “Mostrar mais” que não existe execução P0 equivalente ativa; retomar o executor proprietário quando existir, sem duplicação.

## PROMPT CONSECUTIVO INTEGRAL

NIVEL RDGV | 20261119-1747 | P0 | ADEQUAR MOCKUP PROGRAMAVEL E INTEGRAR PREVIA |

PROJETO: NIVEL RDGV
PRIORIDADE: P0, implementação do layout programável aprovado como direção visual.

DECISÃO NOVA DE RODS (19/11/2026, 18:06 BRT): Rods respondeu “Sim” à pergunta “esse mapa horizontal e essa organização dos painéis são o caminho visual que você quer seguir?”. Portanto, estão APROVADOS COMO DIREÇÃO VISUAL o mapa horizontal estilo metrô, a distribuição dos painéis e sua adaptação mobile apresentados no mockup programável REV01. Esta é a orientação vigente para corrigir o desvio da REV03. Não confundir esse sim com aceite final do HTML integrado ou autorização de publicação na produção.

OBJETIVO: integrar o mockup HTML/CSS/JS/SVG REV01 à aplicação real existente, priorizando mapa horizontal de confluências e estação GV destacada, legenda independente, CPRM/SAAE lado a lado, cartão SAAE, quatro faixas horizontais coloridas da Defesa Civil e estrutura do gráfico/resumo, com responsividade mobile. Entregar a prévia executável privada para inspeção final de Rods.

FONTES E BASELINE: mockup programável em https://drive.google.com/file/d/185qwulPpaG5vbeU_I9gUiV956JbDR9_q/view; capturas https://drive.google.com/file/d/1aBxmjcKsGniYb7bqpcBli8AzL-7-Qlnb/view (desktop) e https://drive.google.com/file/d/1u5tUnXTOTF6f1V1Uvf59x_Fbcc_9pYwl/view (mobile); repositório https://github.com/provettirodolfo-cmd/nivel-rdgv; PR #7 https://github.com/provettirodolfo-cmd/nivel-rdgv/pull/7; branch remota feat/mvp01-b-sace-d1-api-metro; último HEAD observado antes deste registro 21834f96f12ec1f9d186c96ff8fb25d4e6591da7 (REVALIDAR); Plano de Atividades docs/04_PLANO_ATIVIDADES.md. Fontes operacionais: mvp/stations.mjs, /api/stations, /api/snapshot. Handoff anterior: https://drive.google.com/file/d/10M_LuHWxNmRBK7YoSEGb1znkKkIqQfBH/view.

EXECUÇÃO:
1. Verificar HEAD, PR, worktree, estado de execução concorrente e recuperar o HTML REV01 e este aceite. Usar “Mostrar mais” para localizar executor ativo e não duplicar despachos.
2. Incorporar os componentes codificados do mockup na worktree do PR #7, reutilizando HTML/CSS/SVG/JS existentes e preservando API/Worker/D1/cron, sem copiar dados congelados para produção.
3. Alimentar oito estações exclusivamente com leituras oficiais válidas; identificar hora da medição e da consulta, indisponibilidade e leitura antiga. Sem inventar tendências, nível SAAE, valores de referência, faixas oficiais, estatísticas ou histórico.
4. Manter estrutura gráfica de 24 h/48 h/7 dias/30 dias, mas reservar homologação e publicação do histórico operacional para P1. Preservar código e testes existentes.
5. Testar em desktop 1536 e 1440 px e mobile 390 px, ausência de overflow, estados sem dados, dados antigos, condições de fonte conflitante e controles. Não usar Playwright CLI; usar operadores MCP/CDP disponíveis.
6. Renderizar capturas reais e comparar com a proposta programável REV01 aprovada como direção, corrigindo diferenças relevantes de mapa e organização. Disponibilizar HTML autocontido em Drive privado ou preview HTTPS efetivamente autenticado, acessível no desktop e iPhone.
7. Publicar código/commits no PR #7 e handoff real no local habitual Meu Drive/GPT/NIVEL RDGV/docs e docs/P0_PREVIA_PRIVADA, com readback, mantendo histórico e plano atualizados. Solicitar apenas aceite final visual do resultado real, sem repetir decisões sobre a direção.

LIMITES: não publicar na URL oficial antes de aceite expresso do HTML em desktop e iPhone; não alterar backend/produção ou reabrir discussão de réguas; não transformar a imagem 2 em fonte de medições; não criar novo mockup alternativo ou somente handoff.

CRITÉRIO DE CONCLUSÃO DESTA ETAPA: integração de código executada e testada, prévia privada e capturas disponibilizadas, commit GitHub e evidência Drive com leitura de volta. P0 somente concluído após aceite final expresso e publicação oficial autorizada e verificada. Se depender da avaliação final de Rods, registrar HOLD_ACEITE_VISUAL, não acionar P1. Encerrar com próximo prompt completo, projeto, chat e momento de envio, ou o prompt que libere bloqueio concreto.
