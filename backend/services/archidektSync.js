import axios from "axios";
import { db } from "../db/connection.js";
import { getActiveCardNames, getTagMappings, isKeptOffList, listForDestination } from "./deckBoards.js";

/**
 * Check if a category name represents a sideboard.
 * @param {string} categoryName The category name
 */
export function isSideboardCategory(categoryName) {
  if (!categoryName || typeof categoryName !== "string") return false;
  return categoryName.trim().toLowerCase() === "sideboard";
}

/**
 * Check if a category name represents a maybeboard, cut cards, or considering board.
 * @param {string} categoryName The category name
 * @param {Set|Array} customExcludedCategoryNames Optional set of category names explicitly marked includedInDeck: false by Archidekt (excluding sideboard)
 */
export function isMaybeboardCategory(categoryName, customExcludedCategoryNames = null) {
  if (!categoryName || typeof categoryName !== "string") return false;
  const lower = categoryName.trim().toLowerCase();
  if (lower === "sideboard") return false;

  if (customExcludedCategoryNames) {
    if (customExcludedCategoryNames instanceof Set && customExcludedCategoryNames.has(lower)) {
      return true;
    }
    if (Array.isArray(customExcludedCategoryNames) && customExcludedCategoryNames.some(c => String(c).toLowerCase() === lower)) {
      return true;
    }
  }

  return (
    lower === "maybeboard" ||
    lower === "considering" ||
    lower === "cut cards" ||
    lower === "cut" ||
    lower === "cuts" ||
    lower.startsWith("cut ") ||
    lower.endsWith(" cut") ||
    lower.includes("cut cards") ||
    lower.includes("cuts")
  );
}

/**
 * Check if a category name represents a cut, sideboard, or otherwise excluded board.
 * Kept for backwards compatibility.
 * @param {string} categoryName The category name
 * @param {Set|Array} excludedCategoryNames Optional set of category names explicitly marked includedInDeck: false by Archidekt
 */
export function isCutOrExcludedCategory(categoryName, excludedCategoryNames = null) {
  return isSideboardCategory(categoryName) || isMaybeboardCategory(categoryName, excludedCategoryNames);
}

/**
 * Check if a card item belongs to the sideboard.
 * @param {object} item The card item from Archidekt deck.cards
 */
export function isCardInSideboard(item) {
  if (!item) return false;
  const categories = Array.isArray(item.categories)
    ? item.categories.map(c => typeof c === 'string' ? c : c?.name).filter(Boolean)
    : [];
  for (const cat of categories) {
    if (isSideboardCategory(cat)) return true;
  }
  const labelName = (item.label || "").split(',')[0].trim();
  if (labelName && isSideboardCategory(labelName)) return true;
  return false;
}

/**
 * Check if a card item belongs to a maybeboard, cut cards, or considering board.
 * @param {object} item The card item from Archidekt deck.cards
 * @param {Set|Array} customExcludedCategoryNames Optional set of category names marked includedInDeck: false (excluding sideboard)
 */
export function isCardInMaybeboard(item, customExcludedCategoryNames = null) {
  if (!item) return false;
  const categories = Array.isArray(item.categories)
    ? item.categories.map(c => typeof c === 'string' ? c : c?.name).filter(Boolean)
    : [];
  for (const cat of categories) {
    if (isMaybeboardCategory(cat, customExcludedCategoryNames)) return true;
  }
  const labelName = (item.label || "").split(',')[0].trim();
  if (labelName && isMaybeboardCategory(labelName, customExcludedCategoryNames)) return true;
  return false;
}

/**
 * Check if a card item from an Archidekt deck is cut or belongs to an excluded category.
 * Kept for backwards compatibility.
 * @param {object} item The card item from Archidekt deck.cards
 * @param {Set|Array} excludedCategoryNames Optional set of category names marked includedInDeck: false
 */
export function isCardCutOrExcluded(item, excludedCategoryNames = null) {
  return isCardInSideboard(item) || isCardInMaybeboard(item, excludedCategoryNames);
}

/**
 * Names of categories Archidekt marks as not part of the deck, apart from the sideboard.
 * @param {object} deck Raw Archidekt deck
 */
function getMaybeboardCategoryNames(deck) {
  const names = new Set();
  for (const cat of Array.isArray(deck.categories) ? deck.categories : []) {
    if (cat?.name && cat.includedInDeck === false && cat.name.toLowerCase() !== "sideboard") {
      names.add(cat.name.toLowerCase());
    }
  }
  return names;
}

/** Name of the first card filed under a commander category, or null. */
export function getArchidektCommander(deck) {
  const item = (Array.isArray(deck.cards) ? deck.cards : []).find(({ card, categories }) =>
    card?.oracleCard && Array.isArray(categories) && categories.some(cat => {
      const lower = (typeof cat === "string" ? cat : cat?.name || "").toLowerCase();
      return lower.includes("commander") || lower.includes("general");
    })
  );
  return item ? item.card.oracleCard.name : null;
}

/** Which list a card's tag sends it to, or null when it is ignored. */
function getArchidektList(item, tagMappings) {
  // Corner color tag name (item.label e.g. "Have,#37d67a", "Proxied,#00ffb8", ",#656565")
  const labelName = (item.label || "").split(",")[0].trim() || "Default color tag";
  if (tagMappings[labelName]) return listForDestination(tagMappings[labelName]);

  // Fallback for legacy setups where categories were mapped
  const categories = Array.isArray(item.categories)
    ? item.categories.map(c => typeof c === "string" ? c : c?.name).filter(Boolean)
    : [];
  const mapped = categories.find(cat => tagMappings[cat]);
  return mapped ? listForDestination(tagMappings[mapped]) : null;
}

/**
 * Split an Archidekt deck into main, sideboard and maybeboard.
 * @param {object} deck Raw Archidekt deck
 * @param {object} tagMappings The user's tag mappings, used to record where each card's tag points
 * @returns {{ main: object[], sideboard: object[], maybeboard: object[] }}
 */
export function getArchidektBoards(deck, tagMappings = {}) {
  const maybeboardNames = getMaybeboardCategoryNames(deck);
  const boards = { main: [], sideboard: [], maybeboard: [] };
  for (const item of Array.isArray(deck.cards) ? deck.cards : []) {
    if (!item.card?.oracleCard) continue;
    let board = "main";
    if (isCardInSideboard(item)) board = "sideboard";
    else if (isCardInMaybeboard(item, maybeboardNames)) board = "maybeboard";
    boards[board].push({
      name: item.card.oracleCard.name,
      quantity: item.quantity || 1,
      list: getArchidektList(item, tagMappings),
      set: item.card.edition?.editioncode?.toUpperCase() || "",
      foil: item.modifier === "Foil"
    });
  }
  return boards;
}

/**
 * Perform a differential sync of an Archidekt deck.
 * @param {string} deckId The Archidekt Deck ID
 * @param {string} userId The owner's user ID
 * @param {object} customMappings Optional override for mappings (default uses owner's saved config)
 * @param {object} options Optional sync options (e.g. excludeSideAndMaybeboards)
 * @returns {object} { stats: { added, removed, ignored } }
 */
export async function syncDeckInternal(deckId, userId, customMappings = null, options = {}) {
  // 1. Get user config
  const user = await db("users").where({ id: userId }).first();
  if (!user) throw new Error("User not found");

  const tagMappings = customMappings || getTagMappings(user, "archidekt");

  // Determine exclude_sideboard and exclude_maybeboard preferences
  const existingDeckRow = await db("user_archidekt_decks")
    .where({ user_id: userId, deck_id: String(deckId) })
    .first();

  let excludeSideboard = true;
  if (options && options.excludeSideboard !== undefined) {
    excludeSideboard = !!options.excludeSideboard;
  } else if (options && options.exclude_sideboard !== undefined) {
    excludeSideboard = !!options.exclude_sideboard;
  } else if (options && options.excludeSideAndMaybeboards !== undefined) {
    excludeSideboard = !!options.excludeSideAndMaybeboards;
  } else if (options && options.exclude_side_and_maybeboards !== undefined) {
    excludeSideboard = !!options.exclude_side_and_maybeboards;
  } else if (existingDeckRow && existingDeckRow.exclude_sideboard !== null && existingDeckRow.exclude_sideboard !== undefined) {
    excludeSideboard = !!existingDeckRow.exclude_sideboard;
  } else if (existingDeckRow && existingDeckRow.exclude_side_and_maybeboards !== null && existingDeckRow.exclude_side_and_maybeboards !== undefined) {
    excludeSideboard = !!existingDeckRow.exclude_side_and_maybeboards;
  }

  let excludeMaybeboard = true;
  if (options && options.excludeMaybeboard !== undefined) {
    excludeMaybeboard = !!options.excludeMaybeboard;
  } else if (options && options.exclude_maybeboard !== undefined) {
    excludeMaybeboard = !!options.exclude_maybeboard;
  } else if (options && options.excludeSideAndMaybeboards !== undefined) {
    excludeMaybeboard = !!options.excludeSideAndMaybeboards;
  } else if (options && options.exclude_side_and_maybeboards !== undefined) {
    excludeMaybeboard = !!options.exclude_side_and_maybeboards;
  } else if (existingDeckRow && existingDeckRow.exclude_maybeboard !== null && existingDeckRow.exclude_maybeboard !== undefined) {
    excludeMaybeboard = !!existingDeckRow.exclude_maybeboard;
  } else if (existingDeckRow && existingDeckRow.exclude_side_and_maybeboards !== null && existingDeckRow.exclude_side_and_maybeboards !== undefined) {
    excludeMaybeboard = !!existingDeckRow.exclude_side_and_maybeboards;
  }

  const excludeSideAndMaybeboards = excludeSideboard && excludeMaybeboard;

  // 2. Fetch deck from Archidekt
  const response = await axios.get(`https://archidekt.com/api/decks/${deckId}/`);
  const deck = response.data;

  const boards = getArchidektBoards(deck, tagMappings);
  const exclusions = { sideboard: excludeSideboard, maybeboard: excludeMaybeboard };

  // `excluded` counts cards whose tag asked for a list but whose board is left out
  let syncStats = { added: 0, removed: 0, ignored: 0, excluded: 0 };

  // 3. Process cards
  await db.transaction(async (trx) => {
    // Step A: Calculate the New State (what cards the deck currently provides based on mappings)
    const newState = {}; // Map of "cardName|listType|setCode|isFoil" -> quantity

    for (const [board, cards] of Object.entries(boards)) {
      for (const { name, quantity, list, set, foil } of cards) {
        if (!list) {
          syncStats.ignored += quantity;
          continue;
        }
        if (isKeptOffList(board, list, exclusions)) {
          syncStats.excluded += quantity;
          continue;
        }
        const key = `${name}|${list}|${set}|${foil}`;
        newState[key] = (newState[key] || 0) + quantity;
      }
    }

    // Step B: Fetch the Previous State
    const oldStateRows = await trx("user_archidekt_deck_items")
      .where({ user_id: userId, deck_id: String(deckId) });
    const oldState = {};
    for (const row of oldStateRows) {
      const key = `${row.card_name}|${row.list_type}|${row.set_code}|${row.is_foil ? "true" : "false"}`;
      oldState[key] = row.quantity;
    }

    // Step C: Calculate Deltas
    const deltas = {}; 
    for (const key of Object.keys(oldState)) {
      const oldQ = oldState[key];
      const newQ = newState[key] || 0;
      if (newQ !== oldQ) {
        deltas[key] = newQ - oldQ;
      }
    }
    for (const key of Object.keys(newState)) {
      if (!oldState[key]) {
        deltas[key] = newState[key];
      }
    }

    // Step D: Apply Deltas to user_cards
    for (const [key, diffQty] of Object.entries(deltas)) {
      if (diffQty === 0) continue;
      
      const [cardName, listType, setCode, isFoilStr] = key.split("|");
      const isFoil = isFoilStr === "true";
      
      if (diffQty > 0) syncStats.added += diffQty;
      else syncStats.removed += Math.abs(diffQty);

      const existing = await trx("user_cards")
        .where({
          user_id: userId,
          card_name: cardName,
          list_type: listType,
          set_code: setCode,
          is_foil: isFoil,
          card_condition: "NM",
          card_language: "EN"
        })
        .first();

      if (existing) {
        const newTotal = existing.quantity + diffQty;
        if (newTotal <= 0) {
          await trx("user_cards").where({ id: existing.id }).delete();
        } else {
          await trx("user_cards").where({ id: existing.id }).update({ quantity: newTotal, updated_at: trx.fn.now() });
        }
      } else if (diffQty > 0) {
        await trx("user_cards").insert({
          user_id: userId,
          card_name: cardName,
          list_type: listType,
          quantity: diffQty,
          set_code: setCode,
          is_foil: isFoil,
          card_condition: "NM",
          card_language: "EN"
        });
      }
    }

    // Step E: Save New State to user_archidekt_deck_items
    await trx("user_archidekt_deck_items").where({ user_id: userId, deck_id: String(deckId) }).delete();
    
    const newRowsToInsert = [];
    for (const [key, qty] of Object.entries(newState)) {
      if (qty <= 0) continue;
      const [cardName, listType, setCode, isFoilStr] = key.split("|");
      newRowsToInsert.push({
        user_id: userId,
        deck_id: String(deckId),
        card_name: cardName,
        list_type: listType,
        quantity: qty,
        set_code: setCode,
        is_foil: isFoilStr === "true"
      });
    }
    
    if (newRowsToInsert.length > 0) {
      const chunkSize = 50;
      for (let i = 0; i < newRowsToInsert.length; i += chunkSize) {
        await trx("user_archidekt_deck_items").insert(newRowsToInsert.slice(i, i + chunkSize));
      }
    }
  });

  const commanderName = getArchidektCommander(deck);
  const allCardNames = getActiveCardNames(boards, exclusions);

  // Save the deck to user_archidekt_decks (insert/merge just in case it doesn't exist)
  // Always restore status to "active" on successful resync (in case it was disabled after a proxy list clear)
  const deckName = deck.name || `Deck ${deckId}`;
  await db("user_archidekt_decks")
    .insert({
      user_id: userId,
      deck_id: String(deckId),
      deck_name: deckName,
      commander: commanderName,
      cards: JSON.stringify(allCardNames),
      boards: JSON.stringify(boards),
      status: "active",
      exclude_sideboard: excludeSideboard,
      exclude_maybeboard: excludeMaybeboard,
      exclude_side_and_maybeboards: excludeSideAndMaybeboards,
      updated_at: db.fn.now()
    })
    .onConflict(["user_id", "deck_id"])
    .merge({
      deck_name: deckName,
      commander: commanderName,
      cards: JSON.stringify(allCardNames),
      boards: JSON.stringify(boards),
      status: "active",
      exclude_sideboard: excludeSideboard,
      exclude_maybeboard: excludeMaybeboard,
      exclude_side_and_maybeboards: excludeSideAndMaybeboards,
      updated_at: db.fn.now()
    });

  return { stats: syncStats, deckName };
}

/**
 * Disable all of a user's synced decks and remove the cards they contributed to user_cards.
 * This is called when a user clears their proxy list so deck-imported cards are removed
 * until the user resyncs.
 * @param {string} userId The user's ID
 */
export async function disableUserDecksAndClearItems(userId) {
  await db.transaction(async (trx) => {
    // 1. Fetch all deck item rows for this user (these represent what was imported)
    const deckItems = await trx("user_archidekt_deck_items")
      .where({ user_id: userId });

    // 2. For each deck item, reduce the quantity in user_cards accordingly
    for (const item of deckItems) {
      const [cardName, listType, setCode, isFoilStr] = [
        item.card_name,
        item.list_type,
        item.set_code,
        item.is_foil
      ];
      const isFoil = isFoilStr === true || isFoilStr === 1;

      const existing = await trx("user_cards")
        .where({
          user_id: userId,
          card_name: cardName,
          list_type: listType,
          set_code: setCode,
          is_foil: isFoil,
          card_condition: "NM",
          card_language: "EN"
        })
        .first();

      if (existing) {
        const newTotal = existing.quantity - item.quantity;
        if (newTotal <= 0) {
          await trx("user_cards").where({ id: existing.id }).delete();
        } else {
          await trx("user_cards")
            .where({ id: existing.id })
            .update({ quantity: newTotal, updated_at: trx.fn.now() });
        }
      }
    }

    // 3. Clear deck item tracking rows (so next resync treats it as a fresh import)
    await trx("user_archidekt_deck_items")
      .where({ user_id: userId })
      .delete();

    // 4. Mark all user decks as disabled
    await trx("user_archidekt_decks")
      .where({ user_id: userId })
      .update({ status: "disabled", updated_at: trx.fn.now() });
  });
}
