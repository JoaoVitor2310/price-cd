import {
	Body,
	Controller,
	HttpCode,
	HttpStatus,
	Post,
	UseFilters,
	UseGuards,
} from "@nestjs/common";
import { EnqueueRunListsUseCase } from "@/application/lists/use-cases/enqueue-run-lists.use-case.js";
import {
	AllowedConsumers,
	InternalSecretGuard,
} from "@/nest/common/internal-secret.guard.js";
import { ListsLegacyErrorFilter } from "@/nest/lists/lists-legacy-error.filter.js";
import { ZodValidationPipe } from "@/nest/common/zod-validation.pipe.js";
import {
	enqueueRunListSchema,
	type SupplierListRequest,
} from "@/schemas/list.schema.js";

/**
 * O Reabastecimento de Fornecedores.
 *
 * Substitui `routes/list/run-list.route.ts` e `controllers/lists/run-lists.controller.ts`.
 * A rota só enfileira: o trabalho real — raspar as Listas do SteamTrades,
 * precificar e criar a Trade — leva minutos e roda em background.
 *
 * Exige o `INTERNAL_SECRET` (Bearer ou `internal_secret`): o job cria Trade no
 * Sistema Estoque com o segredo do price-cd, então aberta ela deixava qualquer
 * um na internet criar Trades em nosso nome (o incidente de 2026-11-28). Só o
 * consumidor `internal`: o chatbot não chama esta rota (ADR 0012).
 */
@Controller("lists")
@UseFilters(ListsLegacyErrorFilter)
export class ListsController {
	constructor(
		private readonly enqueueRunListsUseCase: EnqueueRunListsUseCase,
	) {}

	// 202, não 200: o contrato é "aceitei e enfileirei", não "terminei".
	// Sem isto o `@Post()` responderia 201.
	@Post("run")
	@HttpCode(HttpStatus.ACCEPTED)
	@UseGuards(InternalSecretGuard)
	@AllowedConsumers(["internal"])
	async run(
		@Body(new ZodValidationPipe(enqueueRunListSchema)) body: SupplierListRequest,
	) {
		await this.enqueueRunListsUseCase.execute({ request: body });
		return { success: true, status: "queued" };
	}
}
