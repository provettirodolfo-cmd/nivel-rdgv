# 08 | Repositórios e preservação | NIVEL RDGV | REV01

## Identidade
- Nome oficial: NIVEL RDGV.
- Google Drive: Meu Drive / GPT / NIVEL RDGV.
- URL Drive: https://drive.google.com/drive/folders/1VYbeGKt_CMcQBt3UYqTFSolZhn0vL1Q6
- GitHub (privado): https://github.com/provettirodolfo-cmd/nivel-rdgv
- Worktree Windows: C:\Users\prove\source\repos\nivel-rdgv
- Git branch: main.
- Baseline original preservada: fa68340, Monitor Rio Doce GV REV00.
- Nova revisão REV01: renomeação, Drive oficial, vínculo GitHub, proteção da configuração privada e dependência tzdata para testes no Windows.
- Workflow: validação manual em .github/workflows/validacao-manual.yml, sem execução agendada.

## Fontes de verdade
1. GitHub: código e versões, mediante commits, revisão e testes.
2. Google Drive: cinco documentos-base, notas técnicas, checkpoints, cópia do código e configuração privada segregada.
3. Site público (futuro): somente dados processados publicados e componentes sem dados pessoais.

## Segurança
- Nunca publicar lista de destinatários, credenciais, dados residenciais ou tokens no GitHub ou dashboard.
- A configuração em `privado/destinatarios.json` pertence apenas ao Google Drive privado e não ao Git.
- A pasta interna `.git` fica no worktree local, fora da sincronização do Drive.
- A publicação do código não implica homologação da coleta hidrológica, previsão ou envio de boletins.
- O ZIP em `originais/` é evidência histórica, não a versão operacional.

## Situação atual
- Git local e repositório GitHub: implantados e sincronizados.
- Pasta oficial do Drive: criada, sincronizada e verificada.
- Testes offline no Windows: 10/10 PASS; JavaScript: sintaxe PASS.
- Coleta SACE operacional, site público, previsão homologada e e-mails reais: pendentes.
