import type {
	PriceLookup,
	PriceLookupFetcher,
} from "@/application/games/ports/game-search.ports.js";
import { matchRequestedProduct } from "@/domain/games/requested-product.js";
import { type GameRegion, withRegion } from "@/helpers/clear-string.js";

export type GamivoIdRequest = {
	/** Só correlaciona pedido e resposta. */
	id: number;
	name: string;
	region: GameRegion;
};

/**
 * - `found`: o id do produto na Gamivo.
 * - `not-found`: o catálogo respondeu que não há. Quem pediu espera um mês.
 * - `failed`: não deu para saber. Quem pediu tenta de novo em uma hora.
 *
 * Na dúvida entre os dois últimos é `failed`: um `not-found` errado esconde o jogo
 * por um mês.
 */
export type GamivoIdOutcome =
	| { status: "found"; gamivo_id: string }
	| { status: "not-found"; reason: NotFoundReason }
	| { status: "failed" };

/**
 * - `no-offer`: o jogo está no catálogo, mas a Gamivo não o vende nesta região e
 *   Edição. São os jogos para pedir à Gamivo que abra a oferta.
 * - `not-in-catalog`: o catálogo não tem o jogo, a região ou a Edição.
 */
export type NotFoundReason = "no-offer" | "not-in-catalog";

export type GamivoIdResult = { id: number } & GamivoIdOutcome;

/** A explicação vai só para o log. */
type ExplainedOutcome = { outcome: GamivoIdOutcome; explanation: string };

const notFound = (
	reason: NotFoundReason,
	explanation: string,
): ExplainedOutcome => ({
	outcome: { status: "not-found", reason },
	explanation,
});

const failed = (explanation: string): ExplainedOutcome => ({
	outcome: { status: "failed" },
	explanation,
});

const toOutcome = (
	searchedName: string,
	lookup: PriceLookup | undefined,
): ExplainedOutcome => {
	// Sem entrada no mapa, ninguém respondeu por este jogo.
	if (!lookup || lookup.status === "failed") return failed("search failed");
	if (lookup.status === "not-found") {
		return notFound(
			"not-in-catalog",
			"game, region or edition not in the catalog",
		);
	}

	const { foundName, hasGamivoOffer, gamivo_id } = lookup.price;

	const match = matchRequestedProduct(searchedName, foundName);
	if (match === "other-version") {
		return notFound(
			"not-in-catalog",
			`only another version exists: "${foundName}"`,
		);
	}
	if (match === "uncertain") {
		return failed(`may not be the same game: "${foundName}"`);
	}

	if (!hasGamivoOffer) return notFound("no-offer", "no Gamivo offer");
	// Há oferta e o id não saiu (redirect sem slug, API da Gamivo com erro). O cache
	// guarda esse preço de propósito (ADR 0008), então o caso também vem de lá.
	if (!gamivo_id || !/^\d+$/.test(gamivo_id)) {
		return failed("Gamivo offer exists, id not resolved");
	}

	return {
		outcome: { status: "found", gamivo_id },
		explanation: `${gamivo_id}, as "${foundName}"`,
	};
};

/**
 * Descobre o ID da Gamivo de cada jogo, pelo nome e pela região.
 *
 * Reaproveita a busca de preço e o cache dela, que já trazem o id. Não aplica
 * preset nem filtro: preço, popularidade e jogos excluídos dizem se vale comprar, e
 * aqui a key já é nossa.
 *
 * Devolve um resultado por jogo pedido, na ordem do pedido. Se o navegador morrer
 * no meio, o erro sobe: o que já foi pesquisado está no cache.
 *
 * Sem `@Injectable()`: `application/` nunca importa `@nestjs/*`.
 */
export class FindGamivoIdsUseCase {
	constructor(private readonly prices: PriceLookupFetcher) {}

	async execute(games: GamivoIdRequest[]): Promise<GamivoIdResult[]> {
		const searched = games.map(({ id, name, region }) => ({
			id,
			searchedName: withRegion(name, region),
		}));
		const lookups = await this.prices.lookup([
			...new Set(searched.map((game) => game.searchedName)),
		]);

		const results = searched.map(({ id, searchedName }) => {
			const { outcome, explanation } = toOutcome(
				searchedName,
				lookups.get(searchedName),
			);
			console.log(
				`🔎 [GAMIVO ID] #${id} "${searchedName}" → ${outcome.status} (${explanation})`,
			);
			return { id, ...outcome };
		});

		const count = (status: GamivoIdOutcome["status"]) =>
			results.filter((result) => result.status === status).length;
		console.log(
			`🔎 [GAMIVO ID] ${count("found")} found, ${count("not-found")} not found, ${count("failed")} failed`,
		);
		return results;
	}
}
