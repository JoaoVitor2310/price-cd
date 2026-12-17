/**
 * Dublês dos adaptadores de infraestrutura usados pela bateria de contrato.
 *
 * A costura é `infrastructure/` de propósito: troca só o que fala com o mundo
 * externo (SteamCharts, AllKeyShop, SteamTrades, filas) e deixa controller, use
 * cases e domínio rodando de verdade — que é exatamente o caminho que o contrato
 * HTTP precisa exercitar.
 *
 * Nada aqui abre browser: a bateria de contrato roda em milissegundos e não
 * depende de rede, porque o que ela verifica é forma de resposta HTTP, não
 * scraping. O comportamento do scraping é coberto pelos testes de unidade.
 */

import type { FoundGames } from "@/application/games/game.types.js";
import type { PriceLookup } from "@/application/games/ports/game-search.ports.js";
import { ResearchQueueUnavailableError } from "@/application/games/ports/research-queue.port.js";
import { CONTRACT_BOOM, CONTRACT_QUEUE_DOWN } from "./contract-cases.js";

/** Um jogo plausível, com preço e popularidade acima de qualquer piso. */
export const contractGame = (name: string, id = 1): FoundGames => ({
	id,
	name,
	foundName: name,
	id_steam: "1145360",
	popularity: 5000,
	region: "ROW",
	// O preset `lists` exige Gamivo, e o corte agora é do motor (ADR 0008).
	hasGamivoOffer: true,
	GamivoPrice: 4.2,
});

/**
 * Torna um dublê construtível: mock de classe é chamado com `new` (pelo
 * `useClass` do Nest ou direto no módulo), e desde o Vitest 4 um `vi.fn` com
 * arrow function lança `is not a constructor`. Por isso `function`, não arrow.
 */
export const asConstructor = <T extends object>(make: () => T) => {
	// biome-ignore lint/complexity/useArrowFunction: precisa ser construtível (`new`)
	return function () {
		return make();
	};
};

export const popularityFetcherDouble = () => ({
	fetch: async (gameNames: string[], _lookup: boolean) => {
		// O único jeito declarativo de um caso de contrato provocar um 500: sem
		// isso os três formatos de erro interno ficariam sem portão.
		if (gameNames.includes(CONTRACT_BOOM)) {
			throw new Error("contract double: forced failure");
		}
		return gameNames.map((name, index) => contractGame(name, index + 1));
	},
});

export const priceFetcherDouble = () => ({
	fetch: async (games: FoundGames[]) => ({ games, failed: [] }),
});

/** Um desfecho por nome, para o contrato de `search-id-gamivo`. */
export const priceLookupFetcherDouble = () => ({
	lookup: async (gameNames: string[]) => {
		if (gameNames.includes(CONTRACT_BOOM)) {
			throw new Error("contract double: forced failure");
		}
		const outcome = (name: string): PriceLookup => {
			if (name === "Gone") return { status: "not-found" };
			if (name === "Flaky") return { status: "failed" };
			return {
				status: "priced",
				price: {
					bestPrice: 4.2,
					hasGamivoOffer: name !== "Unsold",
					gamivo_id: name === "Unsold" ? undefined : "12345",
					foundName: name,
				},
			};
		};
		return new Map(gameNames.map((name) => [name, outcome(name)]));
	},
});

export const tradeImporterDouble = () => ({
	import: async () => {},
});

/**
 * Agendador inerte: registra a tarefa e **não a executa**.
 *
 * É o que mantém os casos de 202 honestos — o contrato do endpoint é "aceitei e
 * enfileirei", e rodar a tarefa de verdade arrastaria scraping real para dentro
 * de um teste de contrato.
 */
export const schedulerDouble = () => {
	const scheduled: Array<() => Promise<void>> = [];
	return {
		scheduled,
		schedule: (task: () => Promise<void>) => {
			scheduled.push(task);
		},
	};
};

/**
 * Fila inerte do Reabastecimento ou da Descoberta: guarda o pedido e **não o
 * executa**, pelo mesmo motivo do `schedulerDouble`.
 */
export const jobQueueDouble = (label: string) => {
	const enqueued: unknown[] = [];
	return {
		enqueued,
		enqueue: async (request: { steam_id?: string }) => {
			// O mesmo erro do adapter real com o Redis fora (`bullmq-job-queue.ts`).
			// A Descoberta não tem corpo, então o caso dela liga a recusa pelo
			// `env` (`CONTRACT_QUEUE_DOWN` com o nome da fila).
			if (
				request.steam_id === CONTRACT_QUEUE_DOWN ||
				process.env.CONTRACT_QUEUE_DOWN === label
			) {
				throw new Error(`${label} queue unavailable: Redis is not connected`);
			}
			enqueued.push(request);
		},
	};
};

/**
 * Fila da pesquisa inerte: guarda o pedido e **não o executa**, pelo mesmo
 * motivo do `schedulerDouble`. Responde `in-memory` no health, como a fila real
 * da suíte (que roda sem `QUEUE_REDIS_URL`).
 */
export const researchQueueDouble = () => {
	const enqueued: unknown[] = [];
	return {
		enqueued,
		enqueue: async (request: { gameNames?: string[] }) => {
			// O mesmo erro do adapter real com o Redis fora (`bullmq-research-queue.ts`).
			if (request.gameNames?.includes(CONTRACT_QUEUE_DOWN)) {
				throw new ResearchQueueUnavailableError("Redis is not connected");
			}
			enqueued.push(request);
		},
		previousRun: async () => "none" as const,
		forget: async () => {},
		status: async () => "in-memory" as const,
	};
};

/**
 * Fetcher de Listas inerte: nunca abre browser.
 *
 * O `FetchListTopic` real é dono de uma sessão de Chromium. Deixá-lo passar num
 * teste de contrato sobe um browser que ninguém fecha — o modo de falha que já
 * derrubou a VPS por OOM.
 */
export const listTopicFetcherDouble = () => ({
	fetchUserLists: async () => [],
	fetchList: async () => ({
		topicRef: "",
		status: "inactive" as const,
		gameNames: [],
	}),
	dispose: async () => {},
});
