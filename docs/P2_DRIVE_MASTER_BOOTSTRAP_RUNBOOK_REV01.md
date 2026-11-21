# NIVEL RDGV | P2 | Bootstrap do mestre Drive, contrato reduzido D1 | REV01
Data: 20/11/2026. Status: bootstrap verificado; sincronização em nuvem de 15 minutos AINDA NÃO HABILITADA.

## Decisão vinculante de Rods
O armazenamento integral durável pertence ao Google Drive. D1 é apenas espelho operacional da janela pública 24h/48h/7d/30d e snapshots de oito estações. O backup D1 sozinho não constitui implementação do mestre.

## Incremento implementado e testado
- `mvp/d1-drive-bootstrap.mjs`: lê export SQL integral verificado, importa em SQLite isolado, confere integridade, cria arquivo fonte recuperável, partições JSONL por tabela/mês/estação, manifesto SHA-256 por arquivo, totais por tabela, checkpoint imutável por SHA da fonte. Repetição do mesmo backup reutiliza o snapshot sem novas gravações.
- `mvp/d1-drive-bootstrap.test.mjs`: restauração completa, verificações de hashes, revisões e corpo bruto, reexecução idempotente e rejeição de partição adulterada.
- `mvp/drive-d1-projector.mjs`: contrato puro `nivel-rdgv.drive-to-d1-delta.v1` que compara projeção imutável arquivada com export local do espelho e devolve somente linhas novas/corrigidas da janela <=720h. Não escreve no D1, não modifica interface.
- `mvp/drive-d1-projector.test.mjs`: 0 alterações para dados idênticos e 1 delta quando ocorre revisão oficial.
- Bootstrap D1 real: `G:\Meu Drive\GPT\NIVEL RDGV\originais\BANCO_MESTRE_SACE\D1_BOOTSTRAP_5583296be321420d7f23`, 30.654 registros de 13 tabelas, 50 partições, SHA manifesto `e125d10cbe9f42621bb883d6faafd2a704c4a060d9b71a32e348e04bbcc09917`.
- Readback offline do bootstrap: PASS e `PRAGMA integrity_check = ok`. Drive cloud confirmou manifesto, partições, arquivo SQL fonte.
- Projeção contra o próprio backup mestre: 1.032 registros elegíveis, 0 operações de escrita (clone idêntico), janela 720 horas.

## Limites observados, não declarar conclusão antecipada
- A confirmação do Drive provou o conteúdo inicial mas NÃO a rotina permanente independente de PC.
- Na produção Cloudflare: `wrangler secret list` retornou `[]`. Não existem credenciais OAuth refresh e client secret para o Google Drive configuradas, tampouco sincronizador de serviço.
- Sem autenticação/renovação reais, não é admissível representar a via Drive->D1 como ativa, executar uma exclusão do D1, interromper cron ou transferir o caminho operacional para a nova via.
- O cron Cloudflare */15 permanece a fonte de atualizações do site até a transição comprovada, sem e-mails.
- Ainda é necessário reconciliar cada coleta posterior ao snapshot de 20/11/2026 e atualizar o acervo sem depender do notebook.
- Qualquer futura depuração de cota deve medir `rows_written` incluindo índices e comprovar dois ciclos automáticos reais. O patch focal PR10 evita recibos/projeções repetidos; dados brutos continuam em D1 até transferência segura.

## Execução segura restante
1. Integrar o autenticador Google no Worker/serviço autorizado usando OAuth refresh token rotacionável protegido por secrets, sem versionar segredo e sem misturar credenciais de ChatGPT ou sessão local. Manter escopo mínimo e identificador da pasta mestre oficial.
2. Fazer coletor autônomo e armazenamento incremental `observation-version.v1` e `raw-evidence.v1` direto no Drive, hash+checkpoint+recovery para oito estações.
3. Habilitar o projector Drive->D1 com leitura de manifesto autenticada, banco em staging, `UPSERT` somente de valores alterados, preservando publicações 24h/48h/7d/30d e leitura CPRM.
4. Conciliar os dados pós-bootstrap de D1 sem apagamento, promover somente após testes de restart, falhas de Drive/D1, custo de 96 ciclos/dia e readback Cloudflare de cron/API.
5. Só então proceder a retenção reduzida no D1, sem apagar evidência antes de prova de recuperação integral via Drive.

Proibição: sem nova arquitetura paralela, sem colocar máquina local como executor permanente, sem plano pago, sem inventar medição, sem alterar P0 aprovado, sem sobrescrever worktree IA00 modificada.

## Adendo de reconciliação incremental após retomada, 20/11/2026
- O primeiro cron pós-reset (21h BRT, slot 2026-11-21T00:00:00Z) terminou FINISHED com started_at 00:00:44.917Z e finished_at 00:01:16.803Z.
- A API voltou de 233 cm (medição 09h15) para 227 cm (medição oficial 20h15), confirmada em coleta direta SGB/SACE de oito estações com 8/8 publicadas.
- Comparação D1 antes/depois: ciclos 123->124; raw evidence 400->408 (+8); receipts 27.261->27.609 (+348); revisões 1.032->1.380 (+348); projeções 1.032->1.380 (+348). Incremento inclui backlog de 11h, não é custo do ciclo regular de 15min.
- Export remoto posterior: `G:\Meu Drive\GPT\NIVEL RDGV\evidencias\D1_P2_POSTHOTFIX_20261120_210202.sql`, 23.306.528 bytes, SHA-256 `79ABABB553DDCCB92CEB6455C073275EE55C28F2A746E325DD8FE6093FE883ED`.
- `mvp/d1-drive-increment.mjs` produziu, a partir do snapshot mestre anterior e do D1 posterior, somente 1.053 novas linhas e oito atualizações de checks, sem copiar novamente a tabela integral de recibos, em 41 partições JSONL e novo manifesto imutável. Readback reconstituiu integralmente o SQL posterior em SQLite isolado, com hashes e contagens equivalentes.
- Incremento Drive real: `G:\Meu Drive\GPT\NIVEL RDGV\originais\BANCO_MESTRE_SACE\D1_INCREMENT_5583296be321_79ababb553ddccb9`.
- URL cloud: https://drive.google.com/drive/folders/1QRME0hmBzu7CUvpcJDKYD393P7GIx313. Conector Drive confirmou manifesto e 41 partições no cloud.
- SHA-256 manifesto delta: `2fd221d94e55341ec2115d0a0605cd4b2c03d8eb230bb70fb2909064369ed5fb`.
- Teste do incremento: duplicar o mesmo input gera reused=true, sem escrita; alterações ao histórico anterior bloqueadas; adulteração de partição rejeitada.
- Isso prova conciliação incremental manual pontual e recuperação, mas a coleta/gravação mestre Drive independente de computador local segue pendente por ausência de autenticação OAuth em nuvem. A produção D1 ainda armazena o histórico bruto; não pode ser reduzida até cloud end-to-end comprovado.

## Adendo de transporte cloud seguro, sem ativação, 20/11/2026
- `mvp/drive-cloud-transport.mjs` implementa renovação OAuth segura por POST `https://oauth2.googleapis.com/token` com variáveis `GDRIVE_OAUTH_CLIENT_ID`, `GDRIVE_OAUTH_CLIENT_SECRET` e `GDRIVE_OAUTH_REFRESH_TOKEN` protegidas, sem expor valores em URLs ou Git. Está em branch isolada, não carregado pelo Worker publicado.
- Upload `multipart/related` para Drive API v3, arquivo imutável com nome/id de pasta explícitos e `appProperties.sha256`, detecção de nome já existente, SHA no readback do conteúdo, conflito sem overwrite. Cada partição máximo 4,8MB; limites reais do plano gratuito e autorização de acesso à pasta principal devem ser demonstrados antes de uso contínuo.
- `mvp/drive-cloud-transport.test.mjs`: 3/3 testes com resposta HTTP simulada, refresh/token sem vazamento de URL, nova partição+readback+replay idempotente e colisão de nome bloqueada; suíte integrada 67/67 PASS. **Não é prova de OAuth real concedido**. Requer consentimento do usuário ao cliente Google instalado/escopo adequado e guarda dos segredos em Cloudflare, sem credenciais em chat. Verificar que a pasta existente foi explicitamente concedida ao cliente antes de tentar upload, e não assumir que `drive.file` permite ler automaticamente arquivos criados por outro aplicativo.
