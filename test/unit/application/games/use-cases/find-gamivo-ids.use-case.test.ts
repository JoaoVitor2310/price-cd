/**
 * Roda com o `CachedPriceFetcher` de verdade: o cache e a deduplicação por chave
 * fazem parte do que o use case promete. Só o catálogo e o armazenamento são dublês.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
	CatalogPrice,
	CatalogResultListener,
	PriceLookup,
} from "@/application/games/ports/game-search.ports.js";
import type { CachedPrice } from "@/application/games/ports/price-cache.port.js";
import {
	CachedPriceFetcher,
	priceCacheKey,
} from "@/application/games/services/cached-price-fetcher.js";
import {
	FindGamivoIdsUseCase,
	type GamivoIdRequest,
} from "@/application/games/use-cases/find-gamivo-ids.use-case.js";

const priced = (
	foundName: string,
	overrides: Partial<CatalogPrice> = {},
): CachedPrice => ({
	status: "priced",
	price: {
		bestPrice: 4.99,
		hasGamivoOffer: true,
		gamivo_id: "12345",
		foundName,
		...overrides,
	},
});

/** `answers` é por nome pesquisado; um `Error` derruba o lote naquele jogo. */
const build = (
	answers: Record<string, PriceLookup | Error>,
	cached: Record<string, CachedPrice> = {},
) => {
	const store = new Map(Object.entries(cached));
	const searched: string[] = [];
	const source = {
		lookup: async (names: string[], onResult?: CatalogResultListener) => {
			const results = new Map<string, PriceLookup>();
			for (const name of names) {
				searched.push(name);
				const answer = answers[name];
				if (answer instanceof Error) throw answer;
				if (!answer) continue;
				results.set(name, answer);
				await onResult?.(name, answer);
			}
			return results;
		},
	};
	const cache = {
		get: async (keys: string[]) =>
			new Map(
				keys.flatMap((key) => {
					const entry = store.get(key);
					return entry ? [[key, entry] as const] : [];
				}),
			),
		set: async (entries: Map<string, CachedPrice>) => {
			for (const [key, value] of entries) store.set(key, value);
		},
		status: async () => "up" as const,
	};
	const useCase = new FindGamivoIdsUseCase(
		new CachedPriceFetcher(source, cache),
	);
	return { useCase, searched, answers };
};

const game = (
	name: string,
	region: GamivoIdRequest["region"] = "",
	id = 42,
): GamivoIdRequest => ({ id, name, region });

beforeEach(() => {
	vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("FindGamivoIdsUseCase", () => {
	it("found: returns the id the catalog resolved", async () => {
		const { useCase } = build({ Hades: priced("Hades") });

		expect(await useCase.execute([game("Hades")])).toEqual([
			{ id: 42, status: "found", gamivo_id: "12345" },
		]);
	});

	describe("not-found", () => {
		it("when the catalog does not have the game", async () => {
			const { useCase } = build({ Hades: { status: "not-found" } });

			expect(await useCase.execute([game("Hades")])).toEqual([
				{ id: 42, status: "not-found", reason: "not-in-catalog" },
			]);
		});

		it("when the game is there but Gamivo does not sell it", async () => {
			const { useCase } = build({
				Hades: priced("Hades", { hasGamivoOffer: false, gamivo_id: undefined }),
			});

			expect(await useCase.execute([game("Hades")])).toEqual([
				{ id: 42, status: "not-found", reason: "no-offer" },
			]);
		});

		it("when only another version of the game exists, never its id", async () => {
			const { useCase } = build({ Skyrim: priced("Skyrim Special Edition") });

			expect(await useCase.execute([game("Skyrim")])).toEqual([
				{ id: 42, status: "not-found", reason: "not-in-catalog" },
			]);
		});
	});

	describe("failed", () => {
		it("when the search failed", async () => {
			const { useCase } = build({ Hades: { status: "failed" } });

			expect(await useCase.execute([game("Hades")])).toEqual([
				{ id: 42, status: "failed" },
			]);
		});

		it("when nobody answered for the game", async () => {
			const { useCase } = build({});

			expect(await useCase.execute([game("Hades")])).toEqual([
				{ id: 42, status: "failed" },
			]);
		});

		it("when Gamivo sells it but the id was not resolved", async () => {
			const { useCase } = build({
				Hades: priced("Hades", { gamivo_id: undefined }),
			});

			expect(await useCase.execute([game("Hades")])).toEqual([
				{ id: 42, status: "failed" },
			]);
		});

		it("when the id is not made of digits only", async () => {
			const { useCase } = build({
				Hades: priced("Hades", { gamivo_id: "hades-slug" }),
			});

			expect(await useCase.execute([game("Hades")])).toEqual([
				{ id: 42, status: "failed" },
			]);
		});

		it.each([
			["Mega Man X4", "Mega Man"],
			["Mega Man X", "Mega Man 10"],
			["The Forest", "Forest"],
			["Skyrim Deluxe", "Skyrim Special Edition"],
		])("when %s is found as %s, never its id", async (requested, found) => {
			const { useCase } = build({ [requested]: priced(found) });

			expect(await useCase.execute([game(requested)])).toEqual([
				{ id: 42, status: "failed" },
			]);
		});
	});

	describe("region", () => {
		it("searches the region of the field, not the tag in the name", async () => {
			const { useCase, searched } = build({
				"Crysis 2 ROW": priced("Crysis 2", { gamivo_id: "1" }),
				"Crysis 2": priced("Crysis 2", { gamivo_id: "2" }),
			});

			const results = await useCase.execute([
				game("Crysis 2 EU", "ROW", 1),
				game("Crysis 2 EU", "", 2),
			]);

			expect(searched).toEqual(["Crysis 2 ROW", "Crysis 2"]);
			expect(results).toEqual([
				{ id: 1, status: "found", gamivo_id: "1" },
				{ id: 2, status: "found", gamivo_id: "2" },
			]);
		});
	});

	it("logs each game with its outcome and the reason, then the totals", async () => {
		const log = vi.spyOn(console, "log").mockImplementation(() => {});
		const { useCase } = build({
			"Crysis 2 EU": priced("Crysis™ 2"),
			Skyrim: priced("Skyrim Special Edition"),
			Hades: priced("Hades", { hasGamivoOffer: false, gamivo_id: undefined }),
			Celeste: priced("Celeste", { gamivo_id: undefined }),
			Gone: { status: "not-found" },
			"The Forest": priced("Forest"),
			Flaky: { status: "failed" },
		});

		await useCase.execute([
			game("Crysis 2", "EU", 1),
			game("Skyrim", "", 2),
			game("Hades", "", 3),
			game("Celeste", "", 4),
			game("Gone", "", 5),
			game("The Forest", "", 6),
			game("Flaky", "", 7),
		]);

		const lines = log.mock.calls
			.map(([line]) => String(line))
			.filter((line) => line.includes("[GAMIVO ID]"))
			.map((line) => line.replace("🔎 [GAMIVO ID] ", ""));
		expect(lines).toEqual([
			'#1 "Crysis 2 EU" → found (12345, as "Crysis™ 2")',
			'#2 "Skyrim" → not-found (only another version exists: "Skyrim Special Edition")',
			'#3 "Hades" → not-found (no Gamivo offer)',
			'#4 "Celeste" → failed (Gamivo offer exists, id not resolved)',
			'#5 "Gone" → not-found (game, region or edition not in the catalog)',
			'#6 "The Forest" → failed (may not be the same game: "Forest")',
			'#7 "Flaky" → failed (search failed)',
			"1 found, 3 not found, 3 failed",
		]);
	});

	it("searches duplicates once and answers each of them, in the order of the request", async () => {
		const { useCase, searched } = build({
			Hades: priced("Hades"),
			Celeste: { status: "not-found" },
		});

		const results = await useCase.execute([
			game("Hades", "", 1),
			game("Celeste", "", 2),
			game("HADES™", "", 3),
			game("Hades", "", 4),
		]);

		expect(searched).toEqual(["Hades", "Celeste"]);
		expect(results).toEqual([
			{ id: 1, status: "found", gamivo_id: "12345" },
			{ id: 2, status: "not-found", reason: "not-in-catalog" },
			{ id: 3, status: "found", gamivo_id: "12345" },
			{ id: 4, status: "found", gamivo_id: "12345" },
		]);
	});

	it("answers from the price cache without searching, with the same key as the price research", async () => {
		const { useCase, searched } = build(
			{},
			{
				[priceCacheKey("Hades")]: priced("Hades"),
				[priceCacheKey("Crysis 2 EU")]: { status: "not-found" },
				// O preço sem id é guardado de propósito (ADR 0008); aqui é `failed`.
				[priceCacheKey("Celeste")]: priced("Celeste", { gamivo_id: undefined }),
			},
		);

		const results = await useCase.execute([
			game("Hades", "", 1),
			game("Crysis 2", "EU", 2),
			game("Celeste", "", 3),
		]);

		expect(searched).toEqual([]);
		expect(results).toEqual([
			{ id: 1, status: "found", gamivo_id: "12345" },
			{ id: 2, status: "not-found", reason: "not-in-catalog" },
			{ id: 3, status: "failed" },
		]);
	});

	it("when the browser dies mid-batch, throws and does not search the resolved games again", async () => {
		const { useCase, searched, answers } = build({
			Hades: priced("Hades"),
			Celeste: new Error("browser died"),
		});
		const request = [game("Hades", "", 1), game("Celeste", "", 2)];

		await expect(useCase.execute(request)).rejects.toThrow("browser died");

		answers.Celeste = priced("Celeste", { gamivo_id: "777" });
		const results = await useCase.execute(request);

		expect(searched).toEqual(["Hades", "Celeste", "Celeste"]);
		expect(results).toEqual([
			{ id: 1, status: "found", gamivo_id: "12345" },
			{ id: 2, status: "found", gamivo_id: "777" },
		]);
	});
});
