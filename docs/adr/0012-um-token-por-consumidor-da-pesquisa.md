# As rotas de pesquisa aceitam um token por consumidor

`POST /api/games/research` e `POST /api/games/research/from-topic` só aceitavam o `internal_secret` conferido contra o `INTERNAL_SECRET`, o segredo que a interface web e o Sistema Estoque já usam. Para pedir pesquisa, o chatbot teria de guardar esse mesmo segredo. A regra do ecossistema é cada serviço ter o seu, e com um segredo compartilhado não dá para cortar o acesso de um consumidor sem cortar o de todos.

**Decisão:** as duas rotas aceitam, em `internal_secret`, **qualquer** dos tokens configurados: o `INTERNAL_SECRET` (consumidor `internal`) ou o `CHATBOT_INTERNAL_SECRET` (consumidor `chatbot`). O contrato não muda: o campo é o mesmo, e token ausente ou errado continua sendo demo na `research` e `401` na `from-topic`.

## Como

- **Um ponto só:** `apiConsumer`, em `src/nest/common/internal-secret.guard.ts`, diz de qual consumidor é o token, e `requestToken` diz de onde ele vem (abaixo). O `InternalSecretGuard` e o `isAuthenticated` da `research` leem dali. É apresentação: autenticação é HTTP, e o use case continua sem saber quem pediu.
- **Comparação em tempo constante** (`src/lib/constant-time-equal.ts`, a mesma do Basic Auth do painel, ADR 0011), contra **todos** os segredos, sempre: parar no primeiro que casa diria pelo tempo de qual consumidor é o token. Antes era `===`, que para na primeira diferença.
- **Revogar é tirar a variável:** sem `CHATBOT_INTERNAL_SECRET`, o token do chatbot deixa de valer e os outros consumidores seguem iguais. O log diz qual consumidor entrou (nunca o token), o que mostra se um token ainda está em uso antes de revogá-lo.
- **O schema** exige 32 caracteres no token do chatbot e recusa o mesmo valor do `INTERNAL_SECRET`: repetido, revogar um derrubaria o outro.

## Alternativas

- **O chatbot usar o `INTERNAL_SECRET`**, com a exceção registrada: nenhum código, mas um vazamento do chatbot exigiria trocar o segredo também na interface web e no Sistema Estoque, ao mesmo tempo.
- **Só o header `Authorization: Bearer`** no lugar do campo no corpo: é o mais comum, mas mudaria o contrato dos consumidores atuais. Desde 2026-11-29 o header é aceito **ao lado** do campo (abaixo), sem tirar o campo de ninguém.
- **Uma lista genérica de tokens** (`RESEARCH_TOKENS=nome:token,...`): escala para muitos consumidores, mas hoje são dois, e o nome no log viria de texto livre do ambiente. Um consumidor novo é uma linha em `CONSUMER_SECRETS` e uma variável.

## Rotas que só o Sistema Estoque chama (2026-11-29)

Entre 28 e 29/11/2026, alguém chamou pela internet, sem token, `POST /api/lists/run` e `POST /api/suppliers/find-new`. As duas respondiam `202` a qualquer um, e o job chamava o Sistema Estoque **com o segredo do price-cd** (`/trades/from-price-researcher`, `/suppliers/prospect`): cerca de 39 fornecedores e Trades de lixo. É um *confused deputy*: a rota pública fazia chamadas autenticadas em nome de quem não se autenticou.

**Decisão:** toda rota que tem efeito fora do price-cd (chamar o Sistema Estoque, comentar no SteamTrades, escrever no Redis além do cache) exige token. A única exceção é o demo da `research`, que não chama o Estoque nem enfileira nada. A tabela de rotas e proteções está no README ("Who can call what").

- `lists/run` e `suppliers/find-new` usam o `InternalSecretGuard`: token ausente ou errado é `401`, conferido **antes** da validação do corpo, e nada é enfileirado (o handler nem roda).
- **Só o consumidor `internal`** (`@AllowedConsumers(["internal"])`). O chatbot não chama essas rotas; aceitar o token dele só aumentaria o que um vazamento do chatbot alcança. O token do chatbot nelas é `401`, com um aviso no log (sem o token). A `from-topic` continua aceitando os dois, porque o chatbot a usa.
- `games/search-id-gamivo` nasceu com a mesma proteção. Ela não grava nada no Estoque, mas ocupa o navegador compartilhado e usa a nossa credencial da Gamivo, e só o Estoque a chama.
- **O token pode vir no header.** O Sistema Estoque já manda `Authorization: Bearer` (`Http::withToken`) para a Descoberta. `requestToken` lê o `Authorization: Bearer <token>` e, sem o header, o `internal_secret` do corpo. Com o header presente, só ele vale: duas fontes somadas dariam duas chances a quem testa tokens. Vale para todas as rotas que autenticam, inclusive a `research` (header errado ali é demo, como token errado no corpo).
- O `internal_secret` no corpo de `lists/run` é aceito e **retirado na validação** (`enqueueRunListSchema`): o pedido validado é o payload persistido na fila, e o segredo nunca vai para o Redis.
- O `EXTERNAL_SECRET` **não** vale aqui: ele é o segredo da direção contrária (price-cd → Sistema Estoque). O Estoque passa a mandar o `INTERNAL_SECRET` nas duas rotas.
- **A porta do container fica no loopback** (`127.0.0.1:5555` no `docker-compose.yml`). O Docker grava as próprias regras de iptables para porta publicada e passa por cima do `ufw`: publicada em `0.0.0.0`, ela estava aberta para a internet sem passar pelo nginx. Quem fala com o serviço (o app do Sistema Estoque, o nginx de `price.carcadeals.com`, o chatbot) usa `http://price-researcher:5555` na rede `sistema-estoque-cd`. O Estoque chamava por `http://host.docker.internal:5555` e foi trocado antes deste deploy: com o bind no loopback, esse endereço não alcança mais o serviço de dentro de um container. `test/unit/infrastructure/docker-compose.test.ts` trava isso.

**Ordem de deploy:** o Sistema Estoque sobe primeiro, mandando o `INTERNAL_SECRET` em `lists/run` (que hoje vai sem token) e em `find-new` (que hoje vai com o `EXTERNAL_SECRET`). O price-cd antes dele quebra as duas funcionalidades com `401`.

## Consequences

- Uma variável nova, `CHATBOT_INTERNAL_SECRET`, no `.env` do price-cd, com o **mesmo valor** no `.env` do chatbot.
- Nenhuma mudança para a interface web. O Sistema Estoque passou a precisar do `INTERNAL_SECRET` em `lists/run` e `find-new` (seção acima).
