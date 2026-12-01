import type { ExecutionContext } from "@nestjs/common";
import { Logger, UnauthorizedException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "@/config/env.schema.js";
import {
	AllowedConsumers,
	apiConsumer,
	InternalSecretGuard,
	requestToken,
} from "@/nest/common/internal-secret.guard.js";

const INTERNAL = "internal-secret";
const CHATBOT = "chatbot-secret-0123456789abcdef0123456789";

const config = (values: Partial<Record<keyof Env, string | undefined>>) =>
	({ get: (key: keyof Env) => values[key] }) as unknown as ConfigService<
		Env,
		true
	>;

const both = config({
	INTERNAL_SECRET: INTERNAL,
	CHATBOT_INTERNAL_SECRET: CHATBOT,
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("apiConsumer", () => {
	it("tells the Sistema Estoque and web token from the chatbot's", () => {
		expect(apiConsumer(both, INTERNAL)).toBe("internal");
		expect(apiConsumer(both, CHATBOT)).toBe("chatbot");
	});

	it.each([
		["a wrong token", "wrong"],
		["an empty token", ""],
		["no token", undefined],
		["a token that is not a string", 42],
		["a prefix of a real token", INTERNAL.slice(0, -1)],
	])("accepts nobody with %s", (_label, token) => {
		expect(apiConsumer(both, token)).toBeUndefined();
	});

	it("accepts nothing for a consumer whose secret is not configured", () => {
		// Revogar o chatbot é tirar a variável dele: o token deixa de valer.
		const internalOnly = config({ INTERNAL_SECRET: INTERNAL });

		expect(apiConsumer(internalOnly, CHATBOT)).toBeUndefined();
		expect(apiConsumer(internalOnly, INTERNAL)).toBe("internal");
	});

	it("lets the chatbot in even without INTERNAL_SECRET", () => {
		expect(
			apiConsumer(config({ CHATBOT_INTERNAL_SECRET: CHATBOT }), CHATBOT),
		).toBe("chatbot");
	});

	it("never matches an empty configured secret", () => {
		expect(apiConsumer(config({ INTERNAL_SECRET: "   " }), "")).toBeUndefined();
	});
});

describe("requestToken", () => {
	it("reads the Bearer token the Sistema Estoque sends", () => {
		expect(
			requestToken({
				headers: { authorization: `Bearer ${INTERNAL}` },
				body: {},
			}),
		).toBe(INTERNAL);
	});

	it("accepts the scheme in any case", () => {
		expect(
			requestToken({
				headers: { authorization: `bearer ${INTERNAL}` },
				body: {},
			}),
		).toBe(INTERNAL);
	});

	it("falls back to internal_secret in the body without the header", () => {
		expect(
			requestToken({ headers: {}, body: { internal_secret: INTERNAL } }),
		).toBe(INTERNAL);
	});

	it("never looks at the body once the header is present", () => {
		// Duas fontes somadas dariam duas chances a quem testa tokens.
		expect(
			requestToken({
				headers: { authorization: "Bearer wrong" },
				body: { internal_secret: INTERNAL },
			}),
		).toBe("wrong");
		expect(
			requestToken({
				headers: { authorization: `Basic ${INTERNAL}` },
				body: { internal_secret: INTERNAL },
			}),
		).toBeUndefined();
	});

	it.each([
		["no body", undefined],
		["a body without the field", {}],
	])("finds nothing with %s", (_label, body) => {
		expect(requestToken({ headers: {}, body })).toBeUndefined();
	});
});

describe("InternalSecretGuard", () => {
	const reflector = new Reflector();

	/** Um handler com (ou sem) `@AllowedConsumers`, como o controller declara. */
	const handlerFor = (allowed?: readonly ("internal" | "chatbot")[]) => {
		class Routes {
			handler() {}
		}
		if (allowed) {
			AllowedConsumers(allowed)(
				Routes.prototype,
				"handler",
				Object.getOwnPropertyDescriptor(
					Routes.prototype,
					"handler",
				) as PropertyDescriptor,
			);
		}
		return Routes.prototype.handler;
	};

	const context = ({
		internal_secret,
		authorization,
		allowed,
		path = "/api/games/research/from-topic",
	}: {
		internal_secret?: string;
		authorization?: string;
		allowed?: readonly ("internal" | "chatbot")[];
		path?: string;
	}) =>
		({
			switchToHttp: () => ({
				getRequest: () => ({
					method: "POST",
					path,
					headers: authorization ? { authorization } : {},
					body: { internal_secret },
				}),
			}),
			getHandler: () => handlerFor(allowed),
		}) as unknown as ExecutionContext;

	it("lets either consumer through, and logs which one without the token", () => {
		const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
		const guard = new InternalSecretGuard(both, reflector);

		expect(guard.canActivate(context({ internal_secret: CHATBOT }))).toBe(true);
		expect(log).toHaveBeenCalledWith(
			"POST /api/games/research/from-topic authenticated as chatbot",
		);
		expect(log.mock.calls.flat().join("\n")).not.toContain(CHATBOT);
	});

	it("accepts the Bearer token", () => {
		vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
		const guard = new InternalSecretGuard(both, reflector);

		expect(
			guard.canActivate(context({ authorization: `Bearer ${INTERNAL}` })),
		).toBe(true);
	});

	it.each([
		["a wrong token", { internal_secret: "wrong" }],
		["a wrong Bearer token", { authorization: "Bearer wrong" }],
		["no token", {}],
	])("refuses %s with 401", (_label, request) => {
		const guard = new InternalSecretGuard(both, reflector);

		expect(() => guard.canActivate(context(request))).toThrow(
			UnauthorizedException,
		);
	});

	describe("on a route restricted to the internal consumer", () => {
		const allowed = ["internal"] as const;
		const path = "/api/lists/run";

		it("lets the Sistema Estoque in", () => {
			vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
			const guard = new InternalSecretGuard(both, reflector);

			expect(
				guard.canActivate(
					context({ authorization: `Bearer ${INTERNAL}`, allowed, path }),
				),
			).toBe(true);
		});

		it("refuses the chatbot's valid token with 401, and says so without the token", () => {
			// O chatbot não chama esta rota: aceitar o token dele só aumentaria o
			// que um vazamento do chatbot alcança (ADR 0012).
			const warn = vi
				.spyOn(Logger.prototype, "warn")
				.mockImplementation(() => {});
			const guard = new InternalSecretGuard(both, reflector);

			expect(() =>
				guard.canActivate(
					context({ authorization: `Bearer ${CHATBOT}`, allowed, path }),
				),
			).toThrow(UnauthorizedException);
			expect(warn).toHaveBeenCalledWith(
				"POST /api/lists/run refused the chatbot token",
			);
			expect(warn.mock.calls.flat().join("\n")).not.toContain(CHATBOT);
		});
	});
});
