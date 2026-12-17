/**
 * `POST /api/games/search-id-gamivo` pelo HTTP, com o `CachedPriceFetcher` e o use
 * case de verdade. Só o catálogo e o cache são dublês: nada abre browser, e a API da
 * Gamivo nunca é chamada. O token, o 400 e os formatos de erro estão na bateria de
 * contrato.
 */
import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	CatalogPriceSource,
	type CatalogResultListener,
	PopularityFetcher,
	type PriceLookup,
} from "@/application/games/ports/game-search.ports.js";
import {
	type CachedPrice,
	PriceCache,
} from "@/application/games/ports/price-cache.port.js";

const SECRET = "search-id-gamivo-secret";

const priced = (foundName: string, gamivo_id?: string): PriceLookup => ({
	status: "priced",
	price: { bestPrice: 4.99, hasGamivoOffer: true, gamivo_id, foundName },
});

describe("POST /api/games/search-id-gamivo", () => {
	let app: NestExpressApplication;
	const popularity = { fetch: vi.fn() };
	const store = new Map<string, CachedPrice>();
	let searched: string[] = [];
	let answers: Record<string, PriceLookup | Error> = {};

	const post = (games: unknown[]) =>
		request(app.getHttpServer())
			.post("/api/games/search-id-gamivo")
			.set("Authorization", `Bearer ${SECRET}`)
			.send({ games });

	beforeAll(async () => {
		vi.stubEnv("INTERNAL_SECRET", SECRET);
		// Depois do ambiente: o schema é validado no import do módulo de config.
		const { AppConfigModule } = await import("@/nest/config/config.module.js");
		const { GamesModule } = await import("@/nest/games/games.module.js");

		const moduleRef = await Test.createTestingModule({
			imports: [AppConfigModule, GamesModule],
		})
			.overrideProvider(PopularityFetcher)
			.useValue(popularity)
			.overrideProvider(CatalogPriceSource)
			.useValue({
				lookup: async (names: string[], onResult?: CatalogResultListener) => {
					const results = new Map<string, PriceLookup>();
					for (const name of names) {
						searched.push(name);
						const answer = answers[name] ?? { status: "not-found" };
						if (answer instanceof Error) throw answer;
						results.set(name, answer);
						await onResult?.(name, answer);
					}
					return results;
				},
			})
			.overrideProvider(PriceCache)
			.useValue({
				get: async (keys: string[]) =>
					new Map([...store].filter(([key]) => keys.includes(key))),
				set: async (entries: Map<string, CachedPrice>) => {
					for (const [key, value] of entries) store.set(key, value);
				},
				status: async () => "up",
			})
			.compile();

		app = moduleRef.createNestApplication<NestExpressApplication>();
		app.setGlobalPrefix("api");
		await app.init();
	});

	beforeEach(() => {
		store.clear();
		searched = [];
		answers = {};
	});

	afterAll(async () => {
		await app?.close();
		vi.unstubAllEnvs();
	});

	it("answers every game, with the region of the field, and never asks SteamCharts", async () => {
		answers = {
			"Deep Rock Galactic: Survivor": priced(
				"Deep Rock Galactic Survivor",
				"12345",
			),
			"Crysis 2 EU": priced("Crysis 2"),
		};

		const response = await post([
			{ id: 42, name: "Deep Rock Galactic: Survivor", region: "" },
			{ id: 43, name: "Unknown Game", region: "" },
			{ id: 44, name: "Crysis 2 ROW", region: "EU" },
		]);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			success: true,
			data: {
				games: [
					{ id: 42, status: "found", gamivo_id: "12345" },
					{ id: 43, status: "not-found", reason: "not-in-catalog" },
					{ id: 44, status: "failed" },
				],
			},
		});
		expect(searched).toEqual([
			"Deep Rock Galactic: Survivor",
			"Unknown Game",
			"Crysis 2 EU",
		]);
		expect(popularity.fetch).not.toHaveBeenCalled();
	});

	it("returns 500 when the browser dies, and the next call only searches what was missing", async () => {
		const games = [
			{ id: 1, name: "Hades", region: "" },
			{ id: 2, name: "Celeste", region: "" },
		];
		answers = {
			Hades: priced("Hades", "111"),
			Celeste: new Error("browser died"),
		};

		expect((await post(games)).status).toBe(500);

		answers.Celeste = priced("Celeste", "222");
		const retry = await post(games);

		expect(retry.body.data.games).toEqual([
			{ id: 1, status: "found", gamivo_id: "111" },
			{ id: 2, status: "found", gamivo_id: "222" },
		]);
		expect(searched).toEqual(["Hades", "Celeste", "Celeste"]);
	});
});
