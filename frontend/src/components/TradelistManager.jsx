// src/components/TradelistManager.jsx
import React, { useState, useEffect, useMemo, useRef } from "react";
import { MagnifyingGlassIcon, XMarkIcon, HandRaisedIcon, BoltIcon, ArrowUpTrayIcon, InboxIcon, PencilIcon, BriefcaseIcon, StarIcon, GiftIcon, RocketLaunchIcon, CheckCircleIcon, NoSymbolIcon, ChartBarIcon, UserIcon, ChevronDownIcon, TagIcon, ClockIcon, ChatBubbleLeftRightIcon, RectangleStackIcon, ArrowLeftIcon, ArrowsRightLeftIcon, ChevronUpIcon, ExclamationTriangleIcon, MinusCircleIcon } from "@heroicons/react/24/solid";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useChat } from "../context/ChatContext";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { useCardOrigins } from "../hooks/useCardOrigins";
import NeedReasons from "./trade/NeedReasons";
import IouActions from "./chat/IouActions";
import { formatIouAmount } from "../utils/iou";
import { api } from "../api/client";
import Avatar from "./Avatar";
import "../styles/doppelgang.css";
import "../styles/tradelist.css";

// Proxies can sit on the proxy list or be flagged inside the owned collection.
const isProxyCard = (card) => Boolean(card?.is_proxy) || card?.list_type === "proxy";
const edgeClass = (card) => (isProxyCard(card) ? "edge-copy" : "");
const ProxyLabel = ({ card }) => (isProxyCard(card) ? <span className="trade-proxy-label">Proxy</span> : null);

export default function TradelistManager() {
  const { openChatWithFriend } = useChat();
  const { showToast } = useToast();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("trading"); // "trading", "active" or "history"
  
  // State for Manage My Tradelist
  const [tradelist, setTradelist] = useState([]);
  const [myOwnedCollection, setMyOwnedCollection] = useState([]);
  const [proxyCollection, setProxyCollection] = useState([]);
  const [loadingMyTrade, setLoadingMyTrade] = useState(false);

  // State for Playgroup Trading
  const [partners, setPartners] = useState([]);
  const [activePartner, setActivePartner] = useState(null); // Selected user object
  const [wishlistMatches, setWishlistMatches] = useState([]);
  const [loadingMatches, setLoadingMatches] = useState(false);

  // Active Trade States
  const [partnerInventory, setPartnerInventory] = useState([]); // Partner's cards (tradelist & wishlist)
  const [myWishlist, setMyWishlist] = useState([]); // Current user's wishlist
  const [offer, setOffer] = useState([]); // Cards current user is giving
  const [demand, setDemand] = useState([]); // Cards current user is getting
  const [filterPartnerWishlist, setFilterPartnerWishlist] = useState(true);
  const [filterMyWishlist, setFilterMyWishlist] = useState(true);
  const [inventorySearch, setInventorySearch] = useState("");
  const [loadingPartner, setLoadingPartner] = useState(false);
  const [executingTrade, setExecutingTrade] = useState(false);
  const [tradeMessage, setTradeMessage] = useState("");

  // Card Metadata / Artwork Cache
  const [printsCache, setPrintsCache] = useState({});
  const [inspectedCard, setInspectedCard] = useState(null); // Active card details in sidebar inspector
  // Why I want each card (which decks ask for it, whether it replaces a proxy). Reloads with my lists.
  const myWantLists = useMemo(() => [tradelist, myWishlist], [tradelist, myWishlist]);
  const cardOrigins = useCardOrigins(myWantLists);
  const [activeInventoryTab, setActiveInventoryTab] = useState("mine_owned"); // "partner_owned", "partner_proxy", "mine_owned", "mine_proxy"

  // State for Trade History & Ledger
  const [ledgerData, setLedgerData] = useState([]);
  const [tradeHistory, setTradeHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyPartnerFilter, setHistoryPartnerFilter] = useState("all");
  const [historyStatusFilter, setHistoryStatusFilter] = useState("all");
  const [expandedTradeId, setExpandedTradeId] = useState(null);

  // Active Trades Hub State
  const [activeTrades, setActiveTrades] = useState([]);
  const [loadingActiveTrades, setLoadingActiveTrades] = useState(false);
  const [activeTradeFilter, setActiveTradeFilter] = useState("all");
  const [counterTrade, setCounterTrade] = useState(null);
  const [counterOffer, setCounterOffer] = useState([]);
  const [counterDemand, setCounterDemand] = useState([]);

  const loadActiveTrades = async () => {
    setLoadingActiveTrades(true);
    try {
      const res = await api.getActiveTrades();
      setActiveTrades(res || []);
    } catch (e) {
      console.error("Failed to load active trades:", e);
    } finally {
      setLoadingActiveTrades(false);
    }
  };

  const handleTradeAction = async (tradeId, action, counterOff = null, counterDem = null) => {
    if (action === "counter") {
      setTradeMessage("Querying Scryfall API for live card prices...");
      setExecutingTrade(true);
    }
    try {
      const res = await api.tradeAction(tradeId, action, counterOff, counterDem);
      if (res && res.error) {
        alert(`Error: ${res.error}`);
        return;
      }
      setCounterTrade(null);
      loadActiveTrades();
      loadMatches();
      loadHistoryAndLedger();
    } catch (e) {
      console.error("Failed to execute trade action:", e);
      alert("Failed to update trade.");
    } finally {
      if (action === "counter") {
        setExecutingTrade(false);
      }
    }
  };

  // On an accepted trade: remove a card I'm giving from my collection, or a card I'm receiving from my wishlist.
  const [removingTradeItemId, setRemovingTradeItemId] = useState(null);
  const [pendingRemoval, setPendingRemoval] = useState(null); // { trade, item, isGiving } awaiting confirmation
  const keepCardBtnRef = useRef(null);

  useEffect(() => {
    if (!pendingRemoval) return;
    keepCardBtnRef.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") setPendingRemoval(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingRemoval]);

  const handleConfirmRemoval = async () => {
    if (!pendingRemoval) return;
    const { trade, item, isGiving } = pendingRemoval;
    await handleRemoveTradeItemFromLists(trade.id, item, isGiving);
    setPendingRemoval(null);
  };

  const handleRemoveTradeItemFromLists = async (tradeId, item, isGiving) => {
    setRemovingTradeItemId(item.id);
    try {
      await api.removeTradeItemFromLists(tradeId, item.id);
      const flag = isGiving ? "giver_removed" : "receiver_removed";
      const markRemoved = (list) => list.map(i => i.id === item.id ? { ...i, [flag]: true } : i);
      setActiveTrades(prev => prev.map(t => t.id === tradeId
        ? { ...t, offer: markRemoved(t.offer), demand: markRemoved(t.demand), items: markRemoved(t.items || []) }
        : t));
      loadMatches();
      showToast(`Removed ${item.card_name} from your ${isGiving ? "collection" : "wishlist"}.`, "success");
    } catch (e) {
      console.error("Failed to remove trade card from lists:", e);
      showToast(e.message || "Failed to update your lists.", "error");
    } finally {
      setRemovingTradeItemId(null);
    }
  };

  // A card row in an active trade's "You Give" / "You Receive" list.
  // On accepted trades it carries a button to take the card off my collection (giving) or wishlist (receiving).
  const renderActiveTradeItemRow = (trade, item, idx, isGiving) => {
    const alreadyRemoved = isGiving ? item.giver_removed : item.receiver_removed;
    const listLabel = isGiving ? "collection" : "wishlist";
    return (
      <div key={item.id || idx} className="trade-line">
        <span className="trade-line-name">{item.card_name} {item.quantity > 1 ? `x${item.quantity}` : ""} {item.is_foil ? "(foil)" : ""}</span>
        <span className="trade-line-right">
          {trade.status === "accepted" && (
            alreadyRemoved ? (
              <span className="trade-item-removed-label" title={`Already removed from your ${listLabel}`}>
                <CheckCircleIcon /> Removed from {listLabel}
              </span>
            ) : (
              <button
                type="button"
                className="trade-item-remove-btn"
                disabled={removingTradeItemId === item.id}
                onClick={() => setPendingRemoval({ trade, item, isGiving })}
              >
                <MinusCircleIcon /> {removingTradeItemId === item.id ? "Removing..." : `Remove from ${listLabel}`}
              </button>
            )
          )}
          <span className="trade-muted">{formatPrice((item.market_price || 0) * (item.quantity || 1))}</span>
        </span>
      </div>
    );
  };

  const loadHistoryAndLedger = async () => {
    setLoadingHistory(true);
    try {
      const [ledgerRes, historyRes] = await Promise.all([
        api.getTradeLedger(),
        api.getTradeHistory()
      ]);
      setLedgerData(ledgerRes || []);
      setTradeHistory(historyRes || []);

      const cardNames = [];
      (historyRes || []).forEach(t => {
        (t.items || []).forEach(i => cardNames.push(i.card_name));
      });
      if (cardNames.length > 0) {
        fetchCardMetadataBatch(cardNames);
      }
    } catch (e) {
      console.error("Failed to load trade history & ledger:", e);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (activeTab === "history") {
      loadHistoryAndLedger();
      loadPartners();
    } else if (activeTab === "active") {
      loadActiveTrades();
    }
  }, [activeTab]);

  // Keep the ledger current when an IOU changes in chat or on the other side
  useEffect(() => {
    if (activeTab !== "history") return undefined;
    window.addEventListener("iousChanged", loadHistoryAndLedger);
    window.addEventListener("tradesChanged", loadHistoryAndLedger);
    return () => {
      window.removeEventListener("iousChanged", loadHistoryAndLedger);
      window.removeEventListener("tradesChanged", loadHistoryAndLedger);
    };
  }, [activeTab]);

  // A trade log arriving in chat means a trade changed, so refresh the open trades
  useEffect(() => {
    if (activeTab !== "active") return undefined;
    window.addEventListener("tradesChanged", loadActiveTrades);
    return () => window.removeEventListener("tradesChanged", loadActiveTrades);
  }, [activeTab]);

  // Open the tab or trade partner named in the URL. Keyed on location so links
  // also work while this page is already open.
  useEffect(() => {
    const urlParams = new URLSearchParams(location.search);
    const tabParam = urlParams.get("tab");
    if (tabParam === "manage") {
      // The tradelist is edited with the other want lists now.
      navigate("/wishlist?list=tradelist", { replace: true });
      return undefined;
    }
    if (["trading", "active", "history"].includes(tabParam)) {
      setActiveTab(tabParam);
    }

    const partnerId = urlParams.get("partner");
    if (!partnerId) return undefined;

    setActiveTab("trading");
    let stale = false;
    api.getTradeUsers()
      .then((users) => {
        if (stale) return;
        setPartners(users || []);
        const partner = (users || []).find((u) => String(u.id) === partnerId);
        if (partner) {
          // Keep the same object for the current partner so a draft offer is not reset.
          setActivePartner((prev) => (prev?.id === partner.id ? prev : partner));
        } else {
          showToast("You both need trading enabled on the Friends page to start a trade.", "warning");
        }
        // Drop the param so "Back to Matchmaker" does not reopen this partner.
        navigate("/trade", { replace: true });
      })
      .catch((err) => {
        if (!stale) showToast(err.message || "Failed to open trade.", "error");
      });
    return () => {
      stale = true;
    };
  }, [location.key]);

  // Load My Tradelist
  useEffect(() => {
    loadTradelist();
    loadMyWishlist();
    loadActiveTrades();
  }, []);

  // Load matches and partners when entering Trading tab
  useEffect(() => {
    if (activeTab === "trading") {
      loadMatches();
      loadPartners();
    }
  }, [activeTab]);

  // Load partner's details when activePartner changes
  useEffect(() => {
    if (activePartner) {
      loadPartnerInventory(activePartner.id);
      // Reset trade offers when switching partner
      setOffer([]);
      setDemand([]);
      setTradeMessage("");
    }
  }, [activePartner]);

  // Cache card metadata helper
  const fetchCardMetadataBatch = async (cardNames) => {
    const uniqueNames = [...new Set(cardNames)].filter(name => !printsCache[name]);
    if (uniqueNames.length === 0) return;
    try {
      const batchResult = await api.getCardDetailsBatch(uniqueNames);
      setPrintsCache(prev => ({ ...prev, ...batchResult }));
    } catch (e) {
      console.warn("Failed to load metadata batch", e);
    }
  };

  const loadTradelist = async () => {
    setLoadingMyTrade(true);
    try {
      const token = localStorage.getItem("token");
      if (!token) return;

      const [resTrade, resOwned, resProxy] = await Promise.all([
        fetch("/api/collection/tradelist", { headers: { Authorization: `Bearer ${token}` } }),
        fetch("/api/collection/owned?limit=-1", { headers: { Authorization: `Bearer ${token}` } }),
        fetch("/api/collection/owned?list_type=proxy&limit=-1", { headers: { Authorization: `Bearer ${token}` } })
      ]);

      let tradeData = [];
      let ownedData = [];
      let proxyData = [];

      if (resTrade.ok) {
        tradeData = await resTrade.json();
        setTradelist(tradeData || []);
      }
      if (resOwned.ok) {
        const ownedRes = await resOwned.json();
        ownedData = ownedRes.cards || (Array.isArray(ownedRes) ? ownedRes : []);
        setMyOwnedCollection(ownedData);
      }
      if (resProxy.ok) {
        const proxyRes = await resProxy.json();
        proxyData = proxyRes.cards || (Array.isArray(proxyRes) ? proxyRes : []);
        setProxyCollection(proxyData);
      }

      const allCards = [...(tradeData || []), ...(ownedData || []), ...(proxyData || [])];
      fetchCardMetadataBatch(allCards.map(c => c.card_name));
    } catch (e) {
      console.error("Failed to load tradelist/owned collection:", e);
    } finally {
      setLoadingMyTrade(false);
    }
  };

  const loadMyWishlist = async () => {
    try {
      const token = localStorage.getItem("token");
      if (!token) return;

      const res = await fetch("/api/collection/wishlist", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setMyWishlist(data || []);
        fetchCardMetadataBatch(data.map(c => c.card_name));
      }
    } catch (e) {
      console.error("Failed to load wishlist:", e);
    }
  };

  const loadPartners = async () => {
    try {
      const res = await api.getTradeUsers();
      setPartners(res || []);
    } catch (e) {
      console.error("Failed to load trade partners:", e);
    }
  };

  const loadMatches = async () => {
    setLoadingMatches(true);
    try {
      const res = await api.getTradeMatches();
      setWishlistMatches(res || []);
      
      const cardNames = [];
      res.forEach(match => {
        match.theyWant.forEach(c => cardNames.push(c.card_name));
        match.youWant.forEach(c => cardNames.push(c.card_name));
      });
      fetchCardMetadataBatch(cardNames);
    } catch (e) {
      console.error("Failed to load trade matches:", e);
    } finally {
      setLoadingMatches(false);
    }
  };

  const loadPartnerInventory = async (userId) => {
    setLoadingPartner(true);
    try {
      const res = await api.getTradePartnerInventory(userId);
      setPartnerInventory(res || []);
      fetchCardMetadataBatch(res.map(c => c.card_name));
    } catch (e) {
      console.error("Failed to load partner inventory:", e);
    } finally {
      setLoadingPartner(false);
    }
  };

  // Trade Builder Operations
  const handleAddToOffer = (card) => {
    const existing = offer.find(o => o.id === card.id);
    const maxQty = card.quantity;

    if (existing) {
      if (existing.quantity >= maxQty) return; // Can't add more than owned
      setOffer(prev => prev.map(o => o.id === card.id ? { ...o, quantity: o.quantity + 1 } : o));
    } else {
      setOffer(prev => [...prev, { ...card, quantity: 1 }]);
    }
  };

  const handleRemoveFromOffer = (card) => {
    setOffer(prev => prev.map(o => {
      if (o.id === card.id) {
        return { ...o, quantity: o.quantity - 1 };
      }
      return o;
    }).filter(o => o.quantity > 0));
  };

  const handleAddToDemand = (card) => {
    const existing = demand.find(d => d.id === card.id);
    const maxQty = card.quantity;

    if (existing) {
      if (existing.quantity >= maxQty) return;
      setDemand(prev => prev.map(d => d.id === card.id ? { ...d, quantity: d.quantity + 1 } : d));
    } else {
      setDemand(prev => [...prev, { ...card, quantity: 1 }]);
    }
  };

  const handleRemoveFromDemand = (card) => {
    setDemand(prev => prev.map(d => {
      if (d.id === card.id) {
        return { ...d, quantity: d.quantity - 1 };
      }
      return d;
    }).filter(d => d.quantity > 0));
  };

  const handleAutoFill = () => {
    let currentOffer = [...offer];
    let currentDemand = [...demand];
    let currentOfferValue = currentOffer.reduce((sum, o) => sum + getCardPrice(o) * o.quantity, 0);
    let currentDemandValue = currentDemand.reduce((sum, d) => sum + getCardPrice(d) * d.quantity, 0);
    
    // 1. If we are offering more than we are demanding, pull from their collection
    if (currentOfferValue > currentDemandValue + 0.01) {
      let deficit = currentOfferValue - currentDemandValue;
      const maxOvershoot = Math.max(2, currentOfferValue * 0.10); // Cap overshoot at 10% or $2

      const partnerAvailable = partnerInventory
        .filter(c => c.list_type === "owned" || c.list_type === "proxy")
        .map(c => {
          const added = currentDemand.find(d => d.id === c.id);
          const remQty = c.quantity - (added ? added.quantity : 0);
          return { ...c, remaining: remQty, price: getCardPrice(c) };
        })
        .filter(c => c.remaining > 0 && c.price > 0);

      // Pass 1: Greedily add cards that do not overshoot (largest first)
      partnerAvailable.sort((a, b) => b.price - a.price);
      for (const c of partnerAvailable) {
        while (c.remaining > 0 && deficit > 0 && c.price <= deficit) {
          const existing = currentDemand.find(d => d.id === c.id);
          if (existing) existing.quantity++;
          else currentDemand.push({ ...c, quantity: 1 });
          
          c.remaining--;
          deficit -= c.price;
          currentDemandValue += c.price;
        }
      }

      // Pass 2: If still deficient, find the SMALLEST card that overshoots within limits
      if (deficit > 0) {
        partnerAvailable.sort((a, b) => a.price - b.price);
        for (const c of partnerAvailable) {
          if (c.remaining > 0 && c.price > deficit && (c.price - deficit) <= maxOvershoot) {
            const existing = currentDemand.find(d => d.id === c.id);
            if (existing) existing.quantity++;
            else currentDemand.push({ ...c, quantity: 1 });
            
            c.remaining--;
            deficit -= c.price;
            currentDemandValue += c.price;
            break;
          }
        }
      }
    }
    // 2. If we are demanding more than we are offering, pull from our collection
    else if (currentDemandValue > currentOfferValue + 0.01) {
      let deficit = currentDemandValue - currentOfferValue;
      const maxOvershoot = Math.max(2, currentDemandValue * 0.10); // Cap overshoot at 10% or $2

      const myAvailable = myCombinedInventory
        .map(c => {
          const added = currentOffer.find(o => o.id === c.id);
          const remQty = c.quantity - (added ? added.quantity : 0);
          return { ...c, remaining: remQty, price: getCardPrice(c) };
        })
        .filter(c => c.remaining > 0 && c.price > 0);

      // Pass 1: Greedily add cards that do not overshoot (largest first)
      myAvailable.sort((a, b) => b.price - a.price);
      for (const c of myAvailable) {
        while (c.remaining > 0 && deficit > 0 && c.price <= deficit) {
          const existing = currentOffer.find(o => o.id === c.id);
          if (existing) existing.quantity++;
          else currentOffer.push({ ...c, quantity: 1 });
          
          c.remaining--;
          deficit -= c.price;
          currentOfferValue += c.price;
        }
      }

      // Pass 2: If still deficient, find the SMALLEST card that overshoots within limits
      if (deficit > 0) {
        myAvailable.sort((a, b) => a.price - b.price);
        for (const c of myAvailable) {
          if (c.remaining > 0 && c.price > deficit && (c.price - deficit) <= maxOvershoot) {
            const existing = currentOffer.find(o => o.id === c.id);
            if (existing) existing.quantity++;
            else currentOffer.push({ ...c, quantity: 1 });
            
            c.remaining--;
            deficit -= c.price;
            currentOfferValue += c.price;
            break;
          }
        }
      }
    }

    setOffer(currentOffer);
    setDemand(currentDemand);
  };

  const handleExecuteTrade = async () => {
    if (offer.length === 0 && demand.length === 0) {
      setTradeMessage("Cannot execute an empty trade.");
      return;
    }
    setExecutingTrade(true);
    setTradeMessage("Querying Scryfall API for live card prices...");
    try {
      const res = await api.executeTrade(activePartner.id, offer, demand);
      if (res.success) {
        setTradeMessage("Trade proposed successfully with fresh Scryfall prices.");
        setOffer([]);
        setDemand([]);
        // Reload inventories
        loadTradelist();
        loadMyWishlist();
        loadPartnerInventory(activePartner.id);
        // Refresh matches
        loadMatches();
        loadActiveTrades();
      } else {
        setTradeMessage(`Error: ${res.error || "Trade failed"}`);
      }
    } catch (e) {
      setTradeMessage("Network error executing trade. Please try again.");
    } finally {
      setExecutingTrade(false);
    }
  };

  // Helper to render card image uri
  const getCardImage = (cardName, setCode) => {
    const meta = printsCache[cardName];
    if (meta && meta.prints && setCode) {
      const print = meta.prints.find(p => p.set?.toUpperCase() === setCode.toUpperCase());
      if (print && (print.image_uris?.normal || print.card_faces?.[0]?.image_uris?.normal)) {
        return print.image_uris?.normal || print.card_faces?.[0]?.image_uris?.normal;
      }
    }
    return meta?.image_uris?.normal || meta?.card_faces?.[0]?.image_uris?.normal || "https://cards.scryfall.io/card_back.png";
  };

  // Helper to calculate lowest market price among all printings (Market Low / Red)
  const getMarketLowPrice = (cardItem) => {
    if (!cardItem) return 0;
    if (cardItem.is_proxy || cardItem.list_type === 'proxy') return 0.25;

    const cardName = cardItem.card_name || cardItem.name;

    // 1. Direct market_low property on card item
    const directLow = parseFloat(cardItem.market_low) || 0;
    if (directLow > 0) return directLow;

    // 2. Prints metadata lookup for lowest printing price
    if (cardName && printsCache[cardName]) {
      const cardMeta = printsCache[cardName];
      const lowest = parseFloat(cardMeta.prices?.lowest);
      if (!isNaN(lowest) && lowest > 0) return lowest;

      if (cardMeta.prints && cardMeta.prints.length > 0) {
        const allPrices = cardMeta.prints
          .map(p => Math.min(parseFloat(p.prices?.usd) || Infinity, parseFloat(p.prices?.usd_foil) || Infinity))
          .filter(p => isFinite(p) && p > 0);
        if (allPrices.length > 0) return Math.min(...allPrices);
      }
    }

    // 3. Fallback to direct price/market_price
    return parseFloat(cardItem.market_price) || parseFloat(cardItem.price) || 0;
  };

  // Helper to calculate exact printing price (Printing Specific / Green) with fallback to Market Low if unpriced
  const getCardPrice = (cardItem) => {
    if (!cardItem) return 0;
    if (cardItem.is_proxy || cardItem.list_type === 'proxy') return 0.25;

    const cardName = cardItem.card_name || cardItem.name;

    // 1. Direct market_price or price on card item
    const directPrice = parseFloat(cardItem.price) || parseFloat(cardItem.market_price) || 0;
    if (directPrice > 0) return directPrice;

    // 2. Prints metadata cache lookup
    if (cardName && printsCache[cardName]) {
      const cardMeta = printsCache[cardName];
      let activePrint = null;
      if (cardMeta.prints && cardItem.set_code) {
        activePrint = cardMeta.prints.find(p => 
          p.set?.toUpperCase() === cardItem.set_code?.toUpperCase() && 
          (!cardItem.collector_number || p.collector_number === cardItem.collector_number)
        );
      }
      if (!activePrint) activePrint = cardMeta;

      const prices = activePrint.prices || cardMeta.prices || {};
      const priceVal = cardItem.is_foil
        ? (prices.usd_foil || prices.usd || prices.usd_etched)
        : (prices.usd || prices.usd_foil || prices.usd_etched);

      const parsed = parseFloat(priceVal);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }

    // 3. Fallback for unpriced / unreleased printing -> Market Low
    return getMarketLowPrice(cardItem);
  };

  const getCardPrices = (cardName, setCode, collectorNumber) => {
    const meta = printsCache[cardName];
    if (!meta) return {};
    if (meta.prints && setCode) {
      const print = meta.prints.find(p => 
        p.set?.toUpperCase() === setCode?.toUpperCase() &&
        (!collectorNumber || p.collector_number === collectorNumber)
      );
      if (print && print.prices) return print.prices;
    }
    return meta?.prices || {};
  };

  const formatPrice = (val) => {
    if (val === undefined || val === null || isNaN(val)) return "$0.00";
    const num = Number(val);
    if (num <= 0) return "$0.00";
    return `$${num.toFixed(2)}`;
  };

  // Totals for trade calculations
  const offerValue = offer.reduce((sum, item) => sum + (getCardPrice(item) * item.quantity), 0);
  const demandValue = demand.reduce((sum, item) => sum + (getCardPrice(item) * item.quantity), 0);

  // Render Arcane grid slots (fixed 8 slots, or more if offer length > 8)
  const renderArcaneSlots = (items, onRemove, isMine) => {
    const slotCount = Math.max(8, items.length);
    const slots = [];
    
    for (let i = 0; i < slotCount; i++) {
      const item = items[i];
      if (item) {
        const image = getCardImage(item.card_name, item.set_code);
        const itemPrice = getCardPrice(item);
        slots.push(
          <button
            type="button"
            key={i}
            className={`arcane-slot filled ${edgeClass(item)} ${item.is_foil ? "foil-rainbow" : ""}`}
            onClick={() => onRemove(item)}
            onMouseEnter={() => setInspectedCard(item)}
            onFocus={() => setInspectedCard(item)}
            title={`Remove ${item.card_name}`}
          >
            <img src={image} alt={item.card_name} className="arcane-slot-img" />
            <span className="arcane-slot-price-badge">
              {formatPrice(itemPrice * item.quantity)}
            </span>
            <ProxyLabel card={item} />
            <span className="arcane-slot-badge">x{item.quantity}</span>
          </button>
        );
      } else {
        slots.push(
          <div key={i} className="arcane-slot empty">
            <span className="plus">+</span>
          </div>
        );
      }
    }
    return slots;
  };

  // Filters for Inventories (Collection = Owned cards available to give)
  const myCombinedInventory = [...myOwnedCollection, ...proxyCollection];
  const partnerCollection = partnerInventory.filter(c => c.list_type === "owned" || c.list_type === "proxy");

  // Number of cards matching the name search before the wishlist filter is applied,
  // so we can tell the user when the wishlist filter is hiding search hits.
  let inventorySearchMatchCount = 0;
  const activeDisplayedInventory = (() => {
    let baseList = [];
    if (activeInventoryTab === "partner_owned") {
      baseList = partnerInventory.filter(c => c.list_type === "owned");
    } else if (activeInventoryTab === "partner_proxy") {
      baseList = partnerInventory.filter(c => c.list_type === "proxy");
    } else if (activeInventoryTab === "mine_owned") {
      baseList = myOwnedCollection;
    } else if (activeInventoryTab === "mine_proxy") {
      baseList = proxyCollection;
    }

    const query = inventorySearch.trim().toLowerCase();
    if (query) {
      baseList = baseList.filter(item => item.card_name.toLowerCase().includes(query));
    }
    inventorySearchMatchCount = baseList.length;

    return baseList.filter(item => {
      if (activeInventoryTab.startsWith("mine")) {
        if (activePartner && filterPartnerWishlist) {
          const partnerWishNames = partnerInventory
            .filter(c => c.list_type === "wishlist" || (c.list_type === "tradelist" && item.list_type !== "proxy"))
            .map(c => c.card_name.toLowerCase());
          return partnerWishNames.includes(item.card_name.toLowerCase());
        }
        return true;
      } else {
        if (filterMyWishlist) {
          const myWantNames = [...myWishlist, ...tradelist]
            .filter(c => !(item.list_type === "proxy" && c.list_type === "tradelist"))
            .map(c => c.card_name.toLowerCase());
          return myWantNames.includes(item.card_name.toLowerCase());
        }
        return true;
      }
    });
  })();

  const filteredTradeHistory = tradeHistory.filter(t => {
    if (historyPartnerFilter !== "all" && String(t.partner_id) !== String(historyPartnerFilter)) {
      return false;
    }
    if (historyStatusFilter !== "all" && t.status !== historyStatusFilter) {
      return false;
    }
    return true;
  });

  const filteredActiveTrades = activeTrades.filter(t => {
    if (activeTradeFilter === "outbound") return t.is_outbound && t.status !== "accepted";
    if (activeTradeFilter === "inbound") return !t.is_outbound && t.status !== "accepted";
    if (activeTradeFilter === "accepted") return t.status === "accepted";
    return true;
  });

  return (
    <>
    <header className="dg proxy-hero">
      <div className="proxy-hero-inner trade-hero-inner">
        <h1>Trade</h1>
        <p>Swap cards with your playgroup and keep track of who owes what.</p>
      </div>
    </header>
    <div className="collection-page-container trade-page">
      {/* Upper Navigation Tabs */}
      <div className="tabs-header">
        <button
          className={`tab-btn ${activeTab === "trading" ? "active" : ""}`}
          onClick={() => setActiveTab("trading")}
        >
          <HandRaisedIcon className="inline-icon" /> Playgroup Trading
        </button>
        <button
          className={`tab-btn ${activeTab === "active" ? "active" : ""}`}
          onClick={() => { setActiveTab("active"); loadActiveTrades(); }}
        >
          <BoltIcon className="inline-icon" /> Active Trades
          {activeTrades.length > 0 && <span className="tab-badge">{activeTrades.length}</span>}
        </button>
        <button
          className={`tab-btn ${activeTab === "history" ? "active" : ""}`}
          onClick={() => setActiveTab("history")}
        >
          <ClockIcon className="inline-icon" /> Trade History & Ledger
        </button>
        <Link
          className="tab-btn"
          to="/wishlist?list=tradelist"
          title="Your Tradelist lives with your other want lists"
          style={{ marginLeft: "auto", textDecoration: "none" }}
        >
          <PencilIcon className="inline-icon" /> Edit My Tradelist
          {tradelist.length > 0 && <span className="tab-badge">{tradelist.length}</span>}
        </Link>
      </div>

      {activeTab === "active" ? (
        /* ACTIVE TRADES HUB TAB */
        <div className="active-trades">
          {/* Header & Filter Row */}
          <div className="collection-header">
            <div>
              <h2 className="collection-title"><BoltIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Active Trades</h2>
              <p className="collection-subtitle">
                Review inbound trade proposals, track outbound proposals, and complete accepted physical exchanges.
                Saved trades do not record proxies, so check with your partner before you accept.
              </p>
            </div>

            {/* Filter Pills */}
            <div className="subtabs-segmented">
              <button
                className={`subtab-btn ${activeTradeFilter === "all" ? "active" : ""}`}
                onClick={() => setActiveTradeFilter("all")}
              >
                All Active <span className="subtab-badge">{activeTrades.length}</span>
              </button>
              <button
                className={`subtab-btn ${activeTradeFilter === "outbound" ? "active" : ""}`}
                onClick={() => setActiveTradeFilter("outbound")}
              >
                <ArrowUpTrayIcon className="inline-icon" /> Outbound
                <span className="subtab-badge">{activeTrades.filter(t => t.is_outbound && t.status !== "accepted").length}</span>
              </button>
              <button
                className={`subtab-btn ${activeTradeFilter === "inbound" ? "active" : ""}`}
                onClick={() => setActiveTradeFilter("inbound")}
              >
                <InboxIcon className="inline-icon" /> Inbound
                <span className="subtab-badge">{activeTrades.filter(t => !t.is_outbound && t.status !== "accepted").length}</span>
              </button>
              <button
                className={`subtab-btn ${activeTradeFilter === "accepted" ? "active" : ""}`}
                onClick={() => setActiveTradeFilter("accepted")}
              >
                <HandRaisedIcon className="inline-icon" /> Accepted
                <span className="subtab-badge">{activeTrades.filter(t => t.status === "accepted").length}</span>
              </button>
            </div>
          </div>

          {/* Counter Offer Modal / Interface if counterTrade is active */}
          {counterTrade ? (
            <div className="trade-panel">
              <div className="trade-col-head">
                <h3><PencilIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Counter offer for {counterTrade.partner_username}</h3>
                <button className="arcane-btn secondary compact" onClick={() => setCounterTrade(null)}>Cancel</button>
              </div>
              <p className="trade-muted">
                Modify the offered and requested cards to send a revised counter-proposal.
              </p>

              {(() => {
                const counterOfferTotal = counterOffer.reduce((sum, item) => sum + ((item.price || item.market_price || getCardPrice(item) || 0) * (item.quantity || 1)), 0);
                const counterDemandTotal = counterDemand.reduce((sum, item) => sum + ((item.price || item.market_price || getCardPrice(item) || 0) * (item.quantity || 1)), 0);
                const counterNetVal = counterDemandTotal - counterOfferTotal;

                return (
                  <>
                    <div className="trade-columns">
                      {/* Your Offer Column */}
                      <div className="trade-column">
                        <div className="trade-col-head">
                          <h4><BriefcaseIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> What You Give (Offer)</h4>
                          <span className="trade-total">{formatPrice(counterOfferTotal)}</span>
                        </div>
                        {counterOffer.length === 0 ? (
                          <p className="trade-muted">No cards selected in your offer.</p>
                        ) : (
                          counterOffer.map((item, idx) => {
                            const cardPrice = item.price || item.market_price || getCardPrice(item) || 0;
                            const cardImage = getCardImage(item.card_name, item.set_code);

                            return (
                              <div key={idx} className="counter-item">
                                <div className="counter-item-card">
                                  <img src={cardImage} alt={item.card_name} className={edgeClass(item)} />
                                  <div>
                                    <div className="counter-item-name">
                                      <strong>{item.card_name}</strong>
                                      <ProxyLabel card={item} />
                                      {item.quantity > 1 && <span className="trade-muted">x{item.quantity}</span>}
                                      {item.set_code && <span className="set-badge">{item.set_code.toUpperCase()}</span>}
                                      {Boolean(item.is_foil) && <span className="counter-foil"><StarIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Foil</span>}
                                    </div>
                                    <div className="counter-item-price">
                                      {formatPrice(cardPrice * (item.quantity || 1))} {item.quantity > 1 ? `(${formatPrice(cardPrice)} ea)` : ""}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="counter-remove"
                                  onClick={() => {
                                    const next = [...counterOffer];
                                    next.splice(idx, 1);
                                    setCounterOffer(next);
                                  }}
                                  title="Remove card"
                                >
                                  <XMarkIcon aria-hidden="true" />
                                </button>
                              </div>
                            );
                          })
                        )}
                        {/* Quick add dropdown from my tradelist/inventory */}
                        <div>
                          <select
                            className="table-input set-select"
                            onChange={(e) => {
                              if (!e.target.value) return;
                              const card = JSON.parse(e.target.value);
                              setCounterOffer(prev => [...prev, { card_name: card.card_name, set_code: card.set_code || "", is_foil: !!card.is_foil, quantity: 1, price: getCardPrice(card), list_type: card.list_type, is_proxy: card.is_proxy }]);
                              e.target.value = "";
                            }}
                          >
                            <option value="">+ Add card from your inventory...</option>
                            {myCombinedInventory.map((c, i) => (
                              <option key={i} value={JSON.stringify(c)}>{c.card_name}{isProxyCard(c) ? " - Proxy" : ""} ({c.set_code ? c.set_code.toUpperCase() : "N/A"}) - {formatPrice(getCardPrice(c))}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Your Demand Column */}
                      <div className="trade-column">
                        <div className="trade-col-head">
                          <h4><GiftIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> What You Receive (Demand)</h4>
                          <span className="trade-total">{formatPrice(counterDemandTotal)}</span>
                        </div>
                        {counterDemand.length === 0 ? (
                          <p className="trade-muted">No cards selected in your demand.</p>
                        ) : (
                          counterDemand.map((item, idx) => {
                            const cardPrice = item.price || item.market_price || getCardPrice(item) || 0;
                            const cardImage = getCardImage(item.card_name, item.set_code);

                            return (
                              <div key={idx} className="counter-item">
                                <div className="counter-item-card">
                                  <img src={cardImage} alt={item.card_name} className={edgeClass(item)} />
                                  <div>
                                    <div className="counter-item-name">
                                      <strong>{item.card_name}</strong>
                                      <ProxyLabel card={item} />
                                      {item.quantity > 1 && <span className="trade-muted">x{item.quantity}</span>}
                                      {item.set_code && <span className="set-badge">{item.set_code.toUpperCase()}</span>}
                                      {Boolean(item.is_foil) && <span className="counter-foil"><StarIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Foil</span>}
                                    </div>
                                    <div className="counter-item-price">
                                      {formatPrice(cardPrice * (item.quantity || 1))} {item.quantity > 1 ? `(${formatPrice(cardPrice)} ea)` : ""}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="counter-remove"
                                  onClick={() => {
                                    const next = [...counterDemand];
                                    next.splice(idx, 1);
                                    setCounterDemand(next);
                                  }}
                                  title="Remove card"
                                >
                                  <XMarkIcon aria-hidden="true" />
                                </button>
                              </div>
                            );
                          })
                        )}
                        {/* Quick add dropdown from partner's inventory */}
                        <div>
                          <select
                            className="table-input set-select"
                            onChange={(e) => {
                              if (!e.target.value) return;
                              const card = JSON.parse(e.target.value);
                              setCounterDemand(prev => [...prev, { card_name: card.card_name, set_code: card.set_code || "", is_foil: !!card.is_foil, quantity: 1, price: getCardPrice(card), list_type: card.list_type, is_proxy: card.is_proxy }]);
                              e.target.value = "";
                            }}
                          >
                            <option value="">+ Add card from {counterTrade.partner_username}'s collection...</option>
                            {partnerInventory.filter(c => c.list_type === "tradelist" || c.list_type === "owned").map((c, i) => (
                              <option key={i} value={JSON.stringify(c)}>{c.card_name}{isProxyCard(c) ? " - Proxy" : ""} ({c.set_code ? c.set_code.toUpperCase() : "N/A"}) - {formatPrice(getCardPrice(c))}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="trade-foot">
                      <div className="trade-muted">
                        Value Delta: <strong className={counterNetVal >= 0 ? "trade-gain" : "trade-loss"}>{counterNetVal >= 0 ? `+${formatPrice(counterNetVal)} in your favor` : `-${formatPrice(Math.abs(counterNetVal))} in partner's favor`}</strong>
                      </div>
                      <div className="trade-foot-actions">
                        <button
                          className="arcane-btn primary"
                          onClick={() => handleTradeAction(counterTrade.id, "counter", counterOffer, counterDemand)}
                        >
                          <RocketLaunchIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Send Counter Proposal
                        </button>
                        <button className="arcane-btn secondary" onClick={() => setCounterTrade(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          ) : (
            /* Active Trades List */
            <div className="active-trades-list">
              {loadingActiveTrades ? (
                <div className="table-loading">Loading active trades...</div>
              ) : filteredActiveTrades.length === 0 ? (
                <div className="table-empty">
                  <p>
                    {activeTradeFilter === "all" ? "No active trades currently pending." : `No ${activeTradeFilter} trades found.`}
                  </p>
                  <p>
                    Use the Playgroup Trading tab to find matches and propose a new trade.
                  </p>
                  <button className="arcane-btn primary" onClick={() => setActiveTab("trading")}>
                    <HandRaisedIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Find Trade Matches
                  </button>
                </div>
              ) : (
                filteredActiveTrades.map((trade) => {
                  const offerTotal = trade.offer.reduce((sum, item) => sum + ((item.market_price || 0) * (item.quantity || 1)), 0);
                  const demandTotal = trade.demand.reduce((sum, item) => sum + ((item.market_price || 0) * (item.quantity || 1)), 0);
                  const netVal = demandTotal - offerTotal;

                  let badgeKind = "";
                  let badgeText = "";

                  if (trade.status === "accepted") {
                    badgeKind = "accepted";
                    badgeText = "Accepted • Awaiting Physical Completion";
                  } else if (trade.is_outbound) {
                    badgeKind = "outbound";
                    badgeText = trade.status === "countered" ? "Counter Offered • Waiting for Partner" : "Outbound Proposal • Pending Response";
                  } else {
                    badgeKind = "inbound";
                    badgeText = trade.status === "countered" ? "Counter Offer Received • Action Needed" : "Inbound Proposal • Action Needed";
                  }

                  return (
                    <div key={trade.id} className="trade-panel">
                      {/* Trade Header */}
                      <div className="trade-col-head">
                        <div>
                          <div className="trade-with">
                            <h3>
                              <span>Trade with <strong>@{trade.partner_username}</strong></span>
                            </h3>
                            <button
                              onClick={() => openChatWithFriend({ id: trade.partner_id, username: trade.partner_username })}
                              className="arcane-btn secondary compact"
                              title="Direct message trade partner"
                            >
                              <ChatBubbleLeftRightIcon className="trade-btn-icon" /> DM
                            </button>
                          </div>
                          <span className="trade-muted">
                            Last updated: {new Date(trade.updated_at).toLocaleString()}
                          </span>
                        </div>

                        <span className={`trade-state ${badgeKind}`}>
                          {badgeText}
                        </span>
                      </div>

                      {/* Offer vs Demand Side-by-side */}
                      <div className="trade-columns">
                        {/* You Give */}
                        <div className="trade-column">
                          <div className="trade-col-head">
                            <span className="trade-col-title">
                              <BriefcaseIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> You Give ({trade.offer.length})
                            </span>
                            <span className="trade-total">
                              {formatPrice(offerTotal)}
                            </span>
                          </div>

                          {trade.offer.length === 0 ? (
                            <span className="trade-muted">No cards offered</span>
                          ) : (
                            trade.offer.map((item, idx) => renderActiveTradeItemRow(trade, item, idx, true))
                          )}
                        </div>

                        {/* You Receive */}
                        <div className="trade-column">
                          <div className="trade-col-head">
                            <span className="trade-col-title">
                              <GiftIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> You Receive ({trade.demand.length})
                            </span>
                            <span className="trade-total">
                              {formatPrice(demandTotal)}
                            </span>
                          </div>

                          {trade.demand.length === 0 ? (
                            <span className="trade-muted">No cards requested</span>
                          ) : (
                            trade.demand.map((item, idx) => renderActiveTradeItemRow(trade, item, idx, false))
                          )}
                        </div>
                      </div>

                      {/* Financial Summary & Actions Row */}
                      <div className="trade-foot">
                        <div className="trade-muted">
                          Value Delta: <strong className={netVal >= 0 ? "trade-gain" : "trade-loss"}>{netVal >= 0 ? `+${formatPrice(netVal)} in your favor` : `-${formatPrice(Math.abs(netVal))} in partner's favor`}</strong>
                        </div>

                        <div className="trade-foot-actions">
                          {trade.status === "accepted" ? (
                            <>
                              <button
                                className="arcane-btn primary compact"
                                onClick={() => handleTradeAction(trade.id, "complete")}
                              >
                                Mark as Completed
                              </button>
                              <button
                                className="arcane-btn secondary compact"
                                onClick={() => handleTradeAction(trade.id, "decline")}
                              >
                                Cancel Trade
                              </button>
                            </>
                          ) : !trade.is_outbound ? (
                            /* Inbound Trade Actions */
                            <>
                              <button
                                className="arcane-btn primary compact"
                                onClick={() => handleTradeAction(trade.id, "accept")}
                              >
                                <CheckCircleIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Accept Trade
                              </button>
                              <button
                                className="arcane-btn secondary compact"
                                onClick={() => {
                                  setCounterTrade(trade);
                                  setCounterOffer([...trade.offer]);
                                  setCounterDemand([...trade.demand]);
                                  if (trade.partner_id) loadPartnerInventory(trade.partner_id);
                                }}
                              >
                                <PencilIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Counter Offer
                              </button>
                              <button
                                className="arcane-btn danger compact"
                                onClick={() => handleTradeAction(trade.id, "decline")}
                              >
                                <XMarkIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Decline
                              </button>
                            </>
                          ) : (
                            /* Outbound Trade Actions */
                            <>
                              <button
                                className="arcane-btn secondary compact"
                                onClick={() => {
                                  setCounterTrade(trade);
                                  setCounterOffer([...trade.offer]);
                                  setCounterDemand([...trade.demand]);
                                  if (trade.partner_id) loadPartnerInventory(trade.partner_id);
                                }}
                              >
                                <PencilIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Revise Offer
                              </button>
                              <button
                                className="arcane-btn danger compact"
                                onClick={() => handleTradeAction(trade.id, "decline")}
                              >
                                <NoSymbolIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Withdraw Proposal
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      ) : activeTab === "history" ? (
        /* TRADE HISTORY & LEDGER TAB */
        <div className="trade-history-wrapper">
          <div className="collection-header">
            <div>
              <h2 className="collection-title">Trade History & Per-User Ledger</h2>
              <p className="collection-subtitle">
                View your per-user card balance ledger and track all historical playgroup trades.
              </p>
            </div>
            <button 
              className="arcane-btn secondary"
              onClick={loadHistoryAndLedger}
              disabled={loadingHistory}
            >
              {loadingHistory ? "Refreshing..." : "Refresh History"}
            </button>
          </div>

          {/* Section 1: Per-User Ledger */}
          <div className="ledger-section">
            <div className="arcane-section-header">
              <h2><ChartBarIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Per-User Debt & Credit Ledger</h2>
              <p>Net card value balances calculated from completed and accepted trades plus confirmed IOUs.</p>
            </div>

            {ledgerData.length === 0 ? (
              <div className="table-empty">No trade partners found in your playgroup.</div>
            ) : (
              <div className="ledger-cards-grid">
                {ledgerData.map((userLedger) => {
                  const net = userLedger.net_balance || 0;
                  const owesYou = net > 0;
                  const youOwe = net < 0;

                  return (
                    <div 
                      key={userLedger.partner_id} 
                      className={`ledger-card ${owesYou ? "credit" : youOwe ? "debt" : "even"}`}
                    >
                      <div className="ledger-card-header">
                        <div className="user-avatar-badge">
                          <Avatar name={userLedger.partner_username} size={42} className="avatar-img" />
                          <div className="user-text-info">
                            <h3 className="partner-name">{userLedger.partner_username}</h3>
                            <span className="partner-email">{userLedger.partner_email}</span>
                          </div>
                        </div>

                        <div className={`ledger-status-badge ${owesYou ? "credit" : youOwe ? "debt" : "even"}`}>
                          {owesYou && `${userLedger.partner_username} owes you ${formatPrice(net)} in cards`}
                          {youOwe && `You owe ${userLedger.partner_username} ${formatPrice(Math.abs(net))} in cards`}
                          {!owesYou && !youOwe && `Settled / Even ($0.00)`}
                        </div>
                      </div>

                      <div className="ledger-stats-row">
                        <div className="stat-box">
                          <span className="stat-lbl">Given</span>
                          <span className="stat-val give-val">{formatPrice(userLedger.total_given_value)}</span>
                        </div>
                        <div className="stat-box">
                          <span className="stat-lbl">Received</span>
                          <span className="stat-val get-val">{formatPrice(userLedger.total_received_value)}</span>
                        </div>
                      </div>

                      {userLedger.ious?.length > 0 && (
                        <ul className="ledger-iou-list" aria-label={`Open IOUs with ${userLedger.partner_username}`}>
                          {userLedger.ious.map((iou) => (
                            <li key={iou.id} className="ledger-iou-row">
                              <div className="ledger-iou-summary">
                                <span>
                                  {iou.owed_to_me ? `${userLedger.partner_username} owes you` : `You owe ${userLedger.partner_username}`} <strong>{formatIouAmount(iou.amount)}</strong>
                                  {iou.card_name ? ` for ${iou.card_name}` : ""}
                                </span>
                                <span className={`iou-status ${iou.status}`}>
                                  {iou.status === "pending" ? "Pending" : "Confirmed"}
                                </span>
                              </div>
                              {iou.notes && <span className="iou-muted">{iou.notes}</span>}
                              <IouActions
                                iouId={iou.id}
                                status={iou.status}
                                isCreator={iou.is_creator}
                                owedToMe={iou.owed_to_me}
                              />
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="ledger-card-actions">
                        <button 
                          className="arcane-btn primary compact flex-1"
                          onClick={() => {
                            const p = partners.find(usr => String(usr.id) === String(userLedger.partner_id)) || { id: userLedger.partner_id, username: userLedger.partner_username };
                            setActivePartner(p);
                            setActiveTab("trading");
                          }}
                        >
                          <HandRaisedIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Trade with {userLedger.partner_username}
                        </button>
                        <button
                          className="arcane-btn secondary compact flex-1"
                          onClick={() => {
                            setHistoryPartnerFilter(String(userLedger.partner_id));
                          }}
                        >
                          <MagnifyingGlassIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Filter History
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 2: History Log */}
          <div className="history-log-section">
            <div className="history-log-header">
              <div className="arcane-section-header">
                <h2>All Trades Log ({filteredTradeHistory.length})</h2>
                <p>Complete history of proposed, accepted, counter-offered, and completed trades. Saved trades do not record which cards were proxies.</p>
              </div>

              {/* Filter controls */}
              <div className="history-filters">
                <div className="filter-group">
                  <label>Partner:</label>
                  <select 
                    value={historyPartnerFilter} 
                    onChange={(e) => setHistoryPartnerFilter(e.target.value)}
                    className="arcane-select"
                  >
                    <option value="all">All Partners</option>
                    {partners.map(p => (
                      <option key={p.id} value={p.id}>{p.username}</option>
                    ))}
                  </select>
                </div>

                <div className="filter-group">
                  <label>Status:</label>
                  <select 
                    value={historyStatusFilter} 
                    onChange={(e) => setHistoryStatusFilter(e.target.value)}
                    className="arcane-select"
                  >
                    <option value="all">All Statuses</option>
                    <option value="completed">Completed</option>
                    <option value="accepted">Accepted</option>
                    <option value="proposed">Proposed</option>
                    <option value="countered">Countered</option>
                    <option value="declined">Declined</option>
                  </select>
                </div>
              </div>
            </div>

            {loadingHistory ? (
              <div className="table-loading">Loading trade history...</div>
            ) : filteredTradeHistory.length === 0 ? (
              <div className="table-empty">No trade history matching selected filters.</div>
            ) : (
              <div className="history-cards-list">
                {filteredTradeHistory.map((trade) => {
                  const isExpanded = expandedTradeId === trade.id;

                  const offerVal = (trade.offer || []).reduce((sum, item) => sum + (getCardPrice(item) * item.quantity), 0);
                  const demandVal = (trade.demand || []).reduce((sum, item) => sum + (getCardPrice(item) * item.quantity), 0);
                  const netDelta = demandVal - offerVal;

                  return (
                    <div key={trade.id} className={`history-trade-card status-${trade.status}`}>
                      <div className="history-trade-header" onClick={() => setExpandedTradeId(isExpanded ? null : trade.id)}>
                        <div className="trade-meta-main">
                          <span className="trade-id-tag">Trade #{trade.id.substring(0, 8)}</span>
                          <span className="trade-date">{new Date(trade.updated_at || trade.created_at).toLocaleDateString()} {new Date(trade.updated_at || trade.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          <span className="trade-partner">With <strong>{trade.partner_username}</strong></span>
                        </div>

                        <div className="trade-meta-right">
                          <div className="trade-values-summary">
                            <span className="val-pill give">You Gave: {formatPrice(offerVal)}</span>
                            <span className="val-pill get">Received: {formatPrice(demandVal)}</span>
                            <span className={`val-pill net ${netDelta > 0 ? "credit" : netDelta < 0 ? "debt" : "even"}`}>
                              {netDelta > 0 ? `+${formatPrice(netDelta)}` : netDelta < 0 ? `-${formatPrice(Math.abs(netDelta))}` : `$0.00`}
                            </span>
                          </div>

                          <span className={`history-status-tag ${trade.status}`}>
                            {trade.status.toUpperCase()}
                          </span>

                          <button className="expand-toggle-btn" aria-expanded={isExpanded}>
                            {isExpanded ? <ChevronUpIcon aria-hidden="true" /> : <ChevronDownIcon aria-hidden="true" />} Details
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="history-trade-details">
                          <div className="history-items-grid">
                            <div className="history-items-column">
                              <h4>Outbound (Given by You)</h4>
                              {trade.offer?.length === 0 ? (
                                <div className="empty-subtext">No cards offered</div>
                              ) : (
                                <div className="arcane-slots-grid mini">
                                  {trade.offer.map((item, idx) => {
                                    const price = getCardPrice(item);
                                    return (
                                      <div 
                                        key={idx} 
                                        className={`arcane-slot filled compact ${item.is_foil ? "foil-rainbow" : ""}`}
                                        onMouseEnter={() => setInspectedCard(item)}
                                      >
                                        <img src={getCardImage(item.card_name, item.set_code)} alt={item.card_name} className="arcane-slot-img" />
                                        <div className="arcane-slot-price-badge">{formatPrice(price * item.quantity)}</div>
                                        <div className="arcane-slot-badge">x{item.quantity}</div>
                                        <div className="card-name-hover-tooltip">{item.card_name}</div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            <div className="history-items-column">
                              <h4>Inbound (Received from {trade.partner_username})</h4>
                              {trade.demand?.length === 0 ? (
                                <div className="empty-subtext">No cards demanded</div>
                              ) : (
                                <div className="arcane-slots-grid mini">
                                  {trade.demand.map((item, idx) => {
                                    const price = getCardPrice(item);
                                    return (
                                      <div 
                                        key={idx} 
                                        className={`arcane-slot filled compact ${item.is_foil ? "foil-rainbow" : ""}`}
                                        onMouseEnter={() => setInspectedCard(item)}
                                      >
                                        <img src={getCardImage(item.card_name, item.set_code)} alt={item.card_name} className="arcane-slot-img" />
                                        <div className="arcane-slot-price-badge">{formatPrice(price * item.quantity)}</div>
                                        <div className="arcane-slot-badge">x{item.quantity}</div>
                                        <div className="card-name-hover-tooltip">{item.card_name}</div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* PLAYGROUP TRADING (STEAM STYLE) TAB */
        <div className="arcane-trading-layout">
          
          {!activePartner ? (
            /* WISH LIST MATCHMAKER SCREEN */
            <div className="arcane-matchmaker-container">
              <div className="arcane-section-header">
                <h2><HandRaisedIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Playgroup Wishlist Matches</h2>
                <p>These are cards on your wishlist that members in your playgroup currently have in their collection. A blue edge and a Proxy label mean the card is a copy, not a real one.</p>
              </div>

              {/* Direct Select Dropdown */}
              <div className="direct-partner-select">
                <label htmlFor="trade-partner-select">Directly Trade with Member:</label>
                <select
                  id="trade-partner-select"
                  onChange={(e) => {
                    const p = partners.find(usr => usr.id === e.target.value);
                    if (p) setActivePartner(p);
                  }}
                  value=""
                >
                  <option value="" disabled>Select a partner</option>
                  {partners.map(usr => (
                    <option key={usr.id} value={usr.id}>{usr.username} ({usr.email})</option>
                  ))}
                </select>
              </div>

              {loadingMatches ? (
                <div className="arcane-loader">Scanning playgroup wishlist matches...</div>
              ) : wishlistMatches.length === 0 ? (
                <div className="arcane-empty-box">
                  No wishlist matches found. Either your wishlist is empty, or no one in your playgroup has those cards in their collection.
                  <br />
                  <span className="sub">Tip: Go to the Wishlist tab and add cards, or have other members add cards to their collection!</span>
                </div>
              ) : (
                <div className="arcane-user-matches-grid">
                  {wishlistMatches.map((match) => {
                    const { user, youWant, theyWant } = match;
                    const theyWantValue = theyWant.reduce((sum, c) => sum + (getCardPrice(c) * (c.quantity || 1)), 0);
                    const youWantValue = youWant.reduce((sum, c) => sum + (getCardPrice(c) * (c.quantity || 1)), 0);
                    const matchDiff = youWantValue - theyWantValue;

                    return (
                      <div key={user.id} className="arcane-user-match-row">
                        <div className="user-match-header">
                          <div>
                            <h3><UserIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> {user.username}</h3>
                            {(theyWantValue > 0 || youWantValue > 0) && (
                              <span className={`match-value-balance ${matchDiff > 0 ? "positive" : matchDiff < 0 ? "negative" : "even"}`}>
                                {matchDiff === 0
                                  ? "Equal Value (~$0.00)"
                                  : matchDiff > 0
                                  ? `+${formatPrice(matchDiff)} value in your favor`
                                  : `${formatPrice(Math.abs(matchDiff))} value gap`}
                              </span>
                            )}
                          </div>
                          <div className="user-match-actions">
                            <button
                              className="arcane-btn secondary"
                              onClick={() => openChatWithFriend(user)}
                              title={`Direct message ${user.username} to negotiate trade`}
                            >
                              <ChatBubbleLeftRightIcon className="trade-btn-icon" />
                              Chat / DM
                            </button>
                            <button
                              className="trade-initiate-btn"
                              onClick={() => {
                                const p = partners.find(usr => usr.id === user.id);
                                if (p) setActivePartner(p);
                              }}
                            >
                              Start Trade
                            </button>
                          </div>
                        </div>
                        <div className="user-match-body">
                          {/* Left side: They want */}
                          <div className="match-half they-want-half">
                            <span className="match-half-title">
                              Cards they want from you ({formatPrice(theyWantValue)})
                            </span>
                            <div className="match-mini-grid">
                              {theyWant.slice(0, 8).map((c, i) => (
                                <div key={i} className="mini-card-wrap">
                                  <img 
                                    src={getCardImage(c.card_name, c.set_code)} 
                                    alt={c.card_name} 
                                    title={`${c.card_name} (x${c.quantity}) - ${formatPrice(getCardPrice(c))}`} 
                                    className={`mini-card-img ${edgeClass(c)}`}
                                  />
                                  <span className="mini-card-caption">
                                    <ProxyLabel card={c} />
                                    <span className="mini-card-price">{formatPrice(getCardPrice(c))}</span>
                                  </span>
                                </div>
                              ))}
                              {theyWant.length > 8 && (
                                <div className="mini-card-more" title={`${theyWant.length - 8} more cards`}>+{theyWant.length - 8}</div>
                              )}
                              {theyWant.length === 0 && <span className="no-cards-txt">None</span>}
                            </div>
                          </div>
                          
                          {/* Middle: Arrow */}
                          <div className="match-arrow-center">
                            <ArrowsRightLeftIcon aria-hidden="true" />
                          </div>

                          {/* Right side: You want */}
                          <div className="match-half you-want-half">
                            <span className="match-half-title">
                              Cards you want from them ({formatPrice(youWantValue)})
                            </span>
                            <div className="match-mini-grid">
                              {youWant.slice(0, 8).map((c, i) => (
                                <div key={i} className="mini-card-wrap">
                                  <img 
                                    src={getCardImage(c.card_name, c.set_code)} 
                                    alt={c.card_name} 
                                    title={`${c.card_name} (x${c.quantity}) - ${formatPrice(getCardPrice(c))}`} 
                                    className={`mini-card-img ${edgeClass(c)}`}
                                  />
                                  <span className="mini-card-caption">
                                    <ProxyLabel card={c} />
                                    <span className="mini-card-price">{formatPrice(getCardPrice(c))}</span>
                                  </span>
                                </div>
                              ))}
                              {youWant.length > 8 && (
                                <div className="mini-card-more" title={`${youWant.length - 8} more cards`}>+{youWant.length - 8}</div>
                              )}
                              {youWant.length === 0 && <span className="no-cards-txt">None</span>}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* ACTIVE STEAM INTERACTIVE TRADE SCREEN */
            <div className="arcane-trade-screen">
              {/* Back to matchmaker */}
              <button className="arcane-back-btn" onClick={() => setActivePartner(null)}>
                <ArrowLeftIcon aria-hidden="true" /> Back to Matchmaker
              </button>

              <div className="arcane-trade-header">
                <h2>Trading with <span className="partner-name">{activePartner.username}</span></h2>
                <p>Add cards from the inventories below. A blue edge and a Proxy label mean the card is a copy, not a real one.</p>
              </div>

              {/* Arcane layout split screen */}
              <div className="arcane-split-container">
                {/* Left section: Trade Board & Inventories */}
                <div className="arcane-main-panel">
                  
                  {/* Two-Column Trade Board */}
                  <div className="arcane-trade-slots-board">
                    {/* Left Column: Your Offer */}
                    <div className="arcane-offer-side">
                      <h3>Your Trade Offer</h3>
                      <p className="subtitle">
                        Cards you are giving {offerValue > 0 && <span className="offer-total-txt">• Total: {formatPrice(offerValue)}</span>}
                      </p>
                      {(() => {
                        const offerQtyByName = {};
                        offer.forEach(o => {
                          const name = o.card_name.toLowerCase();
                          offerQtyByName[name] = (offerQtyByName[name] || 0) + o.quantity;
                        });
                        
                        const partnerDemandQtyByName = {};
                        partnerInventory
                          .filter(c => c.list_type === "wishlist" || c.list_type === "tradelist")
                          .forEach(c => {
                            const name = c.card_name.toLowerCase();
                            partnerDemandQtyByName[name] = (partnerDemandQtyByName[name] || 0) + c.quantity;
                          });

                        const warnings = [];
                        for (const name in offerQtyByName) {
                          if (partnerDemandQtyByName[name] && offerQtyByName[name] > partnerDemandQtyByName[name]) {
                            warnings.push(`You are offering ${offerQtyByName[name]}x ${offer.find(o => o.card_name.toLowerCase() === name).card_name}, but they only want ${partnerDemandQtyByName[name]}.`);
                          }
                        }

                        if (warnings.length > 0) {
                          return (
                            <div className="trade-overlap-warning">
                              {warnings.map((msg, idx) => <div key={idx}><ExclamationTriangleIcon aria-hidden="true" /> {msg}</div>)}
                            </div>
                          );
                        }
                        return null;
                      })()}
                      <div className="slots-grid">
                        {renderArcaneSlots(offer, handleRemoveFromOffer, true)}
                      </div>
                    </div>

                    {/* Right Column: Their Offer */}
                    <div className="arcane-offer-side">
                      <h3>{activePartner.username}'s Offer</h3>
                      <p className="subtitle">
                        Cards you are receiving {demandValue > 0 && <span className="demand-total-txt">• Total: {formatPrice(demandValue)}</span>}
                      </p>
                      <div className="slots-grid">
                        {renderArcaneSlots(demand, handleRemoveFromDemand, false)}
                      </div>
                    </div>
                  </div>

                  {/* Center Actions Bar */}
                  <div className="arcane-actions-bar">
                    {/* Trade Balance Summary */}
                    {(offer.length > 0 || demand.length > 0) && (
                      <div className="trade-balance-box">
                        <div className="balance-col">
                          <span className="lbl">Your Offer</span>
                          <span className="val offer-val">{formatPrice(offerValue)}</span>
                        </div>
                        <div className="balance-vs">VS</div>
                        <div className="balance-col">
                          <span className="lbl">{activePartner.username}'s Offer</span>
                          <span className="val demand-val">{formatPrice(demandValue)}</span>
                        </div>
                        <div className="balance-col difference">
                          <span className="lbl">Value Balance</span>
                          {(() => {
                            const diff = demandValue - offerValue;
                            if (Math.abs(diff) < 0.01) {
                              return <span className="val even">Even Trade ($0.00)</span>;
                            } else if (diff > 0) {
                              return <span className="val positive">+{formatPrice(diff)} (In your favor)</span>;
                            } else {
                              return <span className="val negative">-{formatPrice(Math.abs(diff))} (In partner's favor)</span>;
                            }
                          })()}
                        </div>
                      </div>
                    )}
                    {Math.abs(demandValue - offerValue) > 0.01 && (
                      <button 
                        className="arcane-btn secondary compact"
                        onClick={handleAutoFill}
                      >
                        Auto-Fill Deficit
                      </button>
                    )}

                    {tradeMessage && (
                      <div className={`trade-status-message ${tradeMessage.includes("success") ? "success" : tradeMessage.includes("Querying") ? "info" : "error"}`}>
                        {tradeMessage}
                      </div>
                    )}
                    <div className="actions-buttons">
                      <button 
                        className="execute-trade-btn"
                        onClick={handleExecuteTrade}
                        disabled={executingTrade || (offer.length === 0 && demand.length === 0)}
                      >
                        {executingTrade ? "Querying Scryfall Prices..." : "Propose & Execute Trade"}
                      </button>
                      <button 
                        className="cancel-trade-btn"
                        onClick={() => {
                          setOffer([]);
                          setDemand([]);
                          setTradeMessage("");
                        }}
                      >
                        Reset Slots
                      </button>
                    </div>
                  </div>

                  {/* Lower Inventories Bin */}
                  <div className="arcane-inventories-section">
                    <div className="arcane-inventory-tabs">
                      <button 
                        className={`arcane-inv-tab ${activeInventoryTab === "mine_owned" ? "active" : ""}`}
                        onClick={() => setActiveInventoryTab("mine_owned")}
                      >
                        <BriefcaseIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Your Inventory
                      </button>
                      <button 
                        className={`arcane-inv-tab ${activeInventoryTab === "mine_proxy" ? "active" : ""}`}
                        onClick={() => setActiveInventoryTab("mine_proxy")}
                      >
                        <BriefcaseIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Your Proxies
                      </button>
                      <button 
                        className={`arcane-inv-tab ${activeInventoryTab === "partner_owned" ? "active" : ""}`}
                        onClick={() => setActiveInventoryTab("partner_owned")}
                      >
                        <UserIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Their Inventory
                      </button>
                      <button 
                        className={`arcane-inv-tab ${activeInventoryTab === "partner_proxy" ? "active" : ""}`}
                        onClick={() => setActiveInventoryTab("partner_proxy")}
                      >
                        <UserIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Their Proxies
                      </button>
                    </div>

                    <div className="arcane-inventory-pane">
                      <div className="inventory-pane-content">
                        <div className="filter-row">
                          <label className="checkbox-label">
                            {activeInventoryTab.startsWith("mine") ? (
                              <>
                                <input 
                                  type="checkbox" 
                                  checked={filterPartnerWishlist}
                                  onChange={(e) => setFilterPartnerWishlist(e.target.checked)}
                                />
                                <span>Only show cards matching {activePartner.username}'s Wishlist</span>
                              </>
                            ) : (
                              <>
                                <input 
                                  type="checkbox" 
                                  checked={filterMyWishlist}
                                  onChange={(e) => setFilterMyWishlist(e.target.checked)}
                                />
                                <span>Only show cards that match my Wishlist</span>
                              </>
                            )}
                          </label>
                          <div className="inventory-search-wrapper">
                            <MagnifyingGlassIcon className="inventory-search-icon" />
                            <input
                              type="text"
                              value={inventorySearch}
                              onChange={(e) => setInventorySearch(e.target.value)}
                              placeholder="Search by card name..."
                              className="inventory-search-input"
                              aria-label="Search inventory by card name"
                            />
                            {inventorySearch && (
                              <button
                                type="button"
                                className="inventory-search-clear"
                                onClick={() => setInventorySearch("")}
                                aria-label="Clear search"
                              >
                                <XMarkIcon />
                              </button>
                            )}
                          </div>
                          <span className="count-label">{activeDisplayedInventory.length} cards found</span>
                        </div>

                        {activeInventoryTab.startsWith("partner") && loadingPartner ? (
                          <div className="arcane-loader">Loading partner inventory...</div>
                        ) : activeDisplayedInventory.length === 0 ? (
                          <div className="arcane-empty-box py-6">
                            {inventorySearch.trim() && inventorySearchMatchCount > 0 ? (
                              <>
                                {inventorySearchMatchCount} card{inventorySearchMatchCount !== 1 ? "s" : ""} match "{inventorySearch.trim()}" but {inventorySearchMatchCount !== 1 ? "are" : "is"} hidden by the wishlist filter.{" "}
                                <button
                                  type="button"
                                  className="inventory-search-show-all"
                                  onClick={() => activeInventoryTab.startsWith("mine") ? setFilterPartnerWishlist(false) : setFilterMyWishlist(false)}
                                >
                                  Show them
                                </button>
                              </>
                            ) : inventorySearch.trim() ? (
                              <>No cards match "{inventorySearch.trim()}".</>
                            ) : (
                              <>No cards found. Try unchecking the wishlist filter!</>
                            )}
                          </div>
                        ) : (
                          <div className="arcane-inv-grid">
                            {activeDisplayedInventory.map((card) => {
                              const image = getCardImage(card.card_name, card.set_code);
                              const isMine = activeInventoryTab.startsWith("mine");
                              const tradeList = isMine ? offer : demand;
                              const isAdded = tradeList.find(c => c.id === card.id);
                              const currentQty = isAdded ? isAdded.quantity : 0;
                              const remainingQty = card.quantity - currentQty;
                              const cardPrice = getCardPrice(card);

                              return (
                                <button
                                  type="button"
                                  key={card.id}
                                  aria-disabled={remainingQty <= 0}
                                  className={`arcane-inv-card ${remainingQty <= 0 ? "depleted" : ""}`}
                                  onClick={() => remainingQty > 0 && (isMine ? handleAddToOffer(card) : handleAddToDemand(card))}
                                  onMouseEnter={() => setInspectedCard(card)}
                                  onFocus={() => setInspectedCard(card)}
                                >
                                  <span className={`inv-img-wrap ${edgeClass(card)} ${card.is_foil ? "foil-rainbow" : ""}`}>
                                    <img src={image} alt={card.card_name} className="inv-card-img" />
                                    {Boolean(card.is_foil) && <span className="foil-pill">Foil</span>}
                                    {card.set_code && <span className="set-badge">{card.set_code.toUpperCase()}</span>}
                                    {currentQty > 0 && <span className="added-overlay">In Trade: {currentQty}</span>}
                                  </span>
                                  <span className="inv-caption">
                                    <ProxyLabel card={card} />
                                    <span className="inv-quantity-badge">Qty: {card.quantity}</span>
                                    {cardPrice > 0 && <span className="inv-price-badge">{formatPrice(cardPrice)}</span>}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                </div>

                {/* Right section: Selected Card Inspector Sidebar */}
                <div className="arcane-inspector-sidebar">
                  <h3>Card Inspector</h3>
                  {inspectedCard ? (
                    <div className="inspector-card-details">
                      <div className={`inspector-img-wrapper ${edgeClass(inspectedCard)} ${inspectedCard.is_foil ? "foil-rainbow" : ""}`}>
                        <img 
                          src={getCardImage(inspectedCard.card_name, inspectedCard.set_code)} 
                          alt={inspectedCard.card_name} 
                          className="inspector-large-img"
                        />
                      </div>
                      <div className="inspector-details-list">
                        <h4>{inspectedCard.card_name}</h4>
                        <ProxyLabel card={inspectedCard} />
                        {!(user && inspectedCard.user_id === user.id) && (
                          <NeedReasons card={inspectedCard} origins={cardOrigins} />
                        )}
                        {inspectedCard.set_code && (
                          <div className="detail-item">
                            <span className="lbl">Set Printing:</span>
                            <span className="val">{inspectedCard.set_code.toUpperCase()} ({inspectedCard.collector_number || "#?"})</span>
                          </div>
                        )}
                        <div className="detail-item">
                          <span className="lbl">Finish:</span>
                          <span className={`val ${inspectedCard.is_foil ? "is-foil" : ""}`}>
                            {inspectedCard.is_foil ? "Foil Printing" : "Normal Non-Foil"}
                          </span>
                        </div>
                        {/* Price breakdown: Market Low (Red) & Printing Specific (Green) */}
                        {(() => {
                          const printingPrice = getCardPrice(inspectedCard);
                          const marketLow = getMarketLowPrice(inspectedCard);
                          return (
                            <div className="inspector-price-section">
                              <div className="detail-item price-row low-price-row">
                                <span className="lbl"><ChevronDownIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Market Low:</span>
                                <span className="val price-low">{formatPrice(marketLow)}</span>
                              </div>

                              <div className="detail-item price-row printing-price-row">
                                <span className="lbl"><TagIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Printing Specific:</span>
                                <span className="val price-green">{formatPrice(printingPrice)}</span>
                              </div>

                              {inspectedCard.quantity > 1 && (
                                <div className="inspector-total-row">
                                  Total (x{inspectedCard.quantity}): <span className="price-green font-bold">{formatPrice(printingPrice * inspectedCard.quantity)}</span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  ) : (
                    <div className="inspector-placeholder">
                      <div className="placeholder-icon"><MagnifyingGlassIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /></div>
                      <p>Hover or click a card in the grids to inspect details, price rankings, and set printing metadata.</p>
                    </div>
                  )}
                </div>
              </div>

            </div>
          )}

        </div>
      )}

      {/* Confirm removing a traded card from my collection / wishlist */}
      {pendingRemoval && (() => {
        const { trade, item, isGiving } = pendingRemoval;
        const listLabel = isGiving ? "collection" : "wishlist";
        const qtyText = item.quantity > 1 ? `${item.quantity} copies of ` : "";
        const busy = removingTradeItemId === item.id;
        return (
          <div className="trade-confirm-overlay" onClick={() => !busy && setPendingRemoval(null)}>
            <div
              className="trade-confirm-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="trade-confirm-title"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="trade-confirm-header">
                <ExclamationTriangleIcon className="trade-confirm-icon" />
                <h3 id="trade-confirm-title">Remove from your {listLabel}?</h3>
              </div>
              <p>
                This removes {qtyText}<strong>{item.card_name}</strong> from your {listLabel}
                {isGiving ? ` because you're giving it to @${trade.partner_username}.` : ` because you're getting it from @${trade.partner_username}.`}
              </p>
              <p className="trade-confirm-note">
                It won't be removed again when the trade is marked as completed. If the trade is cancelled,
                you'll need to add it back yourself.
              </p>
              <div className="trade-confirm-actions">
                <button
                  type="button"
                  ref={keepCardBtnRef}
                  className="arcane-btn secondary compact"
                  onClick={() => setPendingRemoval(null)}
                  disabled={busy}
                >
                  Keep it
                </button>
                <button
                  type="button"
                  className="arcane-btn compact danger"
                  onClick={handleConfirmRemoval}
                  disabled={busy}
                >
                  <MinusCircleIcon className="trade-btn-icon" />
                  {busy ? "Removing..." : `Remove from ${listLabel}`}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
    </>
  );
}
