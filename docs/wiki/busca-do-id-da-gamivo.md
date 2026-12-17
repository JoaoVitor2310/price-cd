# Busca do ID da Gamivo

## O que é

Cada produto da Gamivo tem um número, e é ele que diz em qual oferta uma key é vendida. Quando o Sistema Estoque importa uma key de um jogo que ainda não conhece, esse número falta. O price-cd o descobre a partir do nome e da região do jogo, pela oferta da Gamivo no AllKeyShop.

**Na dúvida, não informa nenhum.** Um número errado venderia a key na oferta de outro produto.

## Quando roda

Uma rotina do Sistema Estoque pede a cada minuto, com até 10 jogos por vez (o price-cd aceita até 20), e espera uma busca terminar antes de pedir a próxima. Só ele pode pedir, com o segredo dele.

## O que volta para cada jogo

| Resposta | O que significa | O que o Sistema Estoque faz |
|---|---|---|
| Encontrado | Achou o número | Grava na key |
| Não existe: sem oferta | O AllKeyShop tem o jogo naquela região e edição, mas a Gamivo não aparece entre os vendedores | Espera 30 dias para procurar de novo. No log do price-cd sai como `no Gamivo offer`: são os jogos para pedir à Gamivo que abra a oferta |
| Não existe: fora do catálogo | O AllKeyShop não tem o jogo, a região ou a edição | Espera 30 dias para procurar de novo |
| Não deu para saber | A busca falhou, o número não pôde ser lido, ou o jogo achado pode não ser o pedido | Tenta de novo em 1 hora |

## Situações que valem saber

| Situação | O que acontece |
|---|---|
| O nome traz uma região e o campo de região diz outra | Vale o campo |
| A região não é global, EU ou ROW | O pedido é recusado: procurar como global daria o número errado |
| Pedimos "Skyrim" e só existe "Skyrim Special Edition" | "Não existe": é outro produto |
| Pedimos "Skyrim Deluxe" e o site devolve "Skyrim Special Edition" | "Não deu para saber", se a página aberta tiver uma Deluxe: ela é de outro produto. Se não tiver, a resposta ainda é "não existe", mesmo que o Skyrim comum a tenha (pendência 28 do `IMPROVEMENTS.md`) |
| Pedimos "Mega Man X4" e o site devolve "Mega Man" | "Não deu para saber": o price-cd lê "X4" como quantidade e não distingue os dois. O mesmo vale para "The Forest" e "Forest", e para "Mega Man X" e "Mega Man 10" |
| O jogo teve o preço buscado na última hora | Responde com o que está guardado, sem buscar de novo |
| Há uma pesquisa longa rodando | O pedido espera a vez, porque o navegador é um só. Passando de 10 minutos, o Sistema Estoque desiste e tenta na rodada seguinte |

Popularidade, preço mínimo e jogos excluídos não contam aqui: eles decidem se vale comprar, e essa key já é nossa.
