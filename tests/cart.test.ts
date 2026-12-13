import { describe, expect, it } from "vitest";
import { cartOk, cartReport, setQuantityJs } from "@/lib/agent/cart";

const cart = { items: [{ name: "Lay's Classic", quantity: 3, price: 12.57 }, { name: "Oreo", quantity: 2, price: 9.96 }], subtotal: 22.53 };

describe("cart", () => {
  it("passes a non-empty cart within budget", () => expect(cartOk(cart, 80)).toBe(true));
  it("fails an empty or over-budget cart", () => {
    expect(cartOk({ items: [], subtotal: 0 }, 80)).toBe(false);
    expect(cartOk(cart, 20)).toBe(false);
  });
  it("reports counts and money from the cart", () =>
    expect(cartReport(cart, 80, "https://www.walmart.com/cart", "Swapped Oreo size.")).toBe(
      [
        "Cart ready: 2 items (5 units), $22.53, under your $80.00 limit.",
        "- 3 × Lay's Classic ($12.57)",
        "- 2 × Oreo ($9.96)",
        "Agent notes: Swapped Oreo size.",
        "Cart: https://www.walmart.com/cart",
      ].join("\n"),
    ));
});

describe("cart with shipping", () => {
  const shipped = { ...cart, total: 84.78 };
  it("budgets against the total", () => expect(cartOk(shipped, 80)).toBe(false));
  it("reports both", () => expect(cartReport(shipped, 80, "u").split("\n")[0]).toBe("Cart ready: 2 items (5 units), $22.53 ($84.78 with shipping/fees), OVER your $80.00 limit."));
});

it("quantity setter is valid JavaScript, with quotes in the name", () =>
  expect(() => new Function(`return ${setQuantityJs(`Lay's "Classic"`, 3)}`)).not.toThrow());
