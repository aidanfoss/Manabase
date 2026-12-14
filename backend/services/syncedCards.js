// The printing a deck asked for. Saved on the list row as sync_printing, so a row
// can still be found after the user picks another set, finish or condition.
const printingKey = (item) => `${item.set_code || ""}|${item.is_foil ? 1 : 0}`;

/**
 * Add or remove copies that a deck sync put on one of the user's lists.
 * Removing never goes below zero, and deletes the row when nothing is left.
 * @param {object} trx Knex transaction
 * @param {string} userId The list owner
 * @param {{card_name: string, list_type: string, set_code: string, is_foil: boolean}} item What the deck asked for
 * @param {number} diff Copies to add (positive) or remove (negative)
 */
export async function adjustSyncedCard(trx, userId, item, diff) {
  if (diff === 0) return;

  const inList = { user_id: userId, card_name: item.card_name, list_type: item.list_type };
  const printing = {
    set_code: item.set_code || "",
    is_foil: !!item.is_foil,
    card_condition: "NM",
    card_language: "EN"
  };
  const sync_printing = printingKey(item);

  const existing =
    (await trx("user_cards").where({ ...inList, sync_printing }).first()) ||
    (await trx("user_cards").where({ ...inList, ...printing }).first());

  if (!existing) {
    if (diff > 0) await trx("user_cards").insert({ ...inList, ...printing, sync_printing, quantity: diff });
    return;
  }

  const quantity = existing.quantity + diff;
  if (quantity <= 0) {
    await trx("user_cards").where({ id: existing.id }).delete();
  } else {
    await trx("user_cards").where({ id: existing.id }).update({
      quantity,
      sync_printing: existing.sync_printing || sync_printing,
      updated_at: trx.fn.now()
    });
  }
}
