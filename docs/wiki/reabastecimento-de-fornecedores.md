# Reabastecimento de Fornecedores

## O que é

Pra fornecedores que a gente já conhece (já temos o Steam ID guardado), buscamos as Listas ativas dele de novo, pra ver se tem jogo novo pra comprar. Diferente da Descoberta, aqui já confiamos no fornecedor — não checamos de novo se ele aceita TF2 Keys, nem mandamos pro Sistema Estoque perguntar se vale comentar. Achou jogo com preço bom, já cria a Trade direto.

## Quando roda

| Gatilho | Frequência |
|---|---|
| Sob comando — quem aciona decide quando pedir um reabastecimento de um fornecedor específico | Não é automático nesse sentido; depende de quem chama |

Quem pede é o Sistema Estoque, com o segredo dele. Sem o segredo, o pedido é recusado antes de qualquer coisa rodar: o reabastecimento cria Trades no Sistema Estoque, então ninguém de fora pode dispará-lo (até 29/11/2026 qualquer um podia).

## Passo a passo

| Situação | O que acontece |
|---|---|
| Fornecedor tem Listas ativas com jogos novos e com preço bom | Cria a Trade automaticamente no Sistema Estoque |
| Fornecedor tem Listas ativas mas sem jogos com preço encontrado | Não cria nada, sem erro |
| Alguma das Listas do fornecedor está inativa | Pula só essa Lista, continua nas outras |
| A Lista tem jogos de outra plataforma (ex.: seção `GOG:`) | Ignora só esses jogos e segue com os da Steam — o preço de key de outra loja é diferente e ainda não sabemos buscar |
| O SteamTrades pede verificação de robô (Cloudflare) | Espera a verificação passar sozinha (até 45s) e segue normalmente |
| O SteamTrades bloqueia o acesso de vez | O reabastecimento para com erro registrado, em vez de terminar "sem nada encontrado" — bloqueio não é confundido com fornecedor sem jogos |
| O price-cd reinicia ou é atualizado no meio do reabastecimento | O pedido não se perde: volta para a fila e roda inteiro de novo quando o serviço sobe, aproveitando os preços buscados na última hora. Nunca nasce uma Trade com a revisão pela metade |

## Parâmetros que dá pra ajustar

| Parâmetro | Valor atual | O que controla | Se aumentar | Se diminuir |
|---|---|---|---|---|
| Popularidade mínima | Por faixa de preço (preset `lists`): 30 jogadores para jogo de até 5 €, 100 acima de 5 € | Abaixo do mínimo da faixa do preço, o jogo é ignorado. Jogos com menos de 30 nem chegam à busca de preço | Traz menos jogos, com menos chance de vender | Traz mais jogos, mas mais difíceis de vender (menos populares). Baixar o mínimo de até 5 € também manda mais jogos à busca de preço, que é a etapa lenta |
| Preço mínimo negociável | 0,50 € (preset `lists`) | Jogos cujo melhor preço não passa disso são descartados depois da busca de preço | Descarta mais jogos, focando só nos que dão lucro relevante | Traz jogos mais baratos, cujo lucro por unidade é de centavos |
| Quantas Listas do fornecedor revisar | até 3 | Fornecedores com muitos anúncios ativos só têm os 3 primeiros revisados | Não faz diferença — o SteamTrades limita cada fornecedor a no máximo 3 anúncios ativos, então 3 já cobre o total possível | Mais rápido, mas pode deixar de revisar algum anúncio ativo do fornecedor |
| Quantos reabastecimentos rodam ao mesmo tempo | 1 por vez | Evita sobrecarregar o SteamTrades com buscas simultâneas | Processa mais fornecedores em paralelo, com risco maior de bloqueio temporário no SteamTrades | Mais lento, mais seguro |
| Exigir oferta ativa na Gamivo | Sim por padrão — mas pode ser desligado explicitamente por quem aciona | Se ligado, só considera jogos com oferta especificamente na Gamivo | Menos jogos qualificam, mas todos com uma fonte de preço conhecida | Mais jogos qualificam, usando qualquer oferta do AllKeyShop |
