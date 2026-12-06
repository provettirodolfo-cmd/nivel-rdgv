# ANA-09 | Estudo de disponibilidade e produtividade
Candidato de homologação. Não é implantação em produção.

- Estação 56850000; braços fixos 40, 60, 30, 20 s, medidos início a início. Sem paralelismo. 90 min acumulados de coleta por braço, excluindo recuperação e pausas locais prolongadas (heurística 120 s).
- Falhas não alteram automaticamente o braço. Sondagens de recuperação em controle previamente arquivado, verificadas por hash, espaçadas em pelo menos 60 s após falha e respeitando Retry-After. Dois retornos válidos consecutivos; sem regravação no acervo.
- HTTP 401/403/429 e respostas 200 inválidas exigem revisão, não tentativa de contornar bloqueio. HTTP 5xx/timeout: recuperação controlada. Estado persistente atômico; requisição interrompida requer reconciliação.
- Métricas: relógios de coleta e espera, primeira falha, primeiro retorno, confirmação, janela de incerteza, intervalos efetivos, latência, chamadas anteriores em 5/15/30/60 min, idade do token estimada pelo cache, bytes recebidos, registros úteis persistidos, produtividade por hora corrida.
- Comparar braços repetidos em horários distintos e rotas/janelas equivalentes. O operador escolhe braço e identificador de rodada; não há troca automática, randomização nem conclusão causal automática. A indisponibilidade observada não equivale à duração exata da queda do servidor.
- Histórico: 01/12/2026 18:13:10–18:34:24 (21m14s), 18:51:47–18:57:57 (6m10s), 19:01:55–19:19:25 (17m30s), eventos watchdog; pausas programadas 30/60/60 s, não intervalos reais. Não demonstra punição ou causalidade.
- Entradas: ANA_COORDINATOR_GV_STUDY_09_CANDIDATE.py --arm 40 --study-id ROUND01; ANA_RECOVERY_GV_STUDY_09_CANDIDATE.py --control-job-id ID_VERIFICADO --arm 40 --study-id ROUND01. Ambos suportam --validate-only. Cada sondagem é acionada separadamente; manter mesmo controle. O coordenador mantém gate de reconciliação do checkpoint e não libera automaticamente jobs incertos.
- Relatório: ANA_STUDY_09_CANDIDATE.py report --state CAMINHO_JSON --arm 40. Estado em LOCALAPPDATA/NRDGV_ANA09_REV06/study_ROUND01_40.json.
- Limites: medição início a início na fronteira do worker (pequeno overhead local), bytes solicitados não mensurados diretamente, volume por parâmetros do job e bytes recebidos; comparação causal e homologação online pendentes. Não alterar produção, main, acervo existente ou checkpoint incerto.

## Orquestracao e retrospectiva
- ANA_STUDY_ORCHESTRATOR_09.py: modo padrao somente status; --online explicito, lock exclusivo do estudo, quatro ordens balanceadas em quatro repeticoes, retoma o mesmo braco apos recuperacao, nao avanca com checkpoint pendente, resposta invalida, falta de progresso ou operacao interrompida. Sondagens automaticas durante RECOVERY; 401/403/429 exigem revisao. Nenhum retry cego do lote.
- ANA_STUDY_PREFLIGHT_09.py: leitura do checkpoint sem mutacao.
- ANA_STUDY_HISTORY_09.py: 323 eventos originais verificados por SHA-256, 54 episodios com inicio PACE_ROLLBACK e recuperacao confirmada; mediana 392,119369 s. Pausas de 30 s: 2 episodios, mediana 825,5229655 s; pausas de 60 s: 52 episodios, mediana 392,119369 s. Nove episodios sem duracao completa. Amostras desequilibradas; sem inferencia causal. Pausa registrada nao equivale ao intervalo efetivo.
- Bloqueio atual: job 2cc43b554cb188da427c7034a50adaf5963b69bc4f5a1dbed2ceb29ad89c8601, RECONCILE_REQUIRED, duas tentativas pre-dados, nenhum manifesto. Reconciliar com prova de recuperacao antes de iniciar nova coleta. Nenhum pedido ANA novo nesta publicacao.
