# NÍVEL RDGV — Monitor comunitário do Rio Doce

Projeto comunitário de software livre para acompanhamento hidrológico do Rio Doce em Governador Valadares, Minas Gerais, Brasil.

**English:** Community-oriented open-source software for river-level monitoring, data provenance, visualization and responsible hydrological forecasting in Governador Valadares, Brazil.

## Propósito

- Reunir observações de fontes oficiais, com procedência, unidade, horário e validade.
- Facilitar a compreensão pública do nível do rio e das estações a montante.
- Separar rigorosamente medidas observadas, dados históricos e previsões ainda não validadas.
- Desenvolver uma infraestrutura reprodutível e auditável para contribuir com o monitoramento comunitário.

## Estado e limites

A branch `main` contém a demonstração inicial offline (REV00). As demais branches e pull requests contêm evoluções e candidatos experimentais que exigem sua própria validação. A existência desses artefatos não comprova implantação, previsão homologada ou uso operacional.

A amostra histórica incluída na demonstração **não é uma leitura atual**. Não use este software como fonte exclusiva de decisões de segurança. Para avisos oficiais, consulte o [SGB/SACE](https://sace.sgb.gov.br/doce/) e a Defesa Civil.

## Executar localmente

Requisitos: Python 3.11 ou compatível. Na raiz do repositório:

```bash
cd prototype
python -m pip install -r requirements.txt
python scripts/build_demo.py
python -m unittest discover -s tests -v
python -m http.server 8000 --directory public
```

Abra http://localhost:8000. A demonstração funciona sem envio de boletins ou autorização a serviços de terceiros.

## Arquitetura

- `prototype/src/`: validação, identificação temporal, transformação e geração de snapshots.
- `prototype/public/`: dashboard estático e dados demonstrativos.
- `prototype/tests/`: testes offline.
- `docs/`: arquitetura, fontes e decisões técnicas.

## Contribuir

Leia [CONTRIBUTING.md](CONTRIBUTING.md). Melhorias em qualidade de dados, acessibilidade, testes, documentação e transparência da previsão são bem-vindas. Reporte vulnerabilidades conforme [SECURITY.md](SECURITY.md).

## Licença e fontes

O código original e sua documentação estão sob [licença MIT](LICENSE). Dados e outros materiais de terceiros conservam seus respectivos direitos e condições de uso; não são relicenciados por este projeto. Cite as fontes originais, respeite suas condições e não publique informações privadas.
