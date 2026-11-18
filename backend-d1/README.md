# P-B02 | D1 e Worker | Ensaio isolado REV00

Node 24 e Python 3 para o exportador opcional. A branch parte do commit B01
`849ada72ac0698fd32ae56f3b9673f75055bc50d`. Abra o PR do B02 contra
`feat/p-b01-collector-staging` para revisar somente o delta do backend.

## Verificação local

Na pasta `backend-d1`:

```sh
npm ci
npm test
```

O teste compila o Worker com Wrangler em dry-run e executa Worker, RPC e D1
localmente com Miniflare. A migração `migrations/0001_staging.sql` cria
capturas, observações e auditoria com índices. A suíte usa diretório
temporário e apenas bytes sintéticos. `wrangler.jsonc` usa um ID fictício,
desabilita workers.dev e URLs de preview, e mantém a lista de crons vazia.
A cadência de 15 minutos é candidata e depende de autorização e dimensionamento.

## Importação e retomada

`Staging.importTrial(capture, rows, rawEvidence)` é uma entrada RPC para
binding privado. A interface HTTP oferece somente GET/HEAD em
`/snapshot.v1.json`. O JSON versionado também pode ser usado offline.
A resposta usa `Cache-Control: no-store` e independe do D1.

A captura registra tipo, origem, estação, aquisição UTC, referência privada,
SHA-256 dos bytes e do manifesto e tamanho. O importador verifica os bytes
recebidos. O manifesto é referenciado pelo hash fornecido pelo produtor de
confiança. Os bytes ficam no arquivo privado de evidência. A unidade e o status
de origem ficam associados à variável, com relógio bruto preservado e campos
operacionais nulos. REST simulado e levantamento manual usam origens distintas
e validação de URL oficial sem credenciais nem query. A qualificação do
levantamento manual e a associação verificável dos registros à evidência
continuam a cargo do operador autorizado. A validação estrutural não é aceite
hidrológico.

Para transferir observações já normalizadas do B01, sem ler nem reprocessar
o XML como fonte de observações:

```sh
python export-b01.py /caminho/privado/g1_v2.sqlite3 SHA256 captura/original.xml > .wrangler/envelope.json
npm run import:local -- .wrangler/envelope.json /caminho/privado/original.xml .wrangler/ensaio
```

Crie previamente `.wrangler` se ainda não tiver executado a suíte. O exportador
lê o SQLite em modo somente leitura e exige as três variáveis por registro.
O arquivo bruto serve para conferir o hash. Mantenha o envelope e os bytes
fora do Git. Para ensaio com manual/REST, use a estrutura de
`fixture()` em `staging.test.mjs`, agrupando as observações em `rows`.

Cada lote de até 40 linhas e evidência de até 128 KiB usa uma transação D1
para gravar proveniência, auditoria, observações e selecionar o readback.
A chave é fonte, estação, instante bruto e variável. Divergências de valor,
unidade ou QC preservam o original e registram os hashes recebidos e retidos.
O readback recalcula hashes da observação, do valor e da proveniência. O
`batch_sha256` é estável sob reordenação das linhas de um mesmo lote. Um
reenvio após falha ou recibo perdido conserva as observações e audita cada
tentativa. Uma importação maior abrange vários lotes. Em caso de interrupção,
repita o mesmo comando e reconcilie os recibos pelo hash. Um conflito requer
revisão da evidência, sem promoção automática.

O ensaio força falha de capacidade via trigger para provar rollback e testa
os limites da aplicação. A quota do serviço hospedado e a política de
retenção da auditoria devem ser validadas antes de qualquer operação
recorrente. [Limites oficiais do D1](https://developers.cloudflare.com/d1/platform/limits/).

## Classificação

- **PASS local.** D1 persistente emulável, replay idempotente, auditoria e
  conflito, recuperação, readback e Worker com snapshot em HOLD.
- **PARCIAL.** API real e processo de verificação de levantamento manual
  pendentes de validação de fonte. O binding recebe envelopes normalizados
  em ensaio. O adapter HTTP autenticado e a configuração D1 remota ainda
  dependem de credenciamento, validação de payload e aceites do projeto.
- **HOLD.** Publicação operacional, cron e boletins. O snapshot tem
  `current=null`, `history=[]`, `historical_reference=null`,
  `forecast.probabilities=null`, `stale=true` e `publication_allowed=false`.
