import fetch from "node-fetch";
import { db } from "../db/connection.js";
import { getActiveCardNames, getTagMappings, isKeptOffList, listForDestination } from "./deckBoards.js";

/**
 * Clean up a Moxfield Deck ID or URL to get the pure ID
 */
export function parseMoxfieldDeckId(deckIdOrUrl) {
  if (!deckIdOrUrl) return "";
  let clean = deckIdOrUrl.trim();
  if (clean.includes("moxfield.com/decks/")) {
    const parts = clean.split("moxfield.com/decks/");
    clean = parts[1].split("/")[0].split("?")[0];
  }
  return clean;
}

/**
 * Fetch raw deck data from Moxfield API
 */
export async function fetchMoxfieldDeckRaw(deckIdOrUrl) {
  const deckId = parseMoxfieldDeckId(deckIdOrUrl);
  if (!deckId) throw new Error("Invalid Moxfield Deck ID or URL");

  const response = await fetch(`https://api2.moxfield.com/v2/decks/all/${deckId}`, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      "Accept": "application/json"
    }
  });

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error("Moxfield deck not found");
    }
    throw new Error(`Failed to fetch deck from Moxfield (HTTP ${response.status})`);
  }

  return response.json();
}

/**
 * Check if a Moxfield card item is in the sideboard.
 */
export function isMoxfieldCardInSideboard(item) {
  if (!item) return false;
  const board = (item.boardName || "").toLowerCase();
  return board === "sideboard";
}

/**
 * Check if a Moxfield card item is in the maybeboard, considering, or cut cards.
 */
export function isMoxfieldCardInMaybeboard(item) {
  if (!item) return false;
  const board = (item.boardName || "").toLowerCase();
  if (board === "maybeboard" || board === "considering") return true;
  if (Array.isArray(item.categories) && item.categories.some(cat => {
    const lower = String(cat).toLowerCase();
    return lower.includes("cut") || lower === "maybeboard" || lower === "considering";
  })) {
    return true;
  }
  return false;
}

/**
 * Check if a Moxfield card item is in a cut or excluded board/category.
 * Kept for backwards compatibility.
 */
export function isMoxfieldCardCutOrExcluded(item) {
  return isMoxfieldCardInSideboard(item) || isMoxfieldCardInMaybeboard(item);
}

/**
 * Normalize a raw Moxfield deck into standard structure
 */
export async function fetchMoxfieldDeck(deckIdOrUrl) {
  const deckData = await fetchMoxfieldDeckRaw(deckIdOrUrl);

  const deckId = deckData.publicId || deckData.id || parseMoxfieldDeckId(deckIdOrUrl);
  const deckName = deckData.name || `Moxfield Deck ${deckId}`;

  const boards = ["commanders", "mainboard", "sideboard", "maybeboard", "companions", "attractions", "stickers"];
  const uniqueTags = new Set();
  const normalizedCards = [];
  let commanderName = null;

  for (const boardName of boards) {
    const boardObj = deckData[boardName];
    if (!boardObj || typeof boardObj !== "object") continue;

    for (const item of Object.values(boardObj)) {
      if (!item || !item.card || !item.card.name) continue;

      const cardName = item.card.name;
      const setCode = item.card.set ? item.card.set.toUpperCase() : "";
      const quantity = item.quantity || 1;
      const isFoil = item.isFoil === true || item.finish === "foil" || item.card.foil === true;

      // Extract categories/tags assigned in Moxfield
      const categories = (item.categories && Array.isArray(item.categories) && item.categories.length > 0)
        ? item.categories
        : [boardName.charAt(0).toUpperCase() + boardName.slice(1)];

      categories.forEach(c => uniqueTags.add(c));

      // Record commander if in commanders board or has Commander tag
      if ((boardName === "commanders" || categories.includes("Commander")) && !commanderName) {
        commanderName = cardName;
      }

      normalizedCards.push({
        cardName,
        setCode,
        quantity,
        isFoil,
        categories,
        boardName
      });
    }
  }

  return {
    id: String(deckId),
    name: deckName,
    commander: commanderName,
    cards: normalizedCards,
    uniqueTags: Array.from(uniqueTags).sort()
  };
}

/**
 * Split a normalized Moxfield deck into main, sideboard and maybeboard.
 * @param {object} deck Result of fetchMoxfieldDeck
 * @param {object} tagMappings The user's tag mappings, used to record where each card's tag points
 * @returns {{ main: object[], sideboard: object[], maybeboard: object[] }}
 */
export function getMoxfieldBoards(deck, tagMappings = {}) {
  const boards = { main: [], sideboard: [], maybeboard: [] };
  for (const item of deck.cards) {
    let board = "main";
    if (isMoxfieldCardInSideboard(item)) board = "sideboard";
    else if (isMoxfieldCardInMaybeboard(item)) board = "maybeboard";
    const tag = item.categories.find(cat => tagMappings[cat]);
    boards[board].push({
      name: item.cardName,
      quantity: item.quantity,
      list: tag ? listForDestination(tagMappings[tag]) : null,
      set: item.setCode,
      foil: item.isFoil
    });
  }
  return boards;
}

/**
 * Perform a differential sync of a Moxfield deck.
 * @param {string} deckId The Moxfield Deck ID or URL
 * @param {string} userId The owner's user ID
 * @param {object} customMappings Optional override for mappings (default uses owner's saved config)
 * @param {object} options Optional sync options (e.g. excludeSideAndMaybeboards)
 * @returns {object} { stats: { added, removed, ignored }, deckName }
 */
export async function syncMoxfieldDeckInternal(deckId, userId, customMappings = null, options = {}) {
  const cleanId = parseMoxfieldDeckId(deckId);

  // 1. Get user config
  const user = await db("users").where({ id: userId }).first();
  if (!user) throw new Error("User not found");

  const tagMappings = customMappings || getTagMappings(user, "moxfield");

  // Determine exclude_sideboard and exclude_maybeboard preferences
  const existingDeckRow = await db("user_archidekt_decks")
    .where({ user_id: userId, deck_id: String(cleanId), source: "moxfield" })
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

  // 2. Fetch deck from Moxfield
  const deck = await fetchMoxfieldDeck(cleanId);

  const boards = getMoxfieldBoards(deck, tagMappings);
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
      .where({ user_id: userId, deck_id: String(deck.id), source: "moxfield" });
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
    await trx("user_archidekt_deck_items")
      .where({ user_id: userId, deck_id: String(deck.id), source: "moxfield" })
      .delete();

    const newRowsToInsert = [];
    for (const [key, qty] of Object.entries(newState)) {
      if (qty <= 0) continue;
      const [cardName, listType, setCode, isFoilStr] = key.split("|");
      newRowsToInsert.push({
        user_id: userId,
        deck_id: String(deck.id),
        card_name: cardName,
        list_type: listType,
        quantity: qty,
        set_code: setCode,
        is_foil: isFoilStr === "true",
        source: "moxfield"
      });
    }

    if (newRowsToInsert.length > 0) {
      const chunkSize = 50;
      for (let i = 0; i < newRowsToInsert.length; i += chunkSize) {
        await trx("user_archidekt_deck_items").insert(newRowsToInsert.slice(i, i + chunkSize));
      }
    }
  });

  const allCardNames = getActiveCardNames(boards, exclusions);

  // Save/merge into user_archidekt_decks
  await db("user_archidekt_decks")
    .insert({
      user_id: userId,
      deck_id: String(deck.id),
      deck_name: deck.name,
      commander: deck.commander,
      cards: JSON.stringify(allCardNames),
      boards: JSON.stringify(boards),
      status: "active",
      source: "moxfield",
      exclude_sideboard: excludeSideboard,
      exclude_maybeboard: excludeMaybeboard,
      exclude_side_and_maybeboards: excludeSideAndMaybeboards,
      updated_at: db.fn.now()
    })
    .onConflict(["user_id", "deck_id"])
    .merge({
      deck_name: deck.name,
      commander: deck.commander,
      cards: JSON.stringify(allCardNames),
      boards: JSON.stringify(boards),
      status: "active",
      source: "moxfield",
      exclude_sideboard: excludeSideboard,
      exclude_maybeboard: excludeMaybeboard,
      exclude_side_and_maybeboards: excludeSideAndMaybeboards,
      updated_at: db.fn.now()
    });

  return { stats: syncStats, deckName: deck.name };
}

/**
 * Disable all of a user's synced Moxfield decks and clear items.
 */
export async function disableUserMoxfieldDecksAndClearItems(userId) {
  await db.transaction(async (trx) => {
    const deckItems = await trx("user_archidekt_deck_items")
      .where({ user_id: userId, source: "moxfield" });

    for (const item of deckItems) {
      const isFoil = item.is_foil === true || item.is_foil === 1;
      const existing = await trx("user_cards")
        .where({
          user_id: userId,
          card_name: item.card_name,
          list_type: item.list_type,
          set_code: item.set_code,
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

    await trx("user_archidekt_deck_items")
      .where({ user_id: userId, source: "moxfield" })
      .delete();

    await trx("user_archidekt_decks")
      .where({ user_id: userId, source: "moxfield" })
      .update({ status: "disabled", updated_at: trx.fn.now() });
  });
}
