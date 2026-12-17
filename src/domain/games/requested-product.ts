import { ambiguousWords, hasEdition } from "@/helpers/clear-string.js";

export type ProductMatch = "same" | "other-version" | "uncertain";

/**
 * O produto que o catálogo encontrou é mesmo o jogo pedido?
 *
 * O match do catálogo é tolerante, e para preço isso basta. Para o ID da Gamivo
 * não: um id errado põe a key à venda na oferta de outro produto.
 *
 * - `other-version`: pedimos o jogo sem Edição e o título achado traz uma, como
 *   "Skyrim" e "Skyrim Special Edition", que é outra Versão (ver `CONTEXT.md`). A
 *   busca prefere o título sem Edição, então ele não está no catálogo.
 * - `uncertain`: não dá para dizer, por um de dois motivos.
 *   - Pedimos uma Edição e o título achado traz outra. Sem título exato, a busca
 *     abre só o primeiro candidato: em "Skyrim Deluxe" ela pode abrir a Special
 *     Edition, e a Deluxe estar na página do Skyrim comum.
 *   - Os nomes diferem num trecho que a normalização iguala (`ambiguousWords`).
 *
 * A Edição pedida faltar no título é normal: ela é resolvida dentro da página.
 */
export const matchRequestedProduct = (
	requestedName: string,
	foundName: string,
): ProductMatch => {
	const requestedEditions = hasEdition(requestedName);
	const hasUnrequestedEdition = [...hasEdition(foundName)].some(
		(edition) => !requestedEditions.has(edition),
	);
	if (hasUnrequestedEdition) {
		return requestedEditions.size === 0 ? "other-version" : "uncertain";
	}

	const sameWords =
		ambiguousWords(requestedName).join() === ambiguousWords(foundName).join();
	return sameWords ? "same" : "uncertain";
};
