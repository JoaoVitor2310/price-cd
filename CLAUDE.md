# Price CD — Análise da Base de Código

## O que o projeto faz

Serviço Node.js que automatiza a pesquisa de preço e popularidade de jogos para revendedores. Recebe uma lista de **nomes de jogos** e os **critérios de pesquisa** — um preset nomeado (`src/domain/games/search-presets.ts`) com sobrescritas campo a campo. O sistema:

1. Busca cada jogo no SteamCharts para obter o pico de jogadores em 24h (popularidade) — se o critério `lookupPopularity` do preset pedir; jogo que o SteamCharts não conhece vale popularidade 0.
2. Descarta quem não alcança nem o **menor** tier de popularidade — antes do preço, para poupar o AllKeyShop. O tier só corta: com mínimo 0 ninguém sai, nem o jogo sem dados.
3. Pesquisa o melhor preço no AllKeyShop para os jogos qualificados — antes, consulta o cache de preço (Redis, 1h); só os misses abrem o navegador. O cache guarda o dado bruto (melhor preço + se há oferta na Gamivo), nunca o resultado filtrado por um preset. Ver `docs/adr/0008-cache-de-preco-em-redis.md`.
4. Descarta quem não tem oferta na Gamivo (se o preset exige), quem não passa do Preço mínimo negociável ou do tier de popularidade **da faixa do seu preço** (até o limite / acima dele).
5. Cria a Trade no Sistema Estoque, ou devolve os jogos na resposta (demo e entrega `respond`). Com `currency` no pedido, a Trade nasce **com oferta** (`POST /api/trades` do Estoque, que decide a oferta e devolve o uuid); com `webhook_url`, quem pediu recebe o Resultado da pesquisa assinado com HMAC ao final. Ver `docs/adr/0010-webhook-do-resultado-da-pesquisa.md`.

Há também fluxos assíncronos que raspam o SteamTrades e rodam o mesmo pipeline com os seus presets: "lists" (aceita um Steam ID e revisa as Listas do Fornecedor, preset `lists`), a Descoberta de Fornecedores (preset `suppliers`) e a pesquisa a partir do link de um tópico (`POST /api/games/research/from-topic`, preset `lists`), que usa a fila, a Trade com oferta e o webhook da pesquisa. A decisão dos presets está em `docs/adr/0007-presets-de-pesquisa-moram-no-price-cd.md`.

## Papel do Claude neste projeto

Atue sempre como arquiteto de software sênior com conhecimento profundo de Node e clean architecture.
- Questione decisões quando houver práticas consolidadas no mercado que apontem em outra direção
- Proponha soluções que o Node oferece, sempre respeitando as camadas de clean architecture
- Explique o raciocínio antes de implementar — nunca apenas execute sem contextualizar
- Quando o Node oferecer algo relevante, apresente o que ele resolve, onde vive nas camadas e qual o custo de usá-lo
- Todo código novo deve respeitar a separação de camadas: `Domain → Application → Infrastructure → Apresentação`. Nunca coloque lógica de negócio fora do Domain ou Application, nunca deixe o Domain conhecer o Node, nunca deixe um Use Case conhecer HTTP
- Ao sugerir onde um novo arquivo deve viver, justifique com base na camada correta da arquitetura
- Sempre gerar testes para cada alteração feita no projeto e só aceitar depois de executar os testes e passarem todos.

### Idioma no código

**Todo código é em inglês** — nomes de `describe`/`it`, identificadores, mensagens de erro, strings de asserção, dados de fixture. Português fica **exclusivamente** em comentários explicativos e na documentação `.md`.

Única exceção: string que reproduz literalmente uma saída de produção (ex.: a mensagem `"Erro no corpo da requisição: ..."` que `lists-legacy-error.filter.ts` devolve hoje). Nesse caso o português é o contrato, não escolha — e merece comentário dizendo isso.

### Git

**Nunca rode `git commit`** (nem `--amend`, nem `git commit-tree`), mesmo que peçam para "commitar" no meio de uma tarefa. O dono do projeto faz todos os commits e decide como dividi-los. O trabalho do Claude termina com o working tree pronto: código, testes passando, documentação viva atualizada. Quando ajudar, sugira como separar os commits (mensagens e arquivos).

O resto do git o Claude pode fazer: branch, stage, push e PR pelo `gh`, com três cuidados:

- **Todo merge na `main` vai para produção** (`deploy.yml` roda em cada push na `main`). O ruleset "Pass Tests" bloqueia o push direto na `main` e exige o check "Run tests" e merge por squash. Mesmo assim, o branch de trabalho nunca rastreia `origin/main`: crie com `git switch -c <branch>` a partir do `HEAD`, ou com `--no-track` quando partir de `origin/main`. O push é sempre `git push -u origin <branch>`, nunca um `git push` sem destino, e nunca `--force`.
- **Para abrir um PR, use a skill `/pr-open`.** Ela só faz o push e abre o PR depois de o dono confirmar o título e a descrição.
- **A revisão que vale para abrir o PR é a `/pr-review`**, que confere a mudança contra as regras escritas deste repositório. A skill `code-review` de `.agents/skills/` é outra coisa: a revisão em dois eixos (padrões e spec) que o `/implement` roda no fim, contra a issue. Ela não substitui a `/pr-review`.

### Documentação viva

Toda documentação `.md` do projeto é **viva**: deve ser atualizada na mesma alteração que a tornou desatualizada, nunca "depois". Documentação errada é pior que documentação ausente — ela é lida como verdade, entra no contexto e propaga o erro. Ao mexer no código, verifique se algum destes arquivos passou a mentir e corrija junto:

| Arquivo | O que guarda | Atualize quando |
|---|---|---|
| `CONTEXT.md` | Glossário do domínio (só termos, sem detalhe de implementação) | Um termo do negócio nasce, muda de significado ou é aposentado |
| `docs/adr/` | Decisões arquiteturais difíceis de reverter | Uma decisão com trade-off real é tomada |
| `docs/IMPROVEMENTS.md` | Backlog de dívida técnica — **só o que falta fazer** | Uma dívida é descoberta ou muda de prioridade. Item resolvido é **removido do arquivo**, não marcado como feito: o backlog não é histórico (para isso existe o git log). Ao remover, renumere os itens seguintes e corrija quem os referenciava por número |
| `docs/wiki/` | Visão de alto nível para leitura não-técnica | Um fluxo, parâmetro ou comportamento visível ao negócio muda |
| `README.md` | Visão geral do projeto + contrato dos endpoints (rota, request, response) | Um endpoint nasce, muda de status code, request ou response |

Quando código e documentação divergirem, **o código é a verdade**: corrija o `.md` e avise explicitamente o que estava errado, em vez de silenciosamente reescrever.

### Puppeteer — referência

Sempre consulte a documentação mais recente antes de implementar qualquer alteração:
**https://pptr.dev/guides/getting-started**

---

## Contexto do negócio

A empresa é a **CarcaDeals** — vende keys de jogos para o consumidor final, comprando mais barato de fornecedores que compram bundles(Humble, Fanatical, Green Man Gaming) diretamente ou conseguem vários jogos através de giveaways ou contato com desenvolvedores.

Esse sistema é um projeto que apenas dá suporte ao sistema princial **Sistema-estoque** — onde fica armazenado todas as keys com os dados necessário(key, jogo, preço de compra, venda, lucro, data, etc).

---

---

## Arquitetura

> **Migração concluída.** O Nest.js é a camada de apresentação e o composition root; o
> Express foi removido. A troca foi feita pelo padrão Strangler Fig, com dois entrypoints
> coexistindo sobre um núcleo compartilhado e um switch de ambiente (`APP_ENTRYPOINT`) como
> cutover e rollback — nada disso existe mais. Conceitos do Nest mapeados a este código em
> `docs/nest-conceitos.md`, decisão em `docs/adr/0004-nest-como-camada-de-apresentacao.md`.
>
> A fronteira de camadas é inegociável. `test/unit/architecture/layer-boundary.test.ts`
> verifica a parte automatizável: `domain/`, `application/` e `helpers/` **nunca** importam
> `@nestjs/*`; `infrastructure/` e `lib/` no máximo `@nestjs/common` (para `@Injectable()`).
> "Regra de negócio nunca vive em `nest/`" continua sendo regra de code review — nenhum teste
> sabe distinguir orquestração de regra.
>
> Consequência prática no wiring: portas são `abstract class` (existem em runtime, então
> servem de token de injeção sem decorator); adapters de `infrastructure/` são registrados
> com `useClass` e podem ter `@Injectable()`; **use cases de `application/` são registrados
> com `useFactory` + `inject`**, porque sem decorator o TypeScript não emite
> `design:paramtypes` e o container não descobre o construtor sozinho.

```
src/
├── main.ts                # Entrypoint único: boota o container Nest (porta PORT)
├── config/                # Schema Zod do ambiente, validado uma vez no boot
├── nest/                  # Apresentação + wiring: módulos, controllers, filters, pipes
│   ├── common/            # AllExceptionsFilter, ZodValidationPipe
│   ├── browser/           # BrowserModule — dono das sessões de Chromium
│   ├── queue-dashboard/   # Painel das filas (Bull Board) + Basic Auth, montado pelo `configureNestApp`
│   └── bump/              # BumpScheduler (@Interval + hooks de ciclo de vida)
├── schemas/               # Schemas Zod + helpers de parse
├── application/<módulo>/  # Camada de aplicação, um diretório por subdomínio
│   ├── use-cases/         # Objetivo completo de um ator (alguém dispara)
│   ├── services/          # Application Service: colaborador reutilizável entre use cases
│   └── ports/             # Portas de dependência (abstract class, inversão de dependência)
├── domain/                # Regras puras: games, lists (ListTopic), suppliers
├── infrastructure/        # Implementações concretas das portas
│   ├── background/        # Filas: BullMQ da pesquisa, dos webhooks e a `BullmqJobQueue` de `lists`/`suppliers` (adapters, payloads persistidos) sobre as peças comuns (`ResumableBullmqWorker`, log de conexão, clientes, conexões) e versões em memória
│   ├── webhooks/          # Envio do webhook: corpo do fio, assinatura HMAC, sender HTTP
│   ├── browser/           # SharedBrowserSession, SuppliersBrowserSession
│   ├── games/             # AllKeyShop, SteamCharts, Redis do cache de preço, Trade sem e com oferta (HTTP)
│   ├── bump/              # Bumper do SteamTrades
│   └── lists/             # SteamTrades fetcher + formatador de resultado
├── lib/                   # Utilidades compartilhadas (puppeteer factory, process tree, dispose, with-timeout)
├── helpers/               # Funções puras de transformação de string + constantes
└── types/                 # Definições de tipos TypeScript
```

A palavra "service" tem o sentido de DDD/clean architecture — colaborador que orquestra portas e domínio, como `application/games/services/price-games.ts`. **Não** o dos tutoriais de Nest (regra + banco), nem o do `src/services/` legado, que era composition root manual e foi removido junto com o Express. Ver `docs/nest-conceitos.md` §9.

Segue uma arquitetura hexagonal leve: o subdomínio `lists` declara portas explícitas (`ListTopicFetcher`, `ListTopicFetcherFactory`, `InactiveListNotifier`, `RunListsRunner`, `GameSearcher`) injetadas no use case pelo container, permitindo testabilidade isolada.

---

## Tecnologias e Padrões

| Tecnologia | Uso |
|---|---|
| Node.js 22 + TypeScript 5 | Runtime e linguagem |
| Express 5 | HTTP server, por baixo do Nest (`@nestjs/platform-express`) — não é dependência direta |
| Zod 4 | Validação de input (body e conteúdo do arquivo) |
| Native fetch (Node 22) | HTTP client (integração com Sistema Estoque) |
| Cheerio | Parse HTML via seletores jQuery-like |
| Puppeteer Real Browser | Automação Chromium com bypass de anti-bot |
| puppeteer-extra-plugin-stealth | Esconde fingerprint do Puppeteer |
| puppeteer-extra-plugin-adblocker | Bloqueia ads para reduzir ruído e acelerar scraping |
| Biome | Linter + formatter (substitui ESLint + Prettier) |
| Nest.js 12 | Camada de apresentação e composition root (`src/main.ts`) |
| tsc-alias | Resolução dos aliases `@/*` no build |
| SWC | Transform dos testes (`unplugin-swc`) e do `npm run dev` (`@swc-node/register`). **Obrigatório**: o esbuild do Vitest e o `tsx` não emitem `design:paramtypes`, e sem essa metadata o Nest injeta `undefined` sem erro no boot — ver ADR 0004 |
| Redis 7 (servidor, `redis:7.4-alpine`) + `redis` 6 (cliente node-redis — numeração independente da do servidor) | Cache de preço do AllKeyShop (ADR 0008). Opcional: sem `REDIS_URL` o app usa um no-op |
| BullMQ 5 + `ioredis` 5, sobre o mesmo Redis 7 do cache (banco 1, AOF) | Filas duráveis da pesquisa autenticada, do Reabastecimento e da Descoberta (ADR 0009) e fila `webhooks`, a entrega do Resultado da pesquisa (ADR 0010). Obrigatória em produção (`QUEUE_REDIS_URL`); fora dela, ausente é fila em memória |
| Bull Board (`@bull-board/api` + `@bull-board/express` 9) | Painel das filas em `/api/admin/queues` (ADR 0011): as quatro filas do banco 1, **somente leitura** (`readOnlyMode`, aplicado no servidor — escrita responde 405), atrás de Basic Auth (`QUEUE_DASHBOARD_USER`/`QUEUE_DASHBOARD_PASSWORD`, comparação em tempo constante). Sem as credenciais ou sem `QUEUE_REDIS_URL`, não é montado (404). Router Express via `app.use`, não controller — por isso o prefixo global não se aplica e o caminho é completo. Conexão de leitura própria, um `Queue` por nome de `queue-names.ts`. O `@bull-board/nestjs` não entrou: exige `@nestjs/bull-shared` |
| Xvfb (Docker) | Display virtual para Chromium headed em containers Linux |

### Padrões de Concorrência

- **SteamCharts**: `Promise.all` em batches de 50 jogos (paralelo dentro do batch, sequencial entre batches).
- **AllKeyShop**: Estritamente sequencial por jogo (uma única página do navegador navegada por vez).
- **Cache de preço** (`CachedPriceFetcher`, decorator do `PriceFetcher` em `application/games/services/`): consulta o Redis em lote antes do AllKeyShop e grava **jogo a jogo**, conforme o AllKeyShop responde (callback `onResult` do `CatalogPriceSource`), com o lote inteiro no fim só como garantia para quem não usa o callback. É o que faz uma pesquisa interrompida e retomada pela fila (ADR 0009) não refazer o que já tinha preço. Só `priced` e `not-found` (resposta definitiva do catálogo) vão para o cache; `failed` (timeout, Cloudflare, HTML inesperado) **nunca**, senão esconderia o jogo pelo TTL. Um preço com oferta da Gamivo e sem `gamivo_id` **é** gravado: sem `API_KEY_GAMIVO` o id nunca sai, e recusar esse caso esvaziaria o cache (ADR 0008). O corte "exigir Gamivo" é do domínio (`partitionByGamivoOffer`), aplicado pelo `PriceGames` depois do cache — por isso a porta `PriceFetcher` não recebe `checkGamivoOffer`, e o AllKeyShop implementa outra porta, `CatalogPriceSource`, que classifica cada jogo em `priced | not-found | failed`. Quem precisa desse desfecho **com** cache usa a porta `PriceLookupFetcher`, implementada pela mesma instância do `CachedPriceFetcher`: é o caso do `FindGamivoIdsUseCase` (`POST /api/games/search-id-gamivo`), em que um `not-found` errado esconde o jogo por 30 dias no Estoque e um preço com oferta e sem `gamivo_id` é `failed`. **Fail-open:** o `RedisPriceCache` nunca lança (cliente com `disableOfflineQueue` + timeout por comando); Redis fora vira miss e o `/api/health` mostra `cache: "down"` com status 200. O `REDIS_URL` vem do `docker-compose.yml`, não do `.env`, porque produção e dev leem o mesmo `.env` e cada um tem o seu Redis. Duas buscas simultâneas do mesmo jogo ainda pesquisam duas vezes (single-flight está no `docs/IMPROVEMENTS.md`).
- **SteamTrades**: Serializado via promise chain global (`steamTradesGate`) para evitar rate limit.
- **Background jobs**: filas independentes por fluxo, para que uma execução longa não trave a outra:
  - `research` (`POST /api/games/research` autenticado): **durável** — porta `ResearchQueue`, adapter `BullmqResearchQueue` sobre o mesmo Redis do cache, no banco `1` (o cache fica no `0`), com o servidor configurado para a fila: AOF e `noeviction` (ADR 0009). Limpar o cache é `redis-cli -n 0 FLUSHDB` (o `0` é o default do `redis-cli`) — `FLUSHALL`, ou `FLUSHDB` com `-n 1`, apaga a fila. Concorrência fixa em 1 — o scraping do AllKeyShop já é serializado pelo browser compartilhado. A porta recebe **dado** (`ResearchJobRequest`: a lista de jogos ou o `topicUrl`, lido quando o job roda, com falha virando `scrape_failed`), não closure, porque o pedido precisa sobreviver ao restart. O pedido é guardado antes do `202`; com o Redis da fila fora, a requisição recebe 500 na hora (o `add` da BullMQ esperaria a conexão, por isso o adapter confere `status === "ready"` antes). Sem `QUEUE_REDIS_URL` — só fora de produção, o schema a exige em produção — é o `InMemoryResearchQueue`. **Novas tentativas só para o pedido idempotente:** 4 tentativas (30s, 1min, 2min), mas o adapter descarta o job (`job.discard()`, que mantém o erro original) quando o runner diz que repetir não é seguro (`ResearchGamesRunner.canRetry`, na Application): só o pedido com `request_uuid` e `currency` — a Trade com oferta, que o Estoque devolve igual na repetição (o price-cd manda o `request_uuid` no `POST /api/trades`, ADR 0010) — e só falha passageira. A pesquisa sem `request_uuid` sai pelo callback sem oferta, que cria outra Trade a cada chamada: tentativa única. O aviso de `failed` sai só na falha definitiva (`finishedOn` preenchido no evento `failed`), senão ocuparia o `jobId` da fila de webhooks e o `trade_created` da tentativa seguinte seria ignorado. **Cada tentativa continua de onde a anterior parou:** o `ResearchCheckpoint` (porta na Application, `bullmq-research-checkpoint.ts` sobre `job.updateData`) guarda os jogos aprovados antes de chamar o Estoque e o desfecho dele; a próxima tentativa não pesquisa de novo — pesquisar podia não aprovar nenhum jogo e responder `no_trade` com a Trade existindo —, e a falha definitiva com o desfecho guardado avisa o desfecho, não `failed`. Guardar nunca lança. No `notify`, só `ResultStoreUnavailableError` (o Redis da fila de webhooks não respondeu) é passageiro. Com `request_uuid`, ele é o `jobId`: um reenvio do mesmo pedido não duplica o job, e a política do reenvio (em andamento → nada; concluído → reentrega o resultado; falho → roda de novo) é do `EnqueueResearchGamesUseCase`, não do adapter.
  - `webhooks` (ADR 0010): a entrega do Resultado da pesquisa, porta `ResearchResultNotifier`, adapter `BullmqWebhookQueue` no mesmo banco `1`. Fila separada porque não usa navegador (concorrência 5). `jobId = request_uuid` (um resultado por pedido); 31 tentativas, 30s dobrando até 1h (~24h), pela `backoffStrategy` do Worker. Só `2xx` conta como entregue; redirect nunca é seguido. A allowlist (`WEBHOOK_ALLOWED_HOSTS`) é conferida no pedido (400) e de novo no envio; a URL vem do corpo da requisição e o price-cd está na rede interna (SSRF). O `failed` leva mensagem fixa por tipo, nunca o texto do erro interno. Quem avisa o `failed` é a fila, não o runner: o evento `failed` do worker da pesquisa chama `reportFailure` depois de o job estar falho, o que cobre também o limite de travamentos e o payload ilegível, que nunca chegam ao runner. Guardar o aviso repete por ~15s (`NOTIFY_RETRY_DELAYS_MS`, acima do teto de 5s da reconexão do produtor; seguro pelo `jobId`), e o desligamento espera o aviso de `failed` em andamento por até 10s. Falha causada pelo desligamento não vira `failed`: o worker passa um `AbortSignal` ao `RunResearchJobUseCase`, o aborta antes de devolver o job, e o adapter a traduz em `DelayedError`.
  - `lists` (`POST /api/lists/run`) e `suppliers` (`POST /api/suppliers/find-new`): **duráveis**, pela mesma regra da pesquisa — portas `ListsRunQueue` e `SupplierDiscoveryQueue` (dado, não closure), adapter genérico `BullmqJobQueue<T>` no banco `1`, uma fila cada (ADR 0009, "Reabastecimento e Descoberta"). `lists` tem concorrência via `RUN_LISTS_CONCURRENCY` (default 1), por isso o `ResumableBullmqWorker` acompanha vários jobs ativos; `suppliers` é 1. Sem retry automático; só a Descoberta deduplica (`deduplication` da BullMQ, enquanto um job espera ou roda). A política comum (retenção, limite de travamentos, teto dos comandos feitos na requisição) está em `long-job-policy.ts`. O sinal de cancelamento chega ao `RunListsUseCase` (para antes de pesquisar e antes de criar a Trade) e ao `FindNewSuppliersUseCase` (a cada página, a cada tópico e antes de pedir a decisão ao Estoque, que grava `last_commented_at`); o `catch` por tópico repassa o `JobCancelledError`. Com o Redis da fila fora, as rotas respondem 500. Sem `QUEUE_REDIS_URL`, `InMemoryJobQueue` sobre o `LimitedConcurrencyScheduler`, que deixou de ser porta da Application.

### Rate Limit e Retry

- `fetchWithRetry`: Respeita header `Retry-After` em 429; backoff exponencial com `baseDelay` de 5s; máx 3 tentativas.
- `gotoWithRetry`: Retry em `TimeoutError` ou HTTP 429 no Puppeteer; 3 tentativas. `gotoResponseWithRetry` é o mesmo laço para quem precisa do status (leitura de tópicos): devolve a resposta e lança o timeout.
- `STEAMTRADES_PAGE_DELAY_MS` env opcional para throttling entre page loads.
- `CloudflareChallengeSolver` (`src/lib/puppeteer-cloudflare.ts`): o `page.goto` resolve no `domcontentloaded` da interstitial da Cloudflare (HTTP 403 + `cf-mitigated: challenge`) enquanto o solver do `turnstile: true` ainda trabalha — o helper faz polling do HTML até o desafio sair. Bloqueio definitivo (1020/WAF) falha na hora, sem esperar; ambos os casos lançam `CloudflareChallengeError`, nunca resultado vazio. Timeout via `CLOUDFLARE_CHALLENGE_TIMEOUT_MS` (default 45s). Em falha, o erro carrega `details` (leituras, URLs distintas, se o HTML mudou, título) — `htmlChanged: false` aponta JS do desafio parado; várias URLs apontam redirect loop. `CLOUDFLARE_DEBUG_DIR` grava HTML + screenshot do estado final. Só aceita como resolvida a página após 2 leituras consecutivas não-desafio com ao menos 1024 chars — descarta o documento vazio do redirect de saída sem exigir HTML idêntico (página viva muda a cada leitura). `PageSnapshot` concentra o conhecimento de "como a Cloudflare se parece no HTML" e classifica cada leitura em `blocked | challenge | too-short | ready`; os marcadores precisam ser exclusivos da interstitial (`challenge-platform` **não** serve, a Cloudflare injeta esse script em páginas normais). Erro de browser morto propaga na hora, sem consumir o timeout.

### Normalização de Nomes

O módulo `clear-string.ts` é a camada central de normalização usada em todo matching:
- Converte algarismos romanos (`IV` → `4`)
- Expande números-K (`10k` → `10000`)
- Remove palavras de edição (`Definitive Edition`, `GOTY`, `Deluxe`, `Bundle`, etc.)
- Remove tags de região (`ROW`, `EU`, `Global`)
- Remove keywords de DLC (`DLC`, `expansion`, `season pass`)
- Strip de pontuação especial (`™`, `:`, `®`, `!`, `?`, `'`, etc.)
- `hasEdition` retorna um `Set` de palavras de edição encontradas, usado para comparação simétrica evitando falsos matches entre variantes de edição.

### Tratamento de Erros

- `ZodError` (400) e `Error` genérico (500) são tratados num arquivo só, `src/nest/common/all-exceptions.filter.ts`, registrado via `APP_FILTER` (provider do container, não `useGlobalFilters`, para poder injetar dependências). Os controllers Express faziam esse `try/catch` cinco vezes.
- O formato de erro **não é uniforme entre as rotas**: ficou congelado durante a migração para que qualquer diferença do app Nest fosse bug, não melhoria acidental. `test/contract/contract-cases.ts` continua travando o contrato como ele é. Uniformizar é o item 18 do `docs/IMPROVEMENTS.md` — PR próprio, agora desbloqueado.
- Funções de service retornam `null` em falhas individuais de jogo (não fatais), permitindo que o batch continue.
- **`biome check --write` quebra a injeção de dependência.** A regra `style/useImportType` converte `import { SharedBrowserSession }` em `import type { ... }`, o import é apagado na compilação, e o `design:paramtypes` do decorator passa a registrar nada — o Nest injeta `undefined` **sem erro no boot**, exatamente o modo de falha do ADR 0004. Aconteceu nos quatro adapters que recebem sessão de browser pelo construtor. `biome.json` desliga a regra em `src/infrastructure/**` e `src/nest/**`; os testes de módulo (`test/integration/nest/*.module.test.ts`) são o que pega se alguém religar.
- **Variável com default no schema não é configurável pelo `.env` se o dotenv chegar tarde.** `ConfigModule.forRoot()` valida o ambiente no **import** do arquivo, e import de ESM é hoisted: por isso `src/main.ts` faz `import "dotenv/config"` antes de qualquer outro import, e `test/unit/config/dotenv-order.test.ts` trava essa ordem. Na suíte, o equivalente é `test/setup.ts` — `setupFiles` roda antes do grafo de imports. Era isso que fazia `BUMP_SCHEDULER_ENABLED=false` num `beforeAll` não desligar nada.
- **Nenhum teste abre browser.** `initializeBrowser()` recusa rodar sob `VITEST` — esquecer de mockar produz falha legível, não dezenas de janelas do Chrome. A única exceção é `test/unit/lib/puppeteer-browser.test.ts`, que mocka o `connect` do `puppeteer-real-browser` e declara `ALLOW_BROWSER_LAUNCH_IN_TESTS=true`. Em WSL a trava é essencial: o Chrome do Windows é encontrado via interop, então não ter Chrome no Linux não protege.
- **Bump agendado por um processo só.** Duas instâncias agendando ao mesmo tempo comentam no SteamTrades com a mesma conta — risco de ban. `BUMP_SCHEDULER_ENABLED=false` desliga o agendador; o default é ligado para o bump não sumir em silêncio.
- **Desligamento ordenado:** existem quatro donos de Chromium — o browser persistente do bump, a sessão do AllKeyShop, a da Descoberta de Fornecedores e a `TrackedListTopicFetcherFactory`, com os browsers por execução da leitura de tópicos. Antes deles, as filas de jobs longos: o `BullmqResearchQueue` e as duas `BullmqJobQueue` (`lists`, `suppliers`) usam `beforeApplicationShutdown` (delegando ao `ResumableBullmqWorker`, a peça que elas compartilham), que o Nest roda em todos os providers antes de qualquer `onApplicationShutdown`, para devolver o job em andamento à fila (`moveToDelayed`, sem consumir tentativa) e fechar o worker sem esperar — uma pesquisa leva minutos e o `stop_grace_period` (90s) não. A falha que o fechamento do browser causa no processador vira `DelayedError`, para a BullMQ não marcar o job como falho. Processo morto sem desligar (OOM, SIGKILL): o job volta como *stalled* no próximo boot. O sinal precisa **chegar** ao Node: produção faz `exec node` e o dev faz `exec node --watch` (`docker/start.dev.sh`), nunca `npm run`, que não repassa o SIGTERM do `docker stop` — o app morria sem hook nenhum (medido). Cada dono implementa o próprio `OnApplicationShutdown` (`BrowserShutdown` para as duas sessões, `BumpScheduler` para o browser do bump) e o container coordena — é o `enableShutdownHooks()` do `main.ts` que faz isso acontecer. O Express tinha **um** ponto de desligamento, `src/server.ts`, que conhecia a lista inteira; com container, quem é dono declara. A ordem é fixa: parar de aceitar requisição **antes** de fechar browser, senão uma requisição em voo abre um Chromium depois do cleanup. Nenhum outro módulo registra handler de sinal — o agendador de bump fazia isso e chamava `process.exit(0)`, matando o processo antes de as outras duas sessões fecharem. As sessões vivem em `src/infrastructure/browser/` e quem é dono delas é o container: **só o `BrowserModule` as declara**, e quem precisa faz `imports: [BrowserModule]`. Declarar o mesmo provider num segundo módulo cria uma segunda instância — logo um segundo Chromium. `test/integration/nest/browser-shutdown.test.ts` trava isso comparando a sessão que cada adapter recebeu.
- **Ciclo de vida do Chromium** (`src/lib/puppeteer-browser.ts` + `src/lib/process-tree.ts`): quem abre um browser é responsável por fechá-lo — nenhum caminho de erro pode zerar a referência sem encerrar o processo. `cleanupBrowser` fecha as páginas, faz `browser.close()` com timeout (`BROWSER_CLOSE_TIMEOUT_MS`, default 15s) e **só depois** parte para sinal: SIGTERM em toda a árvore de processos, janela de graça (`BROWSER_KILL_GRACE_MS`, default 3s), SIGKILL nos sobreviventes. A ordem não é negociável — o `close()` via CDP é o único caminho que derruba renderers, GPU process e zygote; matar o processo principal antes órfã a árvore (foi o que derrubou a VPS por OOM em 2026-08-24). Por isso a árvore é fotografada com `descendantsOf` **antes** do close: depois que o pai morre, os filhos são reparentados para o `init` e viram irrastreáveis. **De onde vem o pid:** não de `browser.process()`, que devolve `null` para browsers criados por `puppeteer.connect` — e o `puppeteer-real-browser` sempre conecta, o que deixou o fallback de sinais inalcançável até 2026-10-10. O pid sai da porta de debug: `debugPortOf(browser.wsEndpoint())` + `findPidByDebugPort`, que varre `/proc/*/cmdline` atrás do `--remote-debugging-port=<porta>` do processo principal (sem `--type=`; se mais de um casar, vale o de menor pid, a raiz da árvore). Isso é resolvido **antes** do close, enquanto a porta ainda existe. Quando o fallback age, ou o pid não foi resolvido e o close falhou, há um `console.warn` com prefixo `[BROWSER]` — é o sinal de que o encerramento ordenado não bastou. `cleanupBrowser` nunca lança. Derrubar a árvore é só metade do trabalho: os netos do Chromium morrem já reparentados para o PID 1, e o Node não colhe órfãos (o libuv só dá `waitpid` nos filhos que ele mesmo criou). Por isso os serviços do `docker-compose.yml` rodam com `init: true` — sem ele os zumbis enchem o `pids_limit` até todo `fork()` falhar com `Cannot fork` (produção, 2026-09-18). Ver `docs/adr/0005-container-precisa-de-init-para-colher-zumbis.md`.
- `SharedBrowserSession.invalidate()` é assíncrona e **fecha** a sessão antes de zerar as referências; o call site (`searchAllKeyShop`) precisa dar `await` antes do rethrow. `.get()` limpa a sessão morta no `catch` do health check e recicla a sessão por idade (`BROWSER_SESSION_MAX_AGE_MS`, default 30min; `0` desliga). A sessão chega aos adapters pelo construtor, injetada pelo `BrowserModule` — as fachadas de módulo e o singleton em `sessions.ts` saíram com o Express, e a idade máxima passou a vir do `ConfigService` em vez de um `Number(process.env...)` lido à mão.
- `FetchListTopic` implementa o padrão `Disposable` (`src/lib/dispose.ts`); `RunListsUseCase` chama `disposeIfPresent(fetcher)` em bloco `finally`.

---

## Problemas Identificados

Dívida técnica e melhorias rastreadas em `docs/IMPROVEMENTS.md`.

---

## Agent skills

### Revisão e PR

`.claude/skills/pr-review/` revisa a mudança contra as regras escritas daqui (só lê). `.claude/skills/pr-open/` roda as verificações do CI no Docker, chama a `pr-review`, escreve a descrição em `.pr/` (apagada depois que o PR abre), abre o PR e ativa o auto-merge só quando o ruleset que exige o CI na `main` está ativo, e nunca em PR do Dependabot. Nenhuma das duas faz commit.

### Issue tracker

Issues são rastreados no GitHub Issues (`JoaoVitor2310/price-cd`), via CLI `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

Vocabulário padrão: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Layout single-context — `CONTEXT.md` + `docs/adr/` na raiz do repo, criados sob demanda. See `docs/agents/domain.md`.
