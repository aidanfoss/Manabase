import { describe, it, expect, vi } from "vitest";

const prints = [
  { name: "Sol Ring", set: "c21", collector_number: "263", prices: { usd: "1.50", usd_foil: "6.00" },
    purchase_uris: { tcgplayer: "https://partner.tcgplayer.com/c/1/2/3?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F111" } },
  { name: "Sol Ring", set: "cmm", collector_number: "410", prices: { usd: "0.99", usd_foil: null },
    purchase_uris: { tcgplayer: "https://partner.tcgplayer.com/c/1/2/3?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F222" } },
  { name: "Sol Ring", set: "ld", collector_number: "1", prices: { usd: null, usd_foil: null } },
];

vi.mock("../routes/scryfallLocal.js", () => ({
  getLocalCardByName: vi.fn(async (name) => {
    const lower = name.toLowerCase();
    if (lower === "sol ring") return { name: "Sol Ring", prints };
    if (lower === "sol rnig") return { name: "Sol Ring", prints }; // fuzzy fallback
    if (lower === "foil only") return { name: "Foil Only", prints: [{ set: "x", prices: { usd_foil: "3.00" } }] };
    return null;
  }),
}));

const { getTcgPlayerPrice, batchTcgPlayerPrices, tcgPlayerProductUrl } = await import("../services/tcgplayer.js");

describe("TCGPlayer pricing", () => {
  it("picks the cheapest nonfoil printing and links its product page", async () => {
    const res = await getTcgPlayerPrice("Sol Ring");
    expect(res).toMatchObject({ price: 0.99, set: "cmm", finish: "nonfoil", url: "https://www.tcgplayer.com/product/222" });
  });

  it("uses foil prices for foil requests", async () => {
    const res = await getTcgPlayerPrice("Sol Ring", { isFoil: true });
    expect(res).toMatchObject({ price: 6, set: "c21", finish: "foil" });
  });

  it("falls back to the other finish when the wanted one has no price", async () => {
    const res = await getTcgPlayerPrice("Foil Only");
    expect(res).toMatchObject({ price: 3, finish: "foil" });
  });

  it("does not price a fuzzy match or an unknown card", async () => {
    expect((await getTcgPlayerPrice("Sol Rnig")).price).toBeNull();
    const unknown = await getTcgPlayerPrice("Nope");
    expect(unknown.price).toBeNull();
    expect(unknown.url).toContain("tcgplayer.com/search/magic/product");
  });

  it("keys batch results by name, with foils separate", async () => {
    const res = await batchTcgPlayerPrices(["Sol Ring", { name: "Sol Ring", isFoil: true }, ""]);
    expect(Object.keys(res)).toEqual(["Sol Ring", "Sol Ring|foil"]);
  });

  it("only accepts tcgplayer.com product links", () => {
    expect(tcgPlayerProductUrl("https://partner.tcgplayer.com/c/1?u=https%3A%2F%2Fevil.example%2Fx")).toBeNull();
    expect(tcgPlayerProductUrl("not a url")).toBeNull();
  });
});
