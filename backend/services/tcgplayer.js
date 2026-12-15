import { getLocalCardByName } from "../routes/scryfallLocal.js";
import { cardKey } from "./deckStatus.js";

// TCGPlayer no longer issues API keys, so prices come from the local Scryfall bulk
// data: Scryfall's usd / usd_foil / usd_etched values are TCGPlayer market prices,
// refreshed daily.

const SEARCH_BASE = "https://www.tcgplayer.com/search/magic/product?productLineName=magic&q=";

export function tcgPlayerSearchUrl(name) {
  return `${SEARCH_BASE}${encodeURIComponent(name)}`;
}

// Scryfall's purchase link is a partner redirect; the product page is in its `u` param.
export function tcgPlayerProductUrl(purchaseUri) {
  if (!purchaseUri) return null;
  try {
    const url = new URL(purchaseUri);
    const target = url.searchParams.get("u");
    if (target) return new URL(target).hostname.endsWith("tcgplayer.com") ? target : null;
    return url.hostname.endsWith("tcgplayer.com") ? purchaseUri : null;
  } catch {
    return null;
  }
}

const FINISH_FIELDS = {
  nonfoil: ["usd"],
  foil: ["usd_foil", "usd_etched"],
};

function cheapestPrint(prints, finishes) {
  let best = null;
  for (const print of prints) {
    for (const field of finishes) {
      const price = parseFloat(print?.prices?.[field]);
      if (!Number.isFinite(price) || price <= 0) continue;
      if (!best || price < best.price) best = { print, price, field };
    }
  }
  return best;
}

/**
 * The lowest TCGPlayer market price for a card across all its printings.
 * Falls back to the other finish when the wanted one has no price (foil-only cards).
 */
export async function getTcgPlayerPrice(name, { isFoil = false } = {}) {
  const cleanName = String(name || "").trim();
  if (!cleanName) return null;

  const empty = { name: cleanName, price: null, url: tcgPlayerSearchUrl(cleanName) };
  const card = await getLocalCardByName(cleanName);
  // getLocalCardByName falls back to fuzzy matching; never price a different card.
  if (!card || cardKey(card.name || "") !== cardKey(cleanName)) return empty;

  const prints = card.prints?.length ? card.prints : [card];
  const wanted = isFoil ? FINISH_FIELDS.foil : FINISH_FIELDS.nonfoil;
  const other = isFoil ? FINISH_FIELDS.nonfoil : FINISH_FIELDS.foil;
  const best = cheapestPrint(prints, wanted) || cheapestPrint(prints, other);
  if (!best) return { ...empty, name: card.name };

  const { print, price, field } = best;
  return {
    name: card.name,
    price,
    finish: field === "usd" ? "nonfoil" : field === "usd_etched" ? "etched" : "foil",
    set: print.set || null,
    set_name: print.set_name || null,
    collector_number: print.collector_number || null,
    url: tcgPlayerProductUrl(print.purchase_uris?.tcgplayer) || tcgPlayerSearchUrl(card.name),
  };
}

/**
 * Prices a list of { name, isFoil } items (or plain names).
 * Returns { [requestedName]: result }; foil requests are keyed "<name>|foil".
 */
export async function batchTcgPlayerPrices(items = []) {
  const results = {};
  for (const item of items) {
    const name = typeof item === "string" ? item : item?.name || item?.card_name || "";
    const isFoil = typeof item === "object" && Boolean(item?.isFoil || item?.is_foil);
    if (!name.trim()) continue;
    const key = isFoil ? `${name}|foil` : name;
    if (key in results) continue;
    results[key] = await getTcgPlayerPrice(name, { isFoil });
  }
  return results;
}
