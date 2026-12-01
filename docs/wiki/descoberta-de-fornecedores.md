# Descoberta de Fornecedores

## O que é

Varre as páginas públicas de anúncios do SteamTrades — já filtradas na origem pelo próprio SteamTrades (`have=<termo>`, o que a CarcaDeals oferece) para trazer só quem aceita receber em TF2 Keys, PayPal, euro ou dólar — procurando pessoas dispostas a trocar jogos por isso. A busca do site é por substring exata, então rodamos ela uma vez por variação de texto: "TF2" e "Team Fortress 2" (essa segunda casa tanto quem escreveu só "Team Fortress 2" quanto quem escreveu "Team Fortress 2 Key"), e também "paypal", "pp", "euro", "dollar", "dolar", "usdt", "€" e "$" — um fornecedor que escreveu "pp" não aparece numa busca por "paypal". Cada variação reduz bastante o total de páginas em relação a varrer tudo sem filtro, mas as variações curtas ("pp", "$") casam muito anúncio sem relação, então a varredura demora mais do que antes de aceitarmos dinheiro. Quando acha alguém que parece valer a pena, manda os dados pro Sistema Estoque decidir se vale comentar no anúncio propondo negociação — seja o dono do anúncio alguém novo ou um Fornecedor que já conhecemos. Hoje ainda comentamos direto no SteamTrades do mesmo jeito nos dois casos, mesmo quando já temos o Fornecedor adicionado.

**Moeda de oferta.** Cada anúncio tem a sua: é a moeda em que propomos pagar aquele fornecedor, escolhida pelo que ele aceita. TF2 Keys vem primeiro (é como lançamos o custo no Sistema Estoque); se ele não aceita TF2 mas cita dólar, oferecemos em dólar; senão, em euro (PayPal conta como euro). O comentário mostra cada jogo e o total nessa moeda — "1.20€", "$1.30" ou "2.50x TF2". Quem calcula e converte o valor é o Sistema Estoque; o price-cd só pede a oferta na moeda do anúncio e a publica. Se o Sistema Estoque não conseguir entregar a oferta na moeda pedida, **não comentamos** — nunca publicamos um valor em outra moeda.

A varredura roda em duas etapas: primeiro passa por todas as páginas (de cada variação de busca) coletando só o identificador e o link de cada anúncio (rápido), deduplicando os que se repetem, e só depois abre cada anúncio único pra processar de fato. Isso existe porque um usuário pode reordenar ("bumpar") sua lista no meio da varredura — se ela pular de uma página ainda não visitada para uma já visitada, coletar tudo primeiro reduz bastante a chance de perdê-la nessa execução (não elimina 100%, mas encolhe a janela de risco).

Nessa primeira etapa (coleta), o SteamTrades continua devolvendo anúncios além da última página "de verdade" — só que marcados como fechados (cadeado visível já na listagem, sem precisar abrir nada). Por isso paramos de virar página pra um termo de busca assim que aparecem vários fechados seguidos, em vez de andar até o teto de segurança à toa.

## Quando roda

| Gatilho | Frequência |
|---|---|
| Manual | A qualquer momento, sob comando |

Só o Sistema Estoque pode pedir a varredura: o pedido precisa do segredo dele, e sem o segredo é recusado antes de qualquer coisa rodar. A varredura comenta no SteamTrades com a conta da CarcaDeals e grava fornecedores no Sistema Estoque, então ninguém de fora pode dispará-la (até 29/11/2026 qualquer um podia, e isso criou fornecedores de lixo).

## Passo a passo

| Situação | O que acontece |
|---|---|
| Anúncio ativo, aceita uma Moeda de oferta (TF2 Keys, PayPal, euro ou dólar), tem jogos com preço, Sistema Estoque aprova | O Sistema Estoque cria a Trade e comentamos no anúncio propondo negociação, com valores na moeda do anúncio |
| Anúncio ativo, aceita uma Moeda de oferta, mas Sistema Estoque não aprova dessa vez | Não comentamos, nenhuma Trade é criada |
| Anúncio aceita TF2 Keys e também dinheiro (ex.: "TF2 keys, paypal") | Oferecemos em TF2 Keys — dinheiro só entra quando TF2 não é aceito |
| Anúncio não aceita TF2 mas cita dólar ou USDT (ex.: "paypal, $", "usdt") | Oferecemos em dólar — quem cita dólar pensa em dólar, mesmo citando PayPal junto. USDT é a moeda digital atrelada ao dólar e conta como dólar |
| Anúncio aceita só PayPal ou euro | Oferecemos em euro |
| Anúncio não aceita nenhuma dessas moedas — inclusive recusa escrita em texto livre ("not interested in TF2 keys", "I don't want tf2", "no TF2", "no paypal") | Pulamos, sem gastar tempo pesquisando preço |
| Anúncio aceita TF2 Keys só de vez em quando ("I rarely accept TF2 keys") | Pulamos — na prática é um não, e insistir gasta pesquisa e comentário pra quase sempre ouvir não |
| Anúncio recusa moeda-key em bloco ("No CSGO Keys or similar") | Não oferecemos em TF2 — TF2 Key é justamente "similar" a CSGO Key, então a recusa inclui a gente. Recusar só uma moeda específica ("No CSGO Keys", sem generalizar) NÃO conta: é alguém que quer TF2 e não quer CSGO. A recusa é só de moeda-key: se o mesmo anúncio aceita PayPal, seguimos em euro |
| Anúncio recusa revendedores (ex.: "No reseller offers", escrito na lista de jogos ou na de pagamento) | Pulamos — o CarcaDeals é revendedor, então nem chega a pesquisar preço |
| Anúncio fechado (cadeado visível já na página de listagem) | Nem coletamos — nunca chega a ser aberto |
| Anúncio inativo (só se sabe depois de abrir o anúncio) | Pulamos |
| Anúncio com jogos de outra plataforma (ex.: seção `GOG:`) | Ignoramos só esses jogos e seguimos com os da Steam. A recusa a revendedor escrita dentro dessa seção continua valendo — o veto lê o anúncio inteiro |
| 5 anúncios fechados seguidos numa mesma busca (na listagem) | Paramos de virar página pra aquele termo — sinal de que passamos da última página com anúncios de verdade |
| 5 anúncios inativos seguidos (entre os já coletados) | Paramos de processar o restante — sinal de que chegamos na cauda de anúncios antigos |
| Uma página não retorna nenhum anúncio | Paramos de virar página — sinal de que chegamos ao fim da lista |
| O price-cd reinicia ou é atualizado no meio da varredura | O pedido não se perde: volta para a fila e a varredura recomeça do início quando o serviço sobe. Quem já foi comentado não recebe outro comentário — o Sistema Estoque lembra quando comentou. Os preços buscados na última hora vêm do cache |

## Parâmetros que dá pra ajustar

| Parâmetro | Valor atual | O que controla | Se aumentar | Se diminuir |
|---|---|---|---|---|
| Popularidade mínima | Por faixa de preço (preset `suppliers`): 30 jogadores para jogo de até 5 €, 100 acima de 5 € | Abaixo do mínimo da faixa do preço, o jogo é ignorado. Jogos com menos de 30 nem chegam à busca de preço | Traz menos jogos, com menos chance de vender | Traz mais jogos, mas mais difíceis de vender (menos populares). Baixar o mínimo de até 5 € também manda mais jogos à busca de preço, que é a etapa lenta |
| Preço mínimo negociável | 0,50 € (preset `suppliers`) | Jogos cujo melhor preço não passa disso são descartados depois da busca de preço | Descarta mais jogos, focando só nos que dão lucro relevante | Traz jogos mais baratos, cujo lucro por unidade é de centavos |
| Quantas páginas varrer por execução | teto de segurança em 100 por variação de busca, mas o corte de anúncios fechados (ver abaixo) já limita a busca a uma fração disso na prática | Até onde a varredura vai antes de desistir, caso a listagem filtrada cresça muito | Encontra fornecedores mais "antigos" na lista, mas demora mais | Mais rápido, mas pode não escanear a lista toda |
| Quantos anúncios fechados seguidos até parar de paginar | 5 | Quando parar de virar página pra um termo de busca, assumindo que passamos da última página com anúncios de verdade | Mais tolerante a "buracos" de fechados isolados no meio da listagem, mas demora mais | Para mais cedo — risco de nunca coletar anúncios recentes que vieram depois de um lote fechado |
| Quantos anúncios inativos seguidos até parar de processar | 5 | Quando parar de processar os anúncios já coletados, assumindo que o resto também é antigo | Mais tolerante a "buracos" na lista, mas demora mais | Para mais cedo — risco de não processar anúncios recentes que vieram depois de um lote inativo |
| Quantos jogos analisar por fornecedor | até 1000 | Fornecedores com listas gigantes só têm os 1000 primeiros jogos pesquisados | Cobre listas maiores, mas demora mais por fornecedor | Mais rápido, mas ignora o resto da lista de fornecedores com muitos jogos |
| Recusa quem não negocia com revendedor | Sempre sim | Anúncios que dizem em texto livre que não querem revendedor ("No reseller offers", "not for resellers", "resellers not welcome") são pulados, mesmo pedindo TF2 Keys | — | — |
| Exige aceitar uma Moeda de oferta | Sempre sim | Só seguimos com fornecedores que aceitem TF2 Keys, PayPal, euro ou dólar. Na dúvida a leitura é otimista: recusa a OUTRO meio de pagamento na mesma linha ("TF2 keys - no paypal") não conta como recusa a TF2, porque perder um fornecedor bom custa mais que uma pesquisa de preço à toa. O lado ruim: "$" e "pp" aparecem em muito texto que não é pagamento, então vez ou outra comentamos em quem não aceitava dinheiro de fato | — | — |
| Exige oferta ativa na Gamivo | Sempre sim, fixo no código | Só considera jogos que têm oferta especificamente na Gamivo, não qualquer preço do AllKeyShop | — | — |

## O que NÃO fazemos nesse processo

O price-cd não cria a Trade diretamente aqui — quem cria é o Sistema Estoque, como parte da própria decisão de aprovar a negociação. O price-cd só posta o comentário depois que essa aprovação vem.
