import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SupplierDiscoveryQueue } from "@/application/suppliers/ports/supplier-discovery-queue.port.js";
import { EnqueueFindNewSuppliersUseCase } from "@/application/suppliers/use-cases/enqueue-find-new-suppliers.use-case.js";
import { AppConfigModule } from "@/nest/config/config.module.js";
import { SuppliersModule } from "@/nest/suppliers/suppliers.module.js";
import { SUPPLIERS_RUNNER } from "@/nest/suppliers/suppliers.tokens.js";

/**
 * O wiring da fila da Descoberta. A suíte roda sem `QUEUE_REDIS_URL`, então a
 * fila é a em memória; a durável está em `bullmq-job-queue.redis.test.ts`.
 */
describe("SuppliersModule", () => {
	const SUPPLIERS_ENV = [
		"STEAMTRADES_SESSION",
		"SISTEMA_ESTOQUE_URL",
		"EXTERNAL_SECRET",
		"INTERNAL_SECRET",
		"CHATBOT_INTERNAL_SECRET",
	] as const;
	const INTERNAL = "test-internal-secret";
	const CHATBOT = "test-chatbot-secret-0123456789abcdef0123";
	const savedEnv = Object.fromEntries(
		SUPPLIERS_ENV.map((key) => [key, process.env[key]]),
	);

	afterEach(() => {
		vi.restoreAllMocks();
		// Um caso define o ambiente da Descoberta; os seguintes não podem herdá-lo.
		for (const key of SUPPLIERS_ENV) {
			if (savedEnv[key] === undefined) delete process.env[key];
			else process.env[key] = savedEnv[key];
		}
	});

	it("runs the discovery requested through the use case, in the background", async () => {
		vi.spyOn(console, "log").mockImplementation(() => {});
		const runner = {
			run: vi.fn().mockResolvedValue({
				pagesVisited: 1,
				topicsProcessed: 0,
				suppliersCommented: 0,
			}),
		};
		const moduleRef = await Test.createTestingModule({
			imports: [AppConfigModule, SuppliersModule],
		})
			.overrideProvider(SUPPLIERS_RUNNER)
			.useValue(runner)
			.compile();

		await moduleRef.get(EnqueueFindNewSuppliersUseCase).execute();

		await vi.waitFor(() => expect(runner.run).toHaveBeenCalledTimes(1));
		await moduleRef.close();
	});

	it("answers 500 in the route's shape when the queue cannot store the request", async () => {
		// Antes da fila durável era sempre 202, e um restart perdia o pedido.
		process.env.STEAMTRADES_SESSION = "test-session";
		process.env.SISTEMA_ESTOQUE_URL = "http://sistema-estoque.test";
		process.env.EXTERNAL_SECRET = "test-external-secret";
		process.env.INTERNAL_SECRET = INTERNAL;
		vi.spyOn(console, "log").mockImplementation(() => {});
		const moduleRef = await Test.createTestingModule({
			imports: [AppConfigModule, SuppliersModule],
		})
			.overrideProvider(SupplierDiscoveryQueue)
			.useValue({
				enqueue: vi
					.fn()
					.mockRejectedValue(
						new Error("Suppliers queue unavailable: Redis is not connected"),
					),
			})
			.compile();
		const app = moduleRef.createNestApplication<NestExpressApplication>();
		app.useLogger(false);
		await app.init();

		const response = await request(app.getHttpServer())
			.post("/suppliers/find-new")
			.set("Authorization", `Bearer ${INTERNAL}`);

		expect(response.status).toBe(500);
		expect(response.body).toEqual({
			error: "Suppliers queue unavailable: Redis is not connected",
		});
		await app.close();
	});

	describe("the token (the 2026-11-28 incident)", () => {
		// Aberta, a rota deixava qualquer um disparar a varredura, que comenta
		// no SteamTrades com a nossa conta e grava fornecedores no Estoque.
		const appWithQueue = async () => {
			process.env.STEAMTRADES_SESSION = "test-session";
			process.env.SISTEMA_ESTOQUE_URL = "http://sistema-estoque.test";
			process.env.EXTERNAL_SECRET = "test-external-secret";
			process.env.INTERNAL_SECRET = INTERNAL;
			process.env.CHATBOT_INTERNAL_SECRET = CHATBOT;
			vi.spyOn(console, "log").mockImplementation(() => {});
			const queue = { enqueue: vi.fn().mockResolvedValue(undefined) };
			const moduleRef = await Test.createTestingModule({
				imports: [AppConfigModule, SuppliersModule],
			})
				.overrideProvider(SupplierDiscoveryQueue)
				.useValue(queue)
				.compile();
			const app = moduleRef.createNestApplication<NestExpressApplication>();
			app.useLogger(false);
			await app.init();
			return { app, queue };
		};

		it.each([
			["no token", {}],
			["a wrong Bearer token", { Authorization: "Bearer wrong" }],
			// O chatbot não chama esta rota (ADR 0012).
			["the chatbot's token", { Authorization: `Bearer ${CHATBOT}` }],
		])("refuses %s with 401 and enqueues nothing", async (_label, headers) => {
			const { app, queue } = await appWithQueue();

			const response = await request(app.getHttpServer())
				.post("/suppliers/find-new")
				.set(headers);

			expect(response.status).toBe(401);
			expect(response.body).toEqual({
				success: false,
				error: "Invalid internal_secret",
			});
			expect(queue.enqueue).not.toHaveBeenCalled();
			await app.close();
		});

		it("queues the discovery for the Sistema Estoque's Bearer token", async () => {
			const { app, queue } = await appWithQueue();

			const response = await request(app.getHttpServer())
				.post("/suppliers/find-new")
				.set("Authorization", `Bearer ${INTERNAL}`);

			expect(response.status).toBe(202);
			expect(queue.enqueue).toHaveBeenCalledTimes(1);
			await app.close();
		});
	});

	it("hands the use case the queue registered under the port", async () => {
		const queue = { enqueue: vi.fn().mockResolvedValue(undefined) };
		const moduleRef = await Test.createTestingModule({
			imports: [AppConfigModule, SuppliersModule],
		})
			.overrideProvider(SupplierDiscoveryQueue)
			.useValue(queue)
			.compile();

		await moduleRef.get(EnqueueFindNewSuppliersUseCase).execute();

		expect(queue.enqueue).toHaveBeenCalledWith({
			requestedAt: expect.any(String),
		});
		await moduleRef.close();
	});
});
