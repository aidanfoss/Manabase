// frontend/src/api/client.js
const BASE = "/api";

const batchCache = {};
const inflightBatch = {};

const toQueryString = (params = {}) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (Array.isArray(val)) {
      val.filter(Boolean).forEach((v) => q.append(key, v));
    } else if (val !== undefined && val !== null && val !== "") {
      q.append(key, val);
    }
  });
  return q.toString();
};

export const api = {
  // ---------------------------------------
  // Generic JSON fetcher
  // ---------------------------------------
  async json(path, options = {}) {
    const url = `${BASE}${path}`;
    const token = localStorage.getItem("token");

    const method = options.method || "GET";
    const headers = {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(options.headers || {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    const response = await fetch(url, {
      method,
      headers,
      body: options.body,
    });

    const text = await response.text();
    let data = {};
    try {
      data = text ? JSON.parse(text.replace(/^\uFEFF/, "")) : {};
    } catch {
      data = {};
    }

    if (!response.ok) {
      const errMsg = data?.error || data?.message || `HTTP ${response.status}`;
      console.error(`[API Error] ${method} ${url} status: ${response.status}`, errMsg);
      throw new Error(errMsg);
    }

    const contentType = response.headers.get("content-type");
    if (contentType && !contentType.includes("application/json")) {
      console.warn(`[API Response] ${method} ${url} returned non-JSON content.`);
      throw new Error("Received non-JSON response from server");
    }

    return data;
  },

  // ---------------------------------------
  // Generic POST
  // ---------------------------------------
  async post(path, body, headers = {}) {
    return api.json(path, {
      method: "POST",
      body: JSON.stringify(body),
      headers,
    });
  },

  // ---------------------------------------
  // === App data endpoints ===
  // ---------------------------------------
  getMetas: () => api.json("/packages"), // for backwards safety
  getPackages: () => api.json("/packages"),
  getLandcycles: () => api.json("/landcycles"),
  // Presets
  getPresets: (colors) => {
    const qs = toQueryString({ colors: colors?.length ? colors : ["colorless"] });
    return api.json(`/presets?${qs}`);
  },
  applyPreset: (presetId) => api.json(`/presets/${presetId}/apply`, { method: "POST" }),
  getLandcyclePresets: (packages, landcycles, colors) => {
    const qs = toQueryString({ packages, landcycles, colors });
    return api.json(`/presets?${qs}`);
  },
  getPreset: (id) => api.json(`/presets/${id}`),
  savePreset: (presetData) => api.post("/presets", presetData),
  updatePreset: (id, presetData) => api.json(`/presets/${id}`, {
    method: "PUT",
    body: JSON.stringify(presetData),
  }),
  deletePreset: (presetId) => api.json(`/presets/${presetId}`, { method: "DELETE" }),

  getCards: ({ packages = [], landcycles = [], colors = [] }) => {
    const qs = toQueryString({ packages, landcycles, colors });
    return api.json(`/cards?${qs}`);
  },

  // ---------------------------------------
  // === Auth ===
  // ---------------------------------------
  login: (credentials) => api.post("/auth/login", credentials),
  register: (credentials) => api.post("/auth/register", credentials),
  getAuthProviders: () => api.json("/auth/providers"),
  loginWithGoogle: (payload = {}) => api.post("/auth/google", payload),
  loginWithDiscord: (payload = {}) => api.post("/auth/discord", payload),

  // ---------------------------------------
  // === Packages ===
  // ---------------------------------------
  savePackage: (data) => {
    if (data.id) {
      // Update existing
      return api.json(`/packages/${data.id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      });
    } else {
      // Create new
      return api.post("/packages", data);
    }
  },
  deletePackage: (id) =>
    api.json(`/packages/${id}`, {
      method: "DELETE",
    }),
  importFromMoxfield: (url) =>
    api.post("/packages/import/moxfield", { url }),

  // ---------------------------------------
  // === Scryfall Proxy ===
  // (calls your backend route, not Scryfall directly)
  // ---------------------------------------
  getCardSearch: (query) => api.json(`/scryfall?q=${encodeURIComponent(query)}`),
  getCardDetails: (name) => api.json(`/scryfall/card?name=${encodeURIComponent(name)}`),
  getCardDetailsBatch: async (names) => {
    const missingNames = names.filter((n) => !batchCache[n]);
    const namesToFetch = missingNames.filter((n) => !inflightBatch[n]);

    if (namesToFetch.length > 0) {
      const fetchPromise = api.post(`/scryfall/batch`, { names: namesToFetch }).then((res) => {
        Object.keys(res).forEach((k) => {
          batchCache[k] = res[k];
        });
        return res;
      }).finally(() => {
        namesToFetch.forEach((n) => {
          delete inflightBatch[n];
        });
      });

      namesToFetch.forEach((n) => {
        inflightBatch[n] = fetchPromise;
      });
    }

    const promises = missingNames.map((n) => inflightBatch[n]).filter(Boolean);
    if (promises.length > 0) {
      await Promise.all(promises);
    }

    const result = {};
    names.forEach((n) => {
      if (batchCache[n]) result[n] = batchCache[n];
    });
    return result;
  },

  // ---------------------------------------
  // === Playgroup Trading ===
  // ---------------------------------------
  getTradeUsers: () => api.json("/trade/users"),
  getTradeMatches: () => api.json("/trade/matches"),
  getTradePartnerInventory: (userId) => api.json(`/trade/inventory/${userId}`),
  executeTrade: (partnerId, offer, demand) => api.post("/trade/propose", { partnerId, offer, demand }),
  getActiveTrades: () => api.json("/trade/active"),
  tradeAction: (tradeId, action, offer = null, demand = null) => api.post(`/trade/${tradeId}/action`, { action, offer, demand }),
  removeTradeItemFromLists: (tradeId, itemId) => api.post(`/trade/${tradeId}/items/${itemId}/remove-from-lists`, {}),
  getTradeHistory: () => api.json("/trade/history"),
  getTradeLedger: () => api.json("/trade/ledger"),
  logIou: (payload) => api.post("/trade/ious", payload),
  iouAction: (iouId, action) => api.post(`/trade/ious/${iouId}/action`, { action }),

  // ---------------------------------------
  // === Deck Viewer ===
  // ---------------------------------------
  getDecks: () => api.json("/decks"),
  getDeck: (deckId) => api.json(`/decks/${encodeURIComponent(deckId)}`),
  getCardOrigins: () => api.json("/lists/origins"),
  addToProxyList: (names) =>
    api.json("/lists/bulk", {
      method: "POST",
      body: JSON.stringify({ list_kind: "proxy_wishlist", cards: names.map((card_name) => ({ card_name, quantity: 1 })) }),
    }),

  // ---------------------------------------
  // === Archidekt Sync ===
  // ---------------------------------------
  updateArchidektConfig: (config) => api.json("/archidekt/config", { method: "PUT", body: JSON.stringify(config) }),
  getArchidektDeckInfo: (deckId) => api.json(`/archidekt/deck/${deckId}`),
  syncArchidektDeck: (deckId, mappings, options = {}) => api.json(`/archidekt/sync/${deckId}`, { method: "POST", body: JSON.stringify({ mappings, ...options }) }),
  getSavedArchidektDecks: () => api.json("/archidekt/decks"),
  updateArchidektDeckOptions: (deckId, options) => api.json(`/archidekt/decks/${deckId}`, { method: "PUT", body: JSON.stringify(options) }),
  refreshArchidektLists: () => api.json("/archidekt/refresh-lists", { method: "POST", body: JSON.stringify({}) }),

  // ---------------------------------------
  // === Moxfield Sync ===
  // ---------------------------------------
  updateMoxfieldConfig: (config) => api.json("/moxfield/config", { method: "PUT", body: JSON.stringify(config) }),
  getMoxfieldDeckInfo: (deckId) => api.json(`/moxfield/deck/${encodeURIComponent(deckId)}`),
  syncMoxfieldDeck: (deckId, mappings, options = {}) => api.json(`/moxfield/sync/${encodeURIComponent(deckId)}`, { method: "POST", body: JSON.stringify({ mappings, ...options }) }),
  getSavedMoxfieldDecks: () => api.json("/moxfield/decks"),
  updateMoxfieldDeckOptions: (deckId, options) => api.json(`/moxfield/decks/${encodeURIComponent(deckId)}`, { method: "PUT", body: JSON.stringify(options) }),
  refreshMoxfieldLists: () => api.json("/moxfield/refresh-lists", { method: "POST", body: JSON.stringify({}) }),

  // ---------------------------------------
  // === Friends & Social ===
  // ---------------------------------------
  getFriends: () => api.json("/friends"),
  getProxyAccess: (search = "") => api.json(`/admin/proxy-access?q=${encodeURIComponent(search)}`),
  setProxyAccess: (ownerId, viewerId, forced) =>
    api.json("/admin/proxy-access", { method: "PUT", body: JSON.stringify({ owner_id: ownerId, viewer_id: viewerId, forced }) }),
  getFriendRequests: () => api.json("/friends/requests"),
  sendFriendRequest: (target) => api.post("/friends/request", { target }),
  getFriendCode: () => api.json("/friends/code"),
  acceptFriendRequest: (requestId) => api.post(`/friends/requests/${requestId}/accept`, {}),
  declineFriendRequest: (requestId) => api.post(`/friends/requests/${requestId}/decline`, {}),
  cancelFriendRequest: (requestId) => api.json(`/friends/requests/${requestId}`, { method: "DELETE" }),
  removeFriend: (friendId) => api.json(`/friends/${friendId}`, { method: "DELETE" }),
  updateFriendSettings: (friendId, settings) => api.json(`/friends/${friendId}/settings`, { method: "PUT", body: JSON.stringify(settings) }),
  searchUsers: (query) => api.json(`/friends/search?q=${encodeURIComponent(query)}`),
  getFriendsWithCardInDecks: (name) => api.json(`/friends/card-decks?name=${encodeURIComponent(name)}`),

  // ---------------------------------------
  // === Blocking ===
  // ---------------------------------------
  getBlockedUsers: () => api.json("/blocks"),
  blockUser: (userId) => api.post(`/blocks/${userId}`, {}),
  unblockUser: (userId) => api.json(`/blocks/${userId}`, { method: "DELETE" }),

  // ---------------------------------------
  // === Direct Messages ===
  // ---------------------------------------
  getUnreadMessagesCount: () => api.json("/messages/unread-count"),
  getConversations: () => api.json("/messages/conversations"),
  getMessages: (friendId, limit = 50, before = null) => {
    const params = new URLSearchParams({ limit });
    if (before) params.append("before", before);
    return api.json(`/messages/${friendId}?${params.toString()}`);
  },
  sendMessage: (friendId, content) => api.post(`/messages/${friendId}`, { content }),
  markMessagesRead: (friendId) => api.post(`/messages/${friendId}/read`, {}),

  // ---------------------------------------
  // === Proxy Orders ===
  // ---------------------------------------
  getFriendsProxyQueue: () => api.json("/proxy-orders/friends-queue"),
  confirmProxyOrder: (payload) => api.post("/proxy-orders/confirm", payload),
  getProxyOrderHistory: () => api.json("/proxy-orders/history"),

  // ---------------------------------------
  // === Marketplace & Retail Pricing ===
  // ---------------------------------------
  searchLotusVault: (name) => api.json(`/pricing/lotusvault/search?name=${encodeURIComponent(name)}`),
  batchLotusVault: (names) => api.post("/pricing/lotusvault/batch", { names }),
  optimizeManaPool: (items, options) => api.post("/pricing/manapool/optimize", { items, options }),
  batchTcgPlayer: (items) => api.post("/pricing/tcgplayer/batch", { items }),
};
