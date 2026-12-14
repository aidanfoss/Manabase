// Shared rules for what a deck's sideboard and maybeboard mean for the user's lists.

export const SIDE_BOARDS = ["sideboard", "maybeboard"];

const LIST_BY_DESTINATION = {
  owned: "owned",
  "Add to Collection (Others can trade for)": "owned",
  wishlist: "wishlist",
  "Add to Wishlist (need proxy OR real)": "wishlist",
  tradelist: "tradelist",
  "Add to Tradelist (need real)": "tradelist",
  // Owned, but in use by this deck: tracked under "In Decks" and never offered for trade
  deck: "deck",
};

/** The list_type a tag mapping points at, or null when the tag is ignored or unmapped. */
export const listForDestination = (destination) => LIST_BY_DESTINATION[destination] || null;

const isOn = (value) => value !== 0 && value !== false;

/** Which boards a saved deck row leaves out. Rows from before the split use the combined column. */
export function getDeckExclusions(deck) {
  const combined = isOn(deck.exclude_side_and_maybeboards);
  return {
    sideboard: deck.exclude_sideboard == null ? combined : isOn(deck.exclude_sideboard),
    maybeboard: deck.exclude_maybeboard == null ? combined : isOn(deck.exclude_maybeboard),
  };
}

/**
 * Whether a tagged card must stay off a list because its board is excluded.
 * Only lists that ask for cards are affected: a card the user owns is owned
 * whichever board it sits on.
 */
export const isKeptOffList = (board, listType, exclusions) =>
  !!exclusions[board] && (listType === "wishlist" || listType === "tradelist");

/** Card names that count as part of the deck, given which boards are excluded. */
export const getActiveCardNames = (boards, exclusions) =>
  ["main", ...SIDE_BOARDS.filter((board) => !exclusions[board])]
    .flatMap((board) => boards[board])
    .map((card) => card.name);

/** Read the tag mappings a user saved for a platform. */
export function getTagMappings(user, source) {
  const saved = source === "moxfield" ? user?.moxfield_tag_mappings : user?.archidekt_tag_mappings;
  if (!saved) return {};
  return (typeof saved === "string" ? JSON.parse(saved) : saved) || {};
}
