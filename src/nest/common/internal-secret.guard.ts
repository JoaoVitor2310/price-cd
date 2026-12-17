import {
	type CanActivate,
	type ExecutionContext,
	Injectable,
	Logger,
	UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import type { Env } from "@/config/env.schema.js";
import { constantTimeEqual } from "@/lib/constant-time-equal.js";

/**
 * Quem chamou a rota, pelo token que mandou. Ver
 * `docs/adr/0012-um-token-por-consumidor-da-pesquisa.md`.
 *
 * - `internal`: o `INTERNAL_SECRET` — a interface web e o Sistema Estoque;
 * - `chatbot`: o `CHATBOT_INTERNAL_SECRET`, só do chatbot, para revogá-lo sem
 *   mexer nos outros.
 */
export type ApiConsumer = "internal" | "chatbot";

const CONSUMER_SECRETS = [
	["internal", "INTERNAL_SECRET"],
	["chatbot", "CHATBOT_INTERNAL_SECRET"],
] as const satisfies ReadonlyArray<readonly [ApiConsumer, keyof Env]>;

/**
 * O consumidor dono do token, ou `undefined` se ele não bate com nenhum segredo
 * configurado. Segredo ausente (ou vazio) não aceita nada.
 *
 * Compara com **todos** os segredos, sempre, em tempo constante: parar no
 * primeiro que casa diria pelo tempo de qual consumidor é o token.
 */
export const apiConsumer = (
	config: ConfigService<Env, true>,
	token: unknown,
): ApiConsumer | undefined => {
	if (typeof token !== "string" || token === "") return undefined;

	let found: ApiConsumer | undefined;
	for (const [consumer, key] of CONSUMER_SECRETS) {
		const secret = config.get(key, { infer: true })?.trim();
		if (secret && constantTimeEqual(token, secret)) found ??= consumer;
	}
	return found;
};

/**
 * O token da requisição: o `Authorization: Bearer <token>` (como o Sistema
 * Estoque manda, pelo `Http::withToken`) ou o campo `internal_secret` do corpo
 * (como a interface web e o chatbot mandam desde sempre).
 *
 * Com o header presente, **só ele vale**: o corpo não é consultado. Duas fontes
 * somadas dariam duas chances a quem testa tokens, e um header errado com um
 * corpo certo seria um pedido mal formado de qualquer jeito.
 */
export const requestToken = (
	request: Pick<Request, "headers" | "body">,
): unknown => {
	const authorization = request.headers?.authorization;
	if (typeof authorization === "string" && authorization.trim() !== "") {
		const match = authorization.match(/^Bearer\s+(\S+)\s*$/i);
		return match?.[1];
	}
	return request.body?.internal_secret;
};

const logger = new Logger("InternalAuth");

/**
 * Registra quem entrou, nunca o token: é o que diz se dá para revogar um. A rota
 * sai da própria requisição.
 */
export const logApiConsumer = (
	request: Pick<Request, "method" | "path">,
	consumer: ApiConsumer,
): void => {
	logger.log(`${request.method} ${request.path} authenticated as ${consumer}`);
};

/**
 * Restringe a rota a alguns consumidores. Sem o decorator, o guard aceita
 * qualquer token configurado — o caso da `from-topic`, que o chatbot usa.
 *
 * `lists/run`, `suppliers/find-new` e `games/search-id-gamivo` aceitam só `internal`: quem as chama é o
 * Sistema Estoque, e o token do chatbot ali só aumentaria o que um vazamento do
 * chatbot alcança (ADR 0012, "Rotas que só o Sistema Estoque chama").
 */
export const AllowedConsumers =
	Reflector.createDecorator<readonly ApiConsumer[]>();

/**
 * Recusa com 401 quem não manda um token válido, **antes** da validação do
 * corpo: guard roda antes de pipe, e quem não tem o token não precisa saber as
 * regras dos campos. Recusar aqui também garante que nada é enfileirado: o
 * handler nem roda.
 *
 * Serve às rotas sem modo demonstração. `research` não pode usá-lo: lá, token
 * errado responde 200 com o demo (`docs/nest-conceitos.md` §6).
 */
@Injectable()
export class InternalSecretGuard implements CanActivate {
	constructor(
		private readonly config: ConfigService<Env, true>,
		private readonly reflector: Reflector,
	) {}

	canActivate(context: ExecutionContext): boolean {
		const request = context.switchToHttp().getRequest<Request>();
		const consumer = apiConsumer(this.config, requestToken(request));
		const allowed = this.reflector.get(AllowedConsumers, context.getHandler());

		if (consumer && (!allowed || allowed.includes(consumer))) {
			logApiConsumer(request, consumer);
			return true;
		}

		if (consumer) {
			// Token válido na rota errada: vale saber, sem nunca registrar o token.
			logger.warn(
				`${request.method} ${request.path} refused the ${consumer} token`,
			);
		}

		throw new UnauthorizedException({
			success: false,
			error: "Invalid internal_secret",
		});
	}
}
