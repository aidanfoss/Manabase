import { db } from "../db/connection.js";

/**
 * Update one list row. If the new printing is already on the list as another row,
 * the two are combined, because a list holds each printing only once.
 * @param {object} existing The current user_cards row
 * @param {object} changes Columns to change
 * @returns {object} The row that holds the cards afterwards
 */
export async function updateListCard(existing, changes) {
  return db.transaction(async (trx) => {
    const next = { ...existing, ...changes };
    const twin = await trx("user_cards")
      .where({
        user_id: next.user_id,
        card_name: next.card_name,
        list_type: next.list_type,
        set_code: next.set_code,
        is_foil: !!next.is_foil,
        card_condition: next.card_condition,
        card_language: next.card_language,
        is_proxy: !!next.is_proxy
      })
      .whereNot({ id: existing.id })
      .first();

    const patch = { ...changes, updated_at: trx.fn.now() };
    if (twin) {
      await trx("user_cards").where({ id: twin.id }).delete();
      patch.quantity = next.quantity + twin.quantity;
      patch.sync_printing = existing.sync_printing || twin.sync_printing;
    }
    const [updated] = await trx("user_cards").where({ id: existing.id }).update(patch).returning("*");
    return updated;
  });
}
