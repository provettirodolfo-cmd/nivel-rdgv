# HANDOFF P0 REV04 | CORREÇÃO DE FIDELIDADE VISUAL | 19/11/2026

## Identificação e despacho

- **Projeto:** NIVEL RDGV
- **Prioridade:** P0, antes de P1 (histórico) e P2 (continuidade).
- **Chat executor exato:** NIVEL RDGV | 20261119-1731 | P0 | CORRIGIR FIDELIDADE AO MOCKUP APROVADO |
- **Destino:** projeto NIVEL RDGV, criar/retomar conversa executora pela rotina normal da Porrada (usar **Mostrar mais** para localizar conversas existentes, não apenas links fixos).
- **Quando enviar:** próxima passagem da Porrada com este P0 elegível, desde que não exista execução equivalente em curso; não abrir duplicatas.
- **Objeto:** corrigir código já criado até que o dashboard apresente COMPOSIÇÃO, TOPOLOGIA VISUAL e ESTILO fiéis à imagem 2 aprovada por Rods. Não repetir uma entrega genérica de HTML.
- **Estado:** REV03 foi codificada e testada, mas **REPROVADA QUANTO À FIDELIDADE** por comparação direta de Rods em 19/11/2026. **P0 NÃO CONCLUÍDO**; não há autorização de publicar novo layout.

## Referências indispensáveis: imagens fornecidas por Rods

A mensagem de Rods de 19/11/2026 contém duas imagens, cuja ordem é vinculante:

1. **Imagem 1:** dashboard REV03 efetivamente entregue (screenshot original 1463 × 1208), visual atual indevido. **Original PNG publicado e confirmado no Drive:** https://drive.google.com/file/d/1pWyhtdFhlDosL81nrGKDgpf8ESP1U9Sq/view. Captura REV03 adicional: https://drive.google.com/file/d/1nkExnbr0xHrdSdVp8ozsMgf6U32KEPVE/view
2. **Imagem 2:** **MOCKUP VISUAL ORIGINAL APROVADO**, 1536 × 864, **original PNG publicado e confirmado no Drive:** https://drive.google.com/file/d/1t0iv57vB_YBkasH_FEJiv2KJOzPQxAfu/view. Esta é a REFERÊNCIA VINCULANTE para proporções, composição, hierarquia, cores, curvas, mapa e gráfico. Não pedir a Rods que reenvie: abrir o PNG no Drive e comparar a cada captura.

**Crítico:** imagem 2 representa DESIGN, não comprovação de medições, estações ou calibração. Não copiar 2,86 m, 3,64 m, +0,78 m, tendência verde, pontos do histórico, cotas e faixas da Defesa Civil como fatos. Não declarar paridade visual sem acesso real à imagem 2. A instrução posterior específica de Rods de colocar CPRM e SAAE lado a lado também continua válida: adaptar SOMENTE a região dos dois referenciais com mínima alteração da composição aprovada, sem usar isso como justificativa para inventar layout alternativo, nem eliminar o cartão branco de comparação do SAAE.

## Diagnóstico comparativo: desvio de produto

| Elemento | Imagem 1, entregue | Imagem 2, aprovada | Diretriz corretiva |
|---|---|---|---|
| Cabeçalho | Azul relativamente uniforme, ícone ≋, escala pequena | Gradiente azul marinho→azul vivo, ondas ciano maiores, título de presença forte, horários/ícone info | Reproduzir gradiente, marcas, proporções e respiros do mockup |
| Principal esquerdo | Card alto com duas caixas de mesmo peso e muito texto | Card azul compacto, nível com peso visual dominante, ondas de água e tendência lateral | Reestruturar hierarquia; preservar CPRM/SAAE lado a lado apenas como adaptação explícita solicitada |
| Cartão SAAE | Frase “Sem estimativa” e descrição neutra | Leitura/projeção em destaque à esquerda, painel método em azul à direita, nota no rodapé | Reproduzir composição; sem inventar estimativa; rotular ausência ou R01 restrita |
| Defesa Civil | Grade 2×2 neutra, sem barras | Blocos horizontais coloridos em quatro linhas, badge de situação destacada | Refazer quatro bandas com fundo colorido proporcional ao mockup; sem aplicar limiares não homologados |
| Mapa | Percurso sinuoso em grande área azul-claro, sem painel próprio de legenda | Diagrama linear/horizontal dos tributários em confluência com Rio Doce, estações alinhadas, legendas laterais e cidade/ponte/montanhas | **SUBSTITUIR** a composição SVG por mapa-metrô horizontal como na referência, preservando dados reais e topologia comprovada |
| Legenda | Rodapé textual | Quadro vertical à direita dentro da área de mapa, símbolos para estação/localização/rios/confluência/tendência | Implementar legenda em painel vertical independente, sem dados inventados |
| Histórico | Quadro vazio central dominante, pouco tratamento de eixos | Gráfico com eixos/linhas horizontais, área sob curva, pontos, rótulos e resumo visual robusto | Reproduzir espaço, linhas, tipografia e resumo; sem fabricar série ou validar P1 antecipadamente |
| Proporções | Mapa vertical, seção histórica comprimida, esquerda excessivamente alta | Mapa panorâmico, cards esquerdos compactos, histórico largo e resumo claramente destacado | Calibrar proporções especialmente em 1536 e 1440 px |
| Móvel | Responsivo, mas desenho diferente do aprovado | Mesma linguagem do mockup adaptada para 390 px | Testar desktop e mobile reais; não basta zero overflow |

**Erro decisório anterior:** a entrega REV03 foi apresentada como implementação fiel apesar de substituir a linguagem do mapa e outras decisões visuais. Este handoff não autoriza repetir simplificação, mockup alternativo, somente documentação ou reenquadramento do objetivo.

## Baseline técnica e preservação

- GitHub: https://github.com/provettirodolfo-cmd/nivel-rdgv
- PR #7 (draft, manter como eixo): https://github.com/provettirodolfo-cmd/nivel-rdgv/pull/7
- Branch remota: `feat/mvp01-b-sace-d1-api-metro`
- HEAD atestado antes deste handoff: `3a1c4138ca9dc3f4892b816b386104d89ce842b1`. Reconsultar HEAD e worktrees ANTES de gravar para evitar concorrência.
- Código REV03: commit `50878f628fbb8b123a7350daf248e5dda3d505a0`.
- Worktree anterior: `C:\Users\prove\source\repos\nivel-rdgv-P0-preview`, branch local `feat/p0-mockup-fiel-20261119`, havia apenas `mvp/.p0-artifacts/` não rastreada.
- Arquivos prioritários: `mvp/site/index.html`, `mvp/site/p0.css`, `mvp/site/p0-dashboard.js`; gerador `mvp/p0-build-preview.cjs`; teste Edge CDP `mvp/p0-cdp-check.cjs`; código API existente `mvp/site/app.js`.
- Estações reais: `mvp/stations.mjs`, `/api/stations`, `/api/snapshot` (oito estações, com diferentes rios). Não substituir nomes reais pelas nove estações ilustradas no mockup.
- Prévia REV03 privada (HTML autocontido): https://drive.google.com/file/d/12MAaEOu-ndOcXruI5kf7jQIdGOgnPUKL/view
- Captura desktop REV03: https://drive.google.com/file/d/1nkExnbr0xHrdSdVp8ozsMgf6U32KEPVE/view
- Captura mobile REV03: https://drive.google.com/file/d/1e2_-oweI_MjxRpIB4E3qqXkQhYqxZoqM/view
- Teste Node REV03: 42 PASS, 0 FAIL, 9 SKIP; Edge CDP 1440 × 900 e 390 × 844 PASS, sem overflow, ausência de requisições externas e fallback indisponível verificados. Esses testes atestam comportamento, **não** fidelidade ao mockup.
- Plano canônico: `docs/04_PLANO_ATIVIDADES.md`, P0→P1→P2.
- Drive usual: `G:\Meu Drive\GPT\NIVEL RDGV\docs` e `docs/P0_PREVIA_PRIVADA`.
- Produção existente: https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev/ **INTOCÁVEL SEM ACEITE EXPLÍCITO DE RODS**.

## Não negociáveis de implementação

1. Primeiro ler a IMAGEM 2 original; fazer comparação visual com captura atual. A prioridade é fidelidade de forma, não inventar trabalho administrativo.
2. Refazer o mapa como **diagrama horizontal estilo metrô**: tributários entrando à esquerda, Rio Doce prosseguindo à direita, marcação de confluência, estações com círculos/níveis, legenda vertical à direita, GV em destaque, tratamento gráfico de cidades e relevo. A topologia e nomes devem vir do cadastro real, não da ilustração.
3. Refazer Defesa Civil com faixas coloridas de largura completa e cartão SAAE com valor/metodologia em painéis como imagem 2. Se não houver leitura ou limiares oficiais, mostrar ausência sem perder desenho.
4. Ajustar cabeçalho, card principal, fontes, alturas, largura, sombras, ícones, ondas, espaços, gráfico e resumo para se aproximar perceptivelmente da imagem 2. Evitar texto novo que ocupe o espaço da composição. Método detalhado pode ficar em disclosure.
5. A série histórica funcional permanece reservada a P1: em P0 deve haver a moldura/estrutura visual, com estados indisponíveis honestos. Nenhuma tendência de queda/alta sem pelo menos duas leituras compatíveis e distintas. R01 CPRM − 1,44 m é apenas exploratória na faixa 3,38–3,65 m; não aceitar +0,78 m ilustrativo.
6. Não usar Playwright CLI. Verificação real com Edge via CDP/operadores MCP já usados no projeto. Cobrir 1536 × 864, 1440 × 900 e 390 × 844; estado vazio, antigo e sem tendência; confrontar screenshots com a imagem 2, idealmente por sobreposição em mesma escala.
7. Gerar HTML autocontido privado ou preview HTTPS realmente autenticado, disponibilizar na pasta `docs/P0_PREVIA_PRIVADA`, capturas desktop/mobile e documentação breve. Preservar API/D1/cron/Worker; sem deploy de frontend à produção até aceite de Rods.

## Critério de conclusão e bloqueios

**Este pacote corretivo está tecnicamente completo** somente quando HTML/CSS/SVG forem reescritos com visual próximo à imagem 2, as capturas comparativas de desktop e mobile estiverem revisadas, os testes passarem, não houver valores inventados e código/evidências estiverem publicados no GitHub e Drive, com readback. Distinga entrega técnica de conclusão P0.

**ESTADO VIGENTE AGORA: `CORRECAO_VISUAL_REV04_EM_ABERTO`.** Não bloquear a Porrada como se restasse exclusivamente aceite de Rods: há desenvolvimento visual material obrigatório. Após a entrega corrigida, passar a `HOLD_ACEITE_VISUAL` até que Rods inspecione e aprove expressamente no computador e no iPhone e autorize publicação oficial. Depois publicar e verificar a URL; só então iniciar P1 e posteriormente P2.

**Publicação de handoff mandatória** ao finalizar execução na estrutura habitual deste projeto, inclusive prompt consecutivo completo, salvo decisão pendente de Rods que impeça a próxima ação. Não declarar que a Porrada recebeu ou consumiu o handoff sem readback do próprio despachante.

---

# PROMPT CORRETIVO INTEGRAL, PRONTO PARA ENVIAR

**PROJETO:** NIVEL RDGV

**CHAT EXECUTOR EXATO:** NIVEL RDGV | 20261119-1731 | P0 | CORRIGIR FIDELIDADE AO MOCKUP APROVADO |

**QUANDO ENVIAR:** próxima passagem da Porrada no projeto NIVEL RDGV, após conferir ausência de execução equivalente ativa por Mostrar mais; usar a conversa já proprietária se houver, sem duplicidade.

**PRIORIDADE:** P0. Corrigir a REV03 para que o dashboard se pareça, em proporções e linguagem gráfica, com a IMAGEM 2 aprovada por Rods. A IMAGEM 1 representa o resultado incorreto. As duas imagens foram anexadas à mensagem comparativa de Rods de 19/11/2026 e estão preservadas no Drive: **Imagem 1 incorreta** https://drive.google.com/file/d/1pWyhtdFhlDosL81nrGKDgpf8ESP1U9Sq/view; **Imagem 2 aprovada** https://drive.google.com/file/d/1t0iv57vB_YBkasH_FEJiv2KJOzPQxAfu/view. Esta última é a evidência visual vinculante. Não entregar mais uma interpretação minimalista.

**OBJETIVO PRINCIPAL:** substituir os elementos divergentes de HTML/CSS/JS/SVG, com foco prioritário no mapa em estilo metrô horizontal (confluências, segmentos, estações, legenda à direita e silhueta urbana), depois nos cartões SAAE/Defesa Civil, no card azul, no cabeçalho e na composição de gráfico/resumo. Reproduzir ao máximo a IMAGEM 2 sem inventar medições, faixas, estações, tendências, estatísticas ou conversões. Preservar pedido posterior de Rods de CPRM/SAAE lado a lado na região de comparação, sem descaracterizar o restante.

**BASE:** PR #7, `feat/mvp01-b-sace-d1-api-metro`, HEAD inicial `3a1c4138ca9dc3f4892b816b386104d89ce842b1` (revalidar); worktree `C:\Users\prove\source\repos\nivel-rdgv-P0-preview`; `mvp/site/index.html`, `mvp/site/p0.css`, `mvp/site/p0-dashboard.js`, `mvp/p0-build-preview.cjs`, `mvp/p0-cdp-check.cjs`; `docs/04_PLANO_ATIVIDADES.md` REV01; fontes oficiais `/api/snapshot`, `/api/stations` e `mvp/stations.mjs`. Evidência/Drive: `Meu Drive/GPT/NIVEL RDGV/docs/P0_PREVIA_PRIVADA`.

**EXECUÇÃO (7 ETAPAS):**

1. Recuperar as duas imagens de Rods e montar comparação visual real: IMAGEM 1 não conforme, IMAGEM 2 alvo. Confirmar estado atual do PR #7, worktree e arquivos para não sobrescrever executor concorrente.
2. Refazer o SVG do mapa em diagrama horizontal tipo metrô conforme IMAGEM 2, com tributários e confluências verificáveis, oito estações do cadastro oficial, círculo de GV, legenda lateral e decoração urbana/relevo. Nunca reproduzir as nove estações ilustrativas da IMAGEM 2 como se fossem reais.
3. Refazer composição dos cartões e cabeçalho: card principal com nível dominante, azul e ondas; SAAE com quadro de comparação/método; Defesa Civil com quatro bandas cromáticas horizontais; preservar orientação posterior CPRM e SAAE lado a lado no comparativo, sem redundância desnecessária.
4. Refazer o componente visual do histórico e o resumo do período (eixos, grades, símbolos, espaços, alturas), mantendo valores e pontos como indisponíveis enquanto P1 não for homologada; conservar o código já implementado de P1 sem ativá-lo.
5. Testar responsividade (1536, 1440 e 390 px), zero overflow, duas réguas, ausência/antiguidade, horários originais, oito estações, estados de leitura e origem; executar testes Node e validação de tela Edge CDP ou Playwright MCP, SEM Playwright CLI.
6. Capturar o resultado desktop/mobile, confrontar visualmente com a IMAGEM 2 e corrigir diferenças materiais de mapa, composição, proporções, cores e tipografia até deixar de ser um layout alternativo. Publicar prévia HTML autocontida na pasta privada já existente, sem Cloudflare público ou D1 de produção.
7. Commitar no PR #7, sincronizar evidências e plano no Google Drive, publicar o handoff material no local habitual com readback, entregar URL privada e capturas para aceite de Rods; marcar `HOLD_ACEITE_VISUAL` sem declarar P0 concluído ou avançar a P1.

**LIMITES:** nenhuma publicação do novo design na URL pública sem aceite expresso desktop + iPhone; nenhum provisionamento ou modificação de coleta, Worker, D1 e cron; não reabrir discussão de réguas ou calibração; não criar valores fictícios; não substituir atividade por documentação, nova metodologia ou promessa de trabalho; não despachar executor duplicado.

**CRITÉRIO DE CONCLUSÃO DA CORREÇÃO:** implementação real e testes PASS; capturas lado a lado com IMAGEM 2 demonstram fidelidade de composição e topologia visual, ainda que os dados exibam honestamente indisponibilidade; arquivos/commits/preview e Drive persistidos com leitura de volta. **P0, como prioridade completa, exige aceite expresso e deploy posterior autorizado.** Após finalizar as correções técnicas, se a única pendência remanescente for aprovação visual, entregar capturas e HTML e registrar `HOLD_ACEITE_VISUAL`, sem disparar P1. **Antes das correções, manter `CORRECAO_VISUAL_REV04_EM_ABERTO` e não atribuir bloqueio ao usuário.**

**CONTINUIDADE:** após aceite e publicação autorizada de P0, prioridade seguinte P1: integrar e publicar histórico oficial 24 h, 48 h, 7 dias e 30 dias. O executor deve encerrar com prompt consecutivo integral, com destino e quando enviar, ou bloqueio concreto se depender de Rods.
