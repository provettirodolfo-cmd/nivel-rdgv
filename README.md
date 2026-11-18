# Monitor Rio Doce GV | REV00 | 18/11/2026

Projeto comunitário gratuito de monitoramento e previsibilidade do Rio Doce em Governador Valadares, MG.

## Estado comprovado

- Investigação documental de fontes oficiais: realizada, com referências no inventário.
- Topologia hidrológica mínima: confirmada no relatório SAH Doce 2021–2022, não revalidada para operação em 2026.
- Protótipo do dashboard com dado histórico verdadeiro identificado: implementado e testado localmente, **não publicado**.
- Simulação de boletim sem SMTP: implementada para pré-visualização, **não enviada**.
- Extração estruturada automática SACE/ANA: **não homologada**; rede externa indisponível no ambiente local desta sessão.
- Cota residencial de 5,30 m e conversão SAAE/CPRM: **NÃO CALIBRADAS**.
- Modelos probabilísticos: **NÃO VALIDADOS**.
- Site e coletor em produção: **NÃO IMPLANTADOS**.

## Documentos principais

1. `docs/01_ARQUITETURA.md`
2. `docs/02_PLANO_DIRETOR.md`
3. `docs/03_PLANO_REVISAO_E_ACEITE.md`
4. `docs/04_PLANO_ATIVIDADES.md`
5. `docs/05_PLANO_DE_PROMPTS.md`

Complementos: `06_INVESTIGACAO_FONTES.md` e `07_CHECKPOINT_REV00.md`.

## Demonstração totalmente offline

```bash
cd prototype
python scripts/build_demo.py
python -m unittest discover -s tests -v
python -m http.server 8000 --directory public
# abra http://localhost:8000
```

A demonstração sinaliza expressamente que a única leitura de 270 cm, às 13h15 de 18/11/2026, é **histórica**, não atual. Não são exibidas curvas de tendência, probabilidade, cotas convertidas ou riscos residenciais sem dados validados.

## Governança

- Código público sem destinatários, tokens SMTP ou senhas.
- Dados pessoais de envio ficam apenas em configuração privada fora do repositório.
- Git / GitHub / Visual Studio e revisão por mudanças controladas. Não criar outro serviço ou controlador só para cumprir documentação.
- A maioria das atividades é executável no CHAT normal. Work só para operação realmente indisponível no CHAT.

Fontes e data de consulta estão nos documentos. Este pacote não constitui alerta oficial.
