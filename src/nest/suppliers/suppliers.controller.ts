import {
	Controller,
	Logger,
	HttpCode,
	HttpStatus,
	Post,
	UseFilters,
	UseGuards,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "@/config/env.schema.js";
import {
	AllowedConsumers,
	InternalSecretGuard,
} from "@/nest/common/internal-secret.guard.js";
import { assertSuppliersEnv } from "@/nest/suppliers/suppliers.module.js";
import { SuppliersLegacyErrorFilter } from "@/nest/suppliers/suppliers-legacy-error.filter.js";
import { EnqueueFindNewSuppliersUseCase } from "@/application/suppliers/use-cases/enqueue-find-new-suppliers.use-case.js";

/**
 * A Descoberta de Fornecedores.
 *
 * Substitui `routes/suppliers.route.ts` e
 * `controllers/suppliers/find-new-suppliers.controller.ts`.
 *
 * Não valida corpo nenhum: a rota ignora o que for enviado — a varredura é
 * sempre a mesma. Por isso não há `@Body` nem pipe aqui, e nenhum filter
 * próprio: esta rota não tem 400 no contrato.
 *
 * Exige o `INTERNAL_SECRET` no `Authorization: Bearer` (o corpo é ignorado, mas o
 * guard também aceita `internal_secret` nele): a varredura comenta no SteamTrades
 * com a nossa conta e grava fornecedores no Sistema Estoque. Aberta, foi o que
 * deixou qualquer um disparar a varredura pela internet (2026-11-28). Só o
 * consumidor `internal` (ADR 0012).
 */
@Controller("suppliers")
@UseFilters(SuppliersLegacyErrorFilter)
export class SuppliersController {
	private readonly logger = new Logger(SuppliersController.name);

	constructor(
		private readonly enqueueFindNewSuppliers: EnqueueFindNewSuppliersUseCase,
		private readonly config: ConfigService<Env, true>,
	) {}

	@Post("find-new")
	@HttpCode(HttpStatus.ACCEPTED)
	@UseGuards(InternalSecretGuard)
	@AllowedConsumers(["internal"])
	async findNew() {
		// Falha ainda no ciclo da requisição se faltar configuração — depois de
		// enfileirado não há mais ninguém para receber o erro. O Express faz o
		// mesmo dentro de `createFindNewSuppliersRunner()`.
		assertSuppliersEnv(this.config);

		this.logger.log("Queuing new suppliers search…");
		await this.enqueueFindNewSuppliers.execute();
		return { success: true, status: "queued" };
	}
}
