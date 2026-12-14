/**
 * Limits a query on the friends table to rows where user_id shares their proxy list
 * with friend_id: they allowed it, or an admin forced it on.
 * @param {string} [table] Table name or alias the friends table has in the query
 */
export const sharesProxies = (table = "friends") => (query) =>
  query.where(`${table}.allow_proxy_orders`, true).orWhere(`${table}.proxy_orders_forced`, true);
