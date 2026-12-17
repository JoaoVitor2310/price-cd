import { describe, expect, it } from "vitest";
import { matchRequestedProduct } from "@/domain/games/requested-product.js";

describe("matchRequestedProduct", () => {
	it.each([
		["Hades", "Hades"],
		["Crysis 2 EU", "Crysis™ 2"],
		// A Edição é resolvida dentro da página: faltar no título é o normal.
		["Crysis 2 Deluxe Edition", "Crysis 2"],
		["Skyrim Special Edition", "Skyrim Special Edition"],
		["Mega Man X4", "Mega Man X4"],
		["The Witcher 3 ROW", "The Witcher® 3"],
		["Dungeons II", "Dungeons 2"],
	])("accepts %s found as %s", (requested, found) => {
		expect(matchRequestedProduct(requested, found)).toBe("same");
	});

	it("refuses Skyrim found as Skyrim Special Edition: another version of the game", () => {
		expect(matchRequestedProduct("Skyrim", "Skyrim Special Edition")).toBe(
			"other-version",
		);
	});

	// A busca abriu a página errada; a Edição pedida pode estar na do jogo comum.
	it.each([
		["Skyrim Deluxe", "Skyrim Special Edition"],
		["Crysis 2 Deluxe Edition", "Crysis 2 Remastered"],
	])("cannot tell whether %s exists from %s", (requested, found) => {
		expect(matchRequestedProduct(requested, found)).toBe("uncertain");
	});

	it.each([
		["Mega Man X4", "Mega Man"],
		["Mega Man", "Mega Man X4"],
		["Mega Man X4", "Mega Man X5"],
		["Mega Man X", "Mega Man 10"],
		["The Forest", "Forest"],
	])(
		"cannot tell %s from %s: the normalization makes them equal",
		(requested, found) => {
			expect(matchRequestedProduct(requested, found)).toBe("uncertain");
		},
	);
});
