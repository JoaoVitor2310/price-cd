import type { FoundGames } from "@/application/games/game.types.js";
import type {
	CatalogPrice,
	CatalogPriceSource,
	PriceFetcher,
	PriceFetchResult,
	PriceLookup,
	PriceLookupFetcher,
} from "@/application/games/ports/game-search.ports.js";
import type {
	CachedPrice,
	PriceCache,
} from "@/application/games/ports/price-cache.port.js";
import {
	getRegion,
	hasEdition,
	normalizeGameName,
	removeRegion,
} from "@/helpers/clear-string.js";

/**
 * A chave identifica o que o AllKeyShop pesquisa: o nome-base, a região e a
 * Edição. "Crysis 2 EU" e "Crysis 2" não se misturam, nem "Crysis 2" e "Crysis 2
 * Remastered"; quantidade (`x2`) fica de fora, porque o preço é por unidade.
 */
export const priceCacheKey = (gameName: string): string =>
	[
		"price",
		normalizeGameName(gameName),
		getRegion(gameName),
		[...hasEdition(gameName)].sort().join("+"),
	].join(":");

/**
 * Só o resultado definitivo vai para o cache. `failed` é transitório e guardá-lo
 * esconderia o jogo pelo TTL inteiro.
 *
 * Um preço com oferta na Gamivo mas sem `gamivo_id` é guardado mesmo assim: a
 * resolução do id não distingue "falhou" de "não há slug", e sem `API_KEY_GAMIVO`
 * ela nunca dá id. Recusar esse caso deixaria fora do cache justamente os jogos
 * com oferta na Gamivo, o caso mais comum. Custo aceito: uma falha transitória
 * na resolução do id fica guardada pelo TTL. Ver ADR 0008.
 */
const isCacheable = (lookup: PriceLookup): lookup is CachedPrice =>
	lookup.status !== "failed";

const withPrice = (game: FoundGames, catalog: CatalogPrice): FoundGames => {
	const region = getRegion(game.name);
	return {
		id: game.id,
		name: removeRegion(game.name),
		foundName: catalog.foundName,
		popularity: game.popularity,
		region: region === "global" ? "" : region.toUpperCase(),
		id_steam: game.id_steam,
		gamivo_id: catalog.gamivo_id,
		hasGamivoOffer: catalog.hasGamivoOffer,
		GamivoPrice: catalog.bestPrice,
	};
};

/**
 * O `PriceFetcher` que o `PriceGames` recebe: consulta o cache e só manda ao
 * catálogo (AllKeyShop) quem não estava lá. Decorator de propósito — o motor não
 * sabe que o cache existe, e "o que é cacheável" fica testável sem Redis.
 * Ver `docs/adr/0008-cache-de-preco-em-redis.md`.
 *
 * É também o `PriceLookupFetcher`: `lookup` é a busca com cache, um desfecho por
 * jogo, e `fetch` é ela no formato que o `PriceGames` pede.
 *
 * Sem `@Injectable()`: `application/` nunca importa `@nestjs/*`.
 */
export class CachedPriceFetcher implements PriceFetcher, PriceLookupFetcher {
	constructor(
		private readonly source: CatalogPriceSource,
		private readonly cache: PriceCache,
	) {}

	async fetch(games: FoundGames[]): Promise<PriceFetchResult> {
		const lookups = await this.lookup(games.map((game) => game.name));

		const priced: FoundGames[] = [];
		const failed: string[] = [];
		for (const game of games) {
			const lookup = lookups.get(game.name);
			if (lookup?.status === "priced") priced.push(withPrice(game, lookup.price));
			else if (lookup?.status === "failed") failed.push(game.name);
		}
		return { games: priced, failed };
	}

	async lookup(gameNames: string[]): Promise<Map<string, PriceLookup>> {
		if (gameNames.length === 0) return new Map();

		// Nomes diferentes podem cair na mesma chave ("Crysis™ 2" e "crysis 2"): o
		// cache e o catálogo trabalham por chave, e cada chave é pesquisada uma vez.
		const nameByKey = new Map<string, string>();
		for (const name of gameNames) {
			const key = priceCacheKey(name);
			if (!nameByKey.has(key)) nameByKey.set(key, name);
		}

		const lookups = new Map<string, PriceLookup>(
			await this.cache.get([...nameByKey.keys()]),
		);
		for (const [key, hit] of lookups) {
			const shown =
				hit.status === "priced"
					? `€${hit.price.bestPrice.toFixed(2)}`
					: "not found";
			console.log(`💾 [CACHE] hit: ${nameByKey.get(key)} → ${shown}`);
		}

		const misses = [...nameByKey].filter(([key]) => !lookups.has(key));
		if (misses.length > 0) {
			// Grava **jogo a jogo**, conforme o catálogo responde, e não no fim do
			// lote. Uma busca de 200 jogos leva minutos; interrompida no meio
			// (deploy, browser morto), ela deixa no cache o que já pesquisou, e a
			// próxima execução do mesmo pedido lê dali em vez de abrir o navegador
			// de novo — na prática, continua de onde parou (ADR 0008, ADR 0009).
			const keyByName = new Map(misses.map(([key, name]) => [name, key]));
			const stored = new Set<string>();
			const storeAsFound = async (name: string, lookup: PriceLookup) => {
				const key = keyByName.get(name);
				if (!key || !isCacheable(lookup)) return;
				await this.cache.set(new Map([[key, lookup]]));
				stored.add(key);
			};

			const fresh = await this.source.lookup(
				misses.map(([, name]) => name),
				storeAsFound,
			);

			// O que a fonte não informou pelo callback é gravado aqui, no fim: o
			// callback é a otimização, e isto é a garantia.
			const toStore = new Map<string, CachedPrice>();
			for (const [key, name] of misses) {
				const lookup = fresh.get(name);
				if (!lookup) continue;
				lookups.set(key, lookup);
				if (isCacheable(lookup) && !stored.has(key)) toStore.set(key, lookup);
			}
			if (toStore.size > 0) await this.cache.set(toStore);
		}

		const byName = new Map<string, PriceLookup>();
		for (const name of gameNames) {
			const lookup = lookups.get(priceCacheKey(name));
			if (lookup) byName.set(name, lookup);
		}
		return byName;
	}
}
