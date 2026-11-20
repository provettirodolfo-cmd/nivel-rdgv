# NIVEL RDGV | HANDOFF P0 REV05 | INTEGRAÇÃO DO MOCKUP PROGRAMÁVEL | 19/11/2026, 18:30 BRT

## Entrega técnica executada

- **Projeto:** NIVEL RDGV, ordem P0→P1→P2.
- **Comando de retomada:** RETOMADA-PRODUTO-HANDOFF-20261119-V01.
- **Decisão vigente:** Rods aprovou como direção visual em 19/11/2026 o mapa horizontal tipo metrô e a organização dos painéis do mockup programável REV01. O “Sim” anterior não equivale ao aceite final da página.
- **Incremento material:** integrada a estrutura do mockup programável REV01 a `mvp/site/index.html` e `mvp/site/p0.css`, com novo `mvp/site/p0-live.js` para leitura dinâmica oficial SGB/SACE. Mapa SVG de três ramos, oito estações e legenda lateral; GV em destaque; CPRM/SAAE lado a lado; cartão SAAE e quatro faixas horizontais da Defesa Civil; histórico P0 como estrutura visual sem pontos sintéticos, gráficos P1 ainda reservados.
- **Backend:** /api/snapshot e /api/stations usados como fontes; Worker, D1, cron e frontend em produção **NÃO ALTERADOS**. Nova versão ainda exige aceite e autorização de publicação.
- **Bug corrigido na execução:** leitura de /api/snapshot omite `reading.checked_at`, utiliza `checked_at` no envelope. O validador adaptado usa o horário adequado por contrato, rejeita medições futuras e fonte inválida. Teste real confirmou nível e 8/8 cotas.
- **Commit de código confirmado no remoto:** `de3cb20247b3f9b9f397ae5ec318ce90e9cd8d52`, PR #7 https://github.com/provettirodolfo-cmd/nivel-rdgv/pull/7, branch `feat/mvp01-b-sace-d1-api-metro`. HEAD do PR precisa ser reconsultado após este handoff documental.

## Evidências de execução e testes

- **HTML REV05 autocontido:** https://drive.google.com/file/d/1-txei-gAysvs1Z3ehgdxfygLjQhqso5D/view
- **Desktop 1536 × 864:** https://drive.google.com/file/d/1sfUsMgKFRAU2FLQs44LKivq-x8PDh2f0/view
- **Desktop 1440 × 900:** https://drive.google.com/file/d/1xlLSbrp1x2tZ6HCZ5uZEYJXG930isHBs/view
- **Mobile emulado 390 × 844:** https://drive.google.com/file/d/1bjdxQsRMUr5LDb2g0BovRbPJuCNl9hBz/view
- **Logs Node:** https://drive.google.com/file/d/1vljdXbAeSJj1yQiHV5KeJ8-6HR5FCqxj/view
- **Logs Edge/CDP:** https://drive.google.com/file/d/1arhK_sMnOdNVg5jYIcnVSBxSwvYB650L/view
- **Pasta habitual:** https://drive.google.com/drive/folders/1om-B5loaHGvEnZzsl4Tq-IO5gEv0wuor
- **HTML SHA-256:** `f6374b8ac474b895e6166a98b06d22c2b1f7288670691c9f3fa183bee3513135`; 46.156 bytes.
- **Verificação na máquina:** gravação/readback SHA-256 idênticos para HTML, três capturas e dois logs.
- **Testes Node:** 42 PASS, 0 FAIL, 9 SKIP.
- **Testes Edge CDP:** PASS em desktop 1536, 1440, mobile 390, sem overflow, oito leituras válidas, ausência de requisições externas na prévia, filtro visual 48h, estado de snapshot indisponível. Não foi usado Playwright CLI.
- **Snapshot imutável:** 19/11/2026, 18:26 BRT (data da congelamento da REV05; não é cotação atual). A medição GV usada no arquivo é anterior. Na produção futura, dados serão consultados pela API.
- **Teste iPhone físico:** NÃO executado. A emulação 390 px não substitui o aceite do usuário em seu aparelho.

## Estado e continuidade

**P0_INTEGRADO_REV05 / HOLD_ACEITE_VISUAL**. O código integrado, os testes e a prévia privada foram entregues, mas faltam inspeção final de Rods no computador e iPhone, eventuais ajustes e aprovação expressa para promoção à URL oficial. Não despachar deploy ou iniciar P1 enquanto esse gate não ocorrer. A fonte canônica P0→P1→P2 continua sendo `docs/04_PLANO_ATIVIDADES.md`.

**Publicação deste handoff:** `docs/HANDOFF_P0_MOCKUP_PROGRAMAVEL_INTEGRADO_REV05_20261119-1830.md` no PR #7 e no local habitual `G:\Meu Drive\GPT\NIVEL RDGV\docs`. Registrar e conferir readback/hash após gravação.

## Próxima atividade principal, prompt integral

**Projeto:** NIVEL RDGV

**Título exato do chat executor:** `NIVEL RDGV | 20261119-1830 | P0 | AVALIAR REV05 E PUBLICAR APOS ACEITE |`

**Quando enviar:** somente após Rods examinar o HTML REV05 no desktop e iPhone e manifestar correção ou aceite. Não abrir chat duplicado enquanto P0 estiver sob execução.

NIVEL RDGV | 20261119-1830 | P0 | AVALIAR REV05 E PUBLICAR APOS ACEITE |

PROJETO: NIVEL RDGV
PRIORIDADE: P0, aceite visual da versão integrada e eventual publicação após autorização.

QUANDO ENVIAR: depois que Rods inspecionar a prévia REV05 no computador e no iPhone e comunicar ajustes ou aprovação expressa do HTML integrado. Não despachar automaticamente antes desse retorno, não duplicar executor P0 e não considerar o “Sim” anterior sobre a direção visual como aprovação de deploy.

OBJETIVO: consolidar os ajustes indicados por Rods ou, havendo aceite expresso desktop + iPhone e autorização de publicação, promover o frontend P0 aprovado ao Worker existente, verificar leitura de retorno na URL oficial, sem recriar infraestrutura.

DEPENDÊNCIAS E FONTES:
- Mockup programável REV01 aprovado como direção visual: https://drive.google.com/file/d/185qwulPpaG5vbeU_I9gUiV956JbDR9_q/view
- HTML integrado REV05 para revisão: https://drive.google.com/file/d/1-txei-gAysvs1Z3ehgdxfygLjQhqso5D/view
- Captura desktop 1536: https://drive.google.com/file/d/1sfUsMgKFRAU2FLQs44LKivq-x8PDh2f0/view
- Captura desktop 1440: https://drive.google.com/file/d/1xlLSbrp1x2tZ6HCZ5uZEYJXG930isHBs/view
- Captura mobile 390: https://drive.google.com/file/d/1bjdxQsRMUr5LDb2g0BovRbPJuCNl9hBz/view
- GitHub PR #7: https://github.com/provettirodolfo-cmd/nivel-rdgv/pull/7; branch feat/mvp01-b-sace-d1-api-metro; código integrado commit de3cb20247b3f9b9f397ae5ec318ce90e9cd8d52 (revalidar HEAD).
- Plano canônico docs/04_PLANO_ATIVIDADES.md; pasta habitual Drive Meu Drive/GPT/NIVEL RDGV/docs/P0_PREVIA_PRIVADA.
- API existente /api/stations, /api/snapshot; mvp/site/index.html, p0.css, p0-live.js; gerador mvp/p0-build-preview.cjs; teste CDP mvp/p0-cdp-check.cjs.

EXECUÇÃO:
1. Recuperar exatamente o feedback visual de Rods e conferir o HEAD atual e a conversa executora proprietária por Mostrar mais. Não reabrir aprovação da DIREÇÃO visual já concedida.
2. Se houver ajustes, corrigir diretamente HTML/CSS/SVG/JS do PR #7 e refazer preview privada, com confronto real desktop/mobile. Não publicar até aceite expresso do resultado revisto.
3. Se houver aprovação final de ambas interfaces e autorização de publicação, fazer preflight da configuração vigente, sem reprovisionar D1, Worker ou cron. Usar o caminho de publicação já documentado no próprio projeto e preservar produção até a transição.
4. Publicar SOMENTE o frontend aprovado quando autorizado e verificar URL oficial de produção com níveis, fontes, 8 estações, responsividade e ausência de dados fictícios; registrar hashes, commit e readback.
5. Executar testes Node e Edge CDP, conferir falhas de leitura, origem da medição e da consulta. Não confundir atualização de tela com nova medição de SGB/SACE.
6. Publicar handoff real e prompt consecutivo na pasta HABITUAL de docs e GitHub, com leitura de volta. Somente após P0 concluído abrir P1 para integrar histórico real já desenvolvido.

LIMITES: não copiar números estáticos do mockup para produção, não inferir níveis SAAE nem faixas da Defesa Civil, não ativar P1 antes do P0, não criar controlador/documentação paralela, não usar Playwright CLI, não enviar boletins/cadastros, não interromper a produção atual sem necessidade.

CRITÉRIO DE CONCLUSÃO: aceite visual expresso de Rods desktop + iPhone, frontend aprovado publicado na URL oficial mediante autorização, leitura de retorno e testes PASS, handoff publicado. Se Rods ainda não avaliou ou pediu ajustes, registrar HOLD_ACEITE_VISUAL, agir apenas sobre ajustes autorizados e devolver o HTML atualizado. Encerrar com próximo prompt integral e destino, para P1 se e somente se o P0 estiver materialmente concluído.
