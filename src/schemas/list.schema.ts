import * as z from "zod";

/**
 * `internal_secret` é aceito para o token poder vir no corpo, como nas rotas de
 * pesquisa, e **sai na validação**: quem o confere é o `InternalSecretGuard`, e o
 * pedido validado vira o payload persistido na fila — o segredo nunca vai para
 * o Redis.
 */
export const enqueueRunListSchema = z
	.strictObject({
		steam_id: z.string().min(1, { message: "steam_id is required" }),
		checkGamivoOffer: z.boolean().default(true),
		internal_secret: z.string().optional(),
	})
	.transform(({ internal_secret: _secret, ...request }) => request);

export type SupplierListRequest = z.infer<typeof enqueueRunListSchema>;
