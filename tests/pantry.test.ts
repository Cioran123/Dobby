import { describe, expect, it } from "vitest";
import { listText, shoppingList } from "@/lib/office/pantry";

describe("shopping list", () => {
  it("buys the full target when out", () =>
    expect(shoppingList([{ item: "lays_chips", level: "out" }])).toEqual([{ item: "lays_chips", product: "Lay's classic potato chips", qty: 3 }]));
  it("buys half the target, rounded up, when low", () => expect(shoppingList([{ item: "oreos", level: "low" }])[0].qty).toBe(2));
  it("skips full items", () => expect(shoppingList([{ item: "coke", level: "full" }])).toEqual([]));
  it("ignores unknown items", () => expect(shoppingList([{ item: "caviar", level: "out" }])).toEqual([]));
  it("uses the worst level for a duplicate item", () => {
    expect(shoppingList([{ item: "lays_chips", level: "low" }, { item: "lays_chips", level: "out" }])[0].qty).toBe(3);
    expect(shoppingList([{ item: "lays_chips", level: "out" }, { item: "lays_chips", level: "full" }])[0].qty).toBe(3);
  });
  it("keeps par-list order", () =>
    expect(shoppingList([{ item: "coke", level: "out" }, { item: "granola_bars", level: "low" }]).map((r) => r.item)).toEqual(["granola_bars", "coke"]));
});

describe("listText", () => {
  it("writes one line per item", () =>
    expect(listText([{ product: "Oreo cookies family size", qty: 2 }, { product: "Ritz crackers", qty: 1 }])).toBe(
      "- 2 × Oreo cookies family size\n- 1 × Ritz crackers",
    ));
});
