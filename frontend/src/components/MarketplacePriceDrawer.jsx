import React, { useState, useEffect } from "react";
import { MagnifyingGlassIcon, SparklesIcon, BoltIcon, LightBulbIcon, XMarkIcon, PhotoIcon, ArrowTopRightOnSquareIcon, TagIcon } from "@heroicons/react/24/solid";



import { api } from "../api/client";
import { generateTcgPlayerMassEntryUrl } from "../utils/WishlistHelpers";

function generateManaPoolCheckoutUrl(items) {
  if (!items || items.length === 0) return "https://manapool.com/add-deck";

  const deckLines = items.map(item => {
    const qty = typeof item === "object" ? (item.quantity || item.qty || item.count || 1) : 1;
    const name = typeof item === "string" ? item : (item.card_name || item.name || item.title || "");
    const set = typeof item === "object" ? (item.set_code || item.setCode || item.set || "") : "";
    const collector = typeof item === "object" ? (item.collector_number || item.collector || "") : "";
    if (set && collector) {
      return `${qty} ${name} [${set.toLowerCase()}] ${collector}`;
    }
    return `${qty} ${name}`;
  }).filter(line => line.trim().length > 0);

  const deckText = deckLines.join("\n");
  const base64Deck = typeof btoa !== "undefined"
    ? btoa(unescape(encodeURIComponent(deckText)))
    : Buffer.from(deckText).toString("base64");

  return `https://manapool.com/add-deck?ref=scm&tap_s=5258590-8677e0&deck=${encodeURIComponent(base64Deck)}&ref_meta=referrer:manabase-bulkBuy`;
}

export default function MarketplacePriceDrawer({ isOpen, onClose, cardName = "", cardList = [] }) {
  const [activeTab, setActiveTab] = useState("lotus"); // "lotus" | "manapool" | "tcgplayer"
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // LotusVault State
  const [lotusResult, setLotusResult] = useState(null);

  // ManaPool State
  const [manaPoolResult, setManaPoolResult] = useState(null);

  // TCGPlayer State: { rows: [{ name, quantity, isFoil, price, url, set }], error }
  const [tcgResult, setTcgResult] = useState(null);

  // Search input state for single card lookup
  const [searchTerm, setSearchTerm] = useState(cardName);

  useEffect(() => {
    if (cardName) setSearchTerm(cardName);
  }, [cardName]);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setLotusResult(null);
      setManaPoolResult(null);
      setTcgResult(null);

      if (cardList && cardList.length > 0) {
        fetchBatchData(cardList);
      } else if (cardName || searchTerm) {
        const query = cardName || searchTerm;
        if (query.trim()) {
          fetchCardData(query.trim());
        } else {
          setLoading(false);
        }
      } else {
        setLoading(false);
      }
    }
  }, [isOpen, cardName, cardList]);

  const fetchCardData = async (name) => {
    if (!name) return;
    setLoading(true);
    setError(null);
    try {
      const [lotus, mana, tcg] = await Promise.all([
        api.searchLotusVault(name).catch(err => ({ cardName: name, totalFound: 0, items: [], inStockCount: 0, error: err.message })),
        api.optimizeManaPool(
          [{ name, quantity: 1, isFoil: false }],
          { model: "lowest_price", destinationCountry: "US" }
        ).catch(err => ({ error: err.message, totals: null })),
        fetchTcgRows([{ name, quantity: 1, isFoil: false }])
      ]);
      setTcgResult(tcg);

      setLotusResult(lotus || { cardName: name, totalFound: 0, items: [], inStockCount: 0 });
      setManaPoolResult(mana || { error: "ManaPool API unavailable", totals: null });
    } catch (err) {
      console.error("Error fetching marketplace prices:", err);
      setLotusResult({ cardName: name, totalFound: 0, items: [], inStockCount: 0, error: err.message });
      setManaPoolResult({ error: "Marketplace price request failed.", totals: null });
    } finally {
      setLoading(false);
    }
  };

  // Never rejects: a TCGPlayer failure shows on its tab only.
  const fetchTcgRows = async (items) => {
    try {
      const prices = await api.batchTcgPlayer(items.map(({ name, isFoil }) => ({ name, isFoil })));
      return {
        rows: items.map(item => {
          const hit = prices?.[item.isFoil ? `${item.name}|foil` : item.name] || {};
          return { ...item, price: hit.price ?? null, url: hit.url || null, set: hit.set || null, finish: hit.finish || null };
        })
      };
    } catch (err) {
      return { rows: [], error: err.message || "TCGPlayer prices unavailable" };
    }
  };

  const extractName = (item) => {
    if (typeof item === "string") return item;
    if (!item) return "";
    return item.card_name || item.name || item.title || "";
  };

  const fetchBatchData = async (list) => {
    if (!list || list.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const names = list.map(extractName).map(n => n.trim()).filter(Boolean);

      const manaItems = list.map(item => ({
        name: extractName(item).trim(),
        quantity: typeof item === "object" ? (item.quantity || item.qty || item.count || 1) : 1,
        isFoil: typeof item === "object" ? Boolean(item.is_foil || item.isFoil || item.finish === "foil") : false
      })).filter(it => Boolean(it.name));

      const [lotusBatch, mana, tcg] = await Promise.all([
        api.batchLotusVault(names).catch(err => ({})),
        api.optimizeManaPool(manaItems, { model: "lowest_price", destinationCountry: "US" }).catch(err => ({ error: err.message, totals: null })),
        fetchTcgRows(manaItems)
      ]);
      setTcgResult(tcg);

      setLotusResult(lotusBatch || {});
      setManaPoolResult(mana || { error: "ManaPool optimization unavailable", totals: null });
    } catch (err) {
      console.error("Error fetching batch marketplace prices:", err);
      setLotusResult({});
      setManaPoolResult({ error: "Batch marketplace optimization failed.", totals: null });
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const isBatchMode = cardList && cardList.length > 0;

  return (
    <div style={overlayStyle} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Marketplace & Shipping Finder" style={drawerStyle} onClick={(e) => e.stopPropagation()}>
        
        {/* Header Bar */}
        <div style={headerStyle}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <span style={{ fontFamily: "var(--font-display)", fontSize: "1.6rem", lineHeight: 1.1, fontWeight: "700", color: "var(--dg-text)" }}>
                Marketplace & Shipping Finder
              </span>
              <span style={badgeStyle}>Live Data</span>
            </div>
            <p style={{ fontSize: "0.8rem", color: "var(--dg-muted)", margin: "0.25rem 0 0 0" }}>
              Compare <strong style={{ color: "var(--dg-text)" }}>LotusVault.com</strong> ($0 Local Pickup), <strong style={{ color: "var(--dg-text)" }}>ManaPool API</strong> (Cart Optimizer) and <strong style={{ color: "var(--dg-text)" }}>TCGPlayer</strong> (Market Price).
            </p>
          </div>
          <button style={closeBtnStyle} onClick={onClose} title="Close drawer" aria-label="Close drawer"><XMarkIcon aria-hidden="true" style={{ width: "24px", height: "24px" }} /></button>
        </div>

        {/* Single Card Search Bar */}
        {!isBatchMode && (
          <div style={searchRowStyle}>
            <input
              type="text"
              style={searchInputStyle}
              aria-label="Card name"
              placeholder="Search card name on LotusVault, ManaPool & TCGPlayer..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && fetchCardData(searchTerm)}
            />
            <button style={searchBtnStyle} onClick={() => fetchCardData(searchTerm)}>
              <MagnifyingGlassIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Search
            </button>
          </div>
        )}

        {/* Tab Navigation */}
        <div style={tabsRowStyle}>
          <button
            onClick={() => setActiveTab("lotus")}
            style={{
              ...tabBtnStyle,
              borderColor: activeTab === "lotus" ? "var(--dg-real)" : "transparent",
              color: activeTab === "lotus" ? "var(--dg-text)" : "var(--dg-muted)",
              background: activeTab === "lotus" ? "var(--dg-panel)" : "transparent"
            }}
          >
            <SparklesIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> LotusVault Local ($0 Shipping)
          </button>
          <button
            onClick={() => setActiveTab("manapool")}
            style={{
              ...tabBtnStyle,
              borderColor: activeTab === "manapool" ? "var(--dg-real)" : "transparent",
              color: activeTab === "manapool" ? "var(--dg-text)" : "var(--dg-muted)",
              background: activeTab === "manapool" ? "var(--dg-panel)" : "transparent"
            }}
          >
            <BoltIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> ManaPool Cart & Shipping
          </button>
          <button
            onClick={() => setActiveTab("tcgplayer")}
            style={{
              ...tabBtnStyle,
              borderColor: activeTab === "tcgplayer" ? "var(--dg-real)" : "transparent",
              color: activeTab === "tcgplayer" ? "var(--dg-text)" : "var(--dg-muted)",
              background: activeTab === "tcgplayer" ? "var(--dg-panel)" : "transparent"
            }}
          >
            <TagIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> TCGPlayer Market
          </button>
        </div>

        {/* Main Content Area */}
        <div style={contentStyle}>
          {loading && (
            <div style={spinnerContainerStyle}>
              <div style={spinnerStyle}></div>
              <p style={{ fontSize: "0.85rem", color: "var(--dg-muted)" }}>Querying live marketplace inventory & calculating shipping...</p>
            </div>
          )}

          {error && !loading && (
            <div style={errorBoxStyle}>{error}</div>
          )}

          {/* TAB 1: LOTUS VAULT */}
          {activeTab === "lotus" && !loading && (
            <div>
              {!isBatchMode && lotusResult && (
                <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                  
                  {/* Summary Card */}
                  <div style={summaryCardStyle}>
                    <div>
                      <div style={summaryLabelStyle}>Cheapest In-Stock</div>
                      <div style={summaryValueStyle}>
                        {typeof lotusResult?.cheapestPrice === "number" ? `$${lotusResult.cheapestPrice.toFixed(2)}` : "Out of Stock"}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={summaryLabelStyle}>Local Pickup (MN Store)</div>
                      <div style={{ fontSize: "0.85rem", fontWeight: "700", color: "#8fd3a5", marginTop: "2px" }}>
                         $0.00 Shipping
                      </div>
                    </div>
                  </div>

                  {/* Listings Grid */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    <div style={sectionTitleStyle}>
                      LotusVault Listings ({lotusResult.totalFound || 0} found, {lotusResult.inStockCount || 0} in stock)
                    </div>

                    {lotusResult.items && lotusResult.items.length > 0 ? (
                      lotusResult.items.map((item, idx) => (
                        <div
                          key={idx}
                          style={{
                            ...itemRowStyle,
                            opacity: item.inStock ? 1 : 0.55,
                            borderColor: item.inStock ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.04)"
                          }}
                        >
                          <div style={{ flex: "1 1 180px", minWidth: 0, display: "flex", alignItems: "center", gap: "0.75rem" }}>
                            {item.image ? (
                              <img src={item.image} alt="" style={thumbnailStyle} />
                            ) : (
                              <div style={noThumbnailStyle}><PhotoIcon aria-hidden="true" style={{ width: "20px", height: "20px", color: "var(--dg-muted)" }} /></div>
                            )}
                            <div>
                              <div style={{ fontWeight: "700", fontSize: "0.9rem", color: "var(--dg-text)", display: "flex", alignItems: "center", gap: "0.5rem" }}>
                                {item.title}
                                {item.isFoil && <span style={foilBadgeStyle}>FOIL</span>}
                              </div>
                              <div style={{ fontSize: "0.75rem", color: "var(--dg-muted)", marginTop: "2px" }}>
                                Status:{" "}
                                {item.inStock ? (
                                  <span style={{ color: "#8fd3a5", fontWeight: "600" }}>In Stock</span>
                                ) : (
                                  <span style={{ color: "#f0968a", fontWeight: "600" }}>Out of Stock</span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "0.75rem" }}>
                            <span style={{ fontSize: "1.1rem", fontWeight: "800", color: "var(--dg-text)" }}>
                              {typeof item?.price === "number" ? `$${item.price.toFixed(2)}` : "--"}
                            </span>
                            {item.link && (
                              <a
                                href={item.link}
                                target="_blank"
                                rel="noreferrer"
                                style={buyBtnStyle}
                              >
                                View / Buy <ArrowTopRightOnSquareIcon aria-hidden="true" style={{ width: "1.1em", height: "1.1em", verticalAlign: "-0.15em" }} />
                              </a>
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <p style={{ color: "var(--dg-muted)", fontSize: "0.85rem", textAlign: "center", padding: "2rem 0" }}>
                        No LotusVault listings found for "{searchTerm}".
                      </p>
                    )}
                  </div>
                </div>
              )}

              {isBatchMode && lotusResult && (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div style={infoBannerStyle}>
                    Checking LotusVault inventory for <strong>{cardList.length} cards</strong>...
                  </div>
                  {Object.entries(lotusResult).map(([cardNameKey, data], idx) => (
                    <div key={idx} style={itemRowStyle}>
                      <div>
                        <div style={{ fontWeight: "700", fontSize: "0.9rem", color: "var(--dg-text)" }}>{cardNameKey}</div>
                        <div style={{ fontSize: "0.75rem", color: "var(--dg-muted)" }}>
                          {data.inStockCount > 0 ? (
                            <span style={{ color: "#8fd3a5", fontWeight: "600" }}>{data.inStockCount} in stock</span>
                          ) : (
                            <span style={{ color: "#f0968a", fontWeight: "600" }}>Out of stock</span>
                          )}
                        </div>
                      </div>
                      <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "0.75rem" }}>
                        <span style={{ fontSize: "1rem", fontWeight: "800", color: "#8fd3a5" }}>
                          {typeof data?.cheapestPrice === "number" ? `$${data.cheapestPrice.toFixed(2)}` : "N/A"}
                        </span>
                        {data.cheapestItem?.link && (
                          <a href={data.cheapestItem.link} target="_blank" rel="noreferrer" style={buyBtnStyle}>
                            Buy <ArrowTopRightOnSquareIcon aria-hidden="true" style={{ width: "1.1em", height: "1.1em", verticalAlign: "-0.15em" }} />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MANAPOOL */}
          {activeTab === "manapool" && !loading && (
            <div>
              {manaPoolResult && manaPoolResult.success ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                  
                  {/* Total Cost Box */}
                  <div style={manaPoolCardStyle}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--dg-line)", paddingBottom: "0.75rem" }}>
                      <div>
                        <div style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--dg-text)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                          ManaPool Optimized Cart
                        </div>
                        <div style={{ fontSize: "1.75rem", fontWeight: "900", color: "var(--dg-text)", marginTop: "2px" }}>
                          ${manaPoolResult.total} <span style={{ fontSize: "0.8rem", color: "var(--dg-muted)", fontWeight: "normal" }}>USD total</span>
                        </div>
                      </div>
                      <div style={packageBadgeStyle}>
                         {manaPoolResult.sellerCount} {manaPoolResult.sellerCount === 1 ? "Package" : "Packages"}
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.5rem", textAlign: "center" }}>
                      <div style={subMetricStyle}>
                        <div style={subMetricLabelStyle}>Items Subtotal</div>
                        <div style={subMetricValueStyle}>${manaPoolResult.subtotal}</div>
                      </div>
                      <div style={{ ...subMetricStyle, background: "rgba(143, 211, 165, 0.12)", borderColor: "rgba(143, 211, 165, 0.3)" }}>
                        <div style={{ ...subMetricLabelStyle, color: "#8fd3a5" }}>Live Shipping</div>
                        <div style={{ ...subMetricValueStyle, color: "#8fd3a5" }}>${manaPoolResult.shipping}</div>
                      </div>
                      <div style={subMetricStyle}>
                        <div style={subMetricLabelStyle}>Platform Fee</div>
                        <div style={subMetricValueStyle}>${manaPoolResult.fees}</div>
                      </div>
                    </div>

                    <a
                      href={generateManaPoolCheckoutUrl(isBatchMode ? cardList : [{ name: searchTerm, quantity: 1 }])}
                      target="_blank"
                      rel="noreferrer"
                      style={manaPoolCheckoutBtnStyle}
                    >
                      Build & Checkout Cart on ManaPool <ArrowTopRightOnSquareIcon aria-hidden="true" style={{ width: "1.1em", height: "1.1em", verticalAlign: "-0.15em" }} />
                    </a>
                  </div>

                  {/* Information Box */}
                  <div style={infoBannerStyle}>
                    <p style={{ fontWeight: "700", color: "var(--dg-text)", margin: "0 0 0.25rem 0" }}><LightBulbIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> How ManaPool Cart Optimization Works:</p>
                    <ul style={{ margin: 0, paddingLeft: "1.25rem", color: "var(--dg-muted)", fontSize: "0.8rem", lineHeight: "1.4" }}>
                      <li>Uses live market optimization algorithms across ManaPool sellers.</li>
                      <li>Minimizes total price by balancing item costs against package shipping thresholds.</li>
                      <li>Computes live shipping costs and package breakdown before checkout.</li>
                    </ul>
                  </div>

                </div>
              ) : (
                <div style={errorBoxStyle}>
                  {manaPoolResult?.error || "No cart optimization available for this request."}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: TCGPLAYER */}
          {activeTab === "tcgplayer" && !loading && tcgResult && (() => {
            if (tcgResult.error) return <div style={errorBoxStyle}>{tcgResult.error}</div>;
            const priced = tcgResult.rows.filter(r => r.price !== null);
            const total = priced.reduce((sum, r) => sum + r.price * r.quantity, 0);
            const unpriced = tcgResult.rows.length - priced.length;
            const singleUrl = tcgResult.rows[0]?.url;
            const checkoutUrl = isBatchMode || !singleUrl ? generateTcgPlayerMassEntryUrl(tcgResult.rows) : singleUrl;

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                <div style={manaPoolCardStyle}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--dg-line)", paddingBottom: "0.75rem" }}>
                    <div>
                      <div style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--dg-text)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        {isBatchMode ? "TCGPlayer Market Total" : "TCGPlayer Market Price"}
                      </div>
                      <div style={{ fontSize: "1.75rem", fontWeight: "900", color: "var(--dg-text)", marginTop: "2px" }}>
                        {priced.length > 0 ? `$${total.toFixed(2)}` : "No Price"} <span style={{ fontSize: "0.8rem", color: "var(--dg-muted)", fontWeight: "normal" }}>USD before shipping</span>
                      </div>
                    </div>
                    {unpriced > 0 && <div style={packageBadgeStyle}>{unpriced} without a price</div>}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", maxHeight: "40vh", overflowY: "auto" }}>
                    {tcgResult.rows.map(row => (
                      <div key={`${row.name}|${row.isFoil}`} style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", fontSize: "0.85rem" }}>
                        <span style={{ color: "var(--dg-text)", minWidth: 0, overflowWrap: "anywhere" }}>
                          {row.quantity > 1 ? `${row.quantity}x ` : ""}
                          {row.url ? <a href={row.url} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>{row.name}</a> : row.name}
                          {row.set && <span style={{ color: "var(--dg-muted)" }}> ({row.set.toUpperCase()}{row.finish && row.finish !== "nonfoil" ? `, ${row.finish}` : ""})</span>}
                        </span>
                        <strong style={{ color: row.price !== null ? "#8fd3a5" : "#f0968a", whiteSpace: "nowrap" }}>
                          {row.price !== null ? `$${row.price.toFixed(2)}` : "No price"}
                        </strong>
                      </div>
                    ))}
                  </div>

                  <a href={checkoutUrl} target="_blank" rel="noopener noreferrer" style={manaPoolCheckoutBtnStyle}>
                    {isBatchMode ? "Add All to TCGPlayer Cart (Mass Entry)" : "View Listings on TCGPlayer"} <ArrowTopRightOnSquareIcon aria-hidden="true" style={{ width: "1.1em", height: "1.1em", verticalAlign: "-0.15em" }} />
                  </a>
                </div>

                <div style={infoBannerStyle}>
                  <p style={{ fontWeight: "700", color: "var(--dg-text)", margin: "0 0 0.25rem 0" }}><LightBulbIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> About TCGPlayer Prices:</p>
                  <ul style={{ margin: 0, paddingLeft: "1.25rem", color: "var(--dg-muted)", fontSize: "0.8rem", lineHeight: "1.4" }}>
                    <li>Shows the TCGPlayer market price of each card's cheapest printing, updated daily.</li>
                    <li>Live listings can be lower or higher; shipping depends on the sellers you buy from.</li>
                    <li>Mass Entry fills a TCGPlayer cart with every card so you can optimize there.</li>
                  </ul>
                </div>
              </div>
            );
          })()}

        </div>

        {/* Footer */}
        <div style={footerStyle}>
          <span>Manabase Retail & Shipping Aggregator</span>
          <button style={closeFooterBtnStyle} onClick={onClose}>Close</button>
        </div>

      </div>
    </div>
  );
}

// --- Inline Styles for Perfect Scoped Aesthetics ---
const overlayStyle = {
  position: "fixed",
  inset: 0,
  zIndex: 9999,
  display: "flex",
  justifyContent: "flex-end",
  background: "rgba(15, 9, 13, 0.82)"
};

const drawerStyle = {
  width: "100%",
  maxWidth: "600px",
  height: "100%",
  background: "var(--dg-ink)",
  color: "var(--dg-text)",
  display: "flex",
  flexDirection: "column",
  borderLeft: "1px solid var(--dg-line)"
};

const headerStyle = {
  padding: "1.25rem 1.5rem",
  borderBottom: "1px solid var(--dg-line)",
  background: "var(--dg-panel)",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start"
};

const badgeStyle = {
  whiteSpace: "nowrap",
  fontSize: "0.7rem",
  fontWeight: "700",
  padding: "2px 8px",
  borderRadius: "12px",
  background: "rgba(143, 211, 165, 0.15)",
  color: "#8fd3a5",
  border: "1px solid rgba(143, 211, 165, 0.3)"
};

const closeBtnStyle = {
  background: "transparent",
  border: "none",
  color: "var(--dg-muted)",
  fontSize: "1.25rem",
  cursor: "pointer",
  flex: "none",
  width: "44px",
  height: "44px",
  display: "grid",
  placeItems: "center",
  padding: 0,
  borderRadius: "6px",
  transition: "all 0.2s"
};

const searchRowStyle = {
  padding: "1rem 1.5rem",
  borderBottom: "1px solid var(--dg-line)",
  background: "var(--dg-panel)",
  display: "flex",
  gap: "0.5rem"
};

const searchInputStyle = {
  flex: 1,
  background: "var(--dg-field)",
  border: "1px solid var(--dg-line)",
  borderRadius: "8px",
  padding: "0.6rem 0.85rem",
  fontSize: "0.85rem",
  color: "var(--dg-text)",
  minWidth: 0
};

const searchBtnStyle = {
  background: "var(--dg-real)",
  color: "var(--dg-ink)",
  border: "none",
  borderRadius: "8px",
  padding: "0.6rem 1rem",
  fontSize: "0.85rem",
  fontWeight: "600",
  cursor: "pointer"
};

const tabsRowStyle = {
  display: "flex",
  borderBottom: "1px solid var(--dg-line)",
  background: "var(--dg-field)"
};

const tabBtnStyle = {
  flex: 1,
  padding: "0.85rem 1rem",
  fontSize: "0.85rem",
  fontWeight: "700",
  border: "none",
  borderBottom: "2px solid transparent",
  cursor: "pointer",
  transition: "all 0.2s"
};

const contentStyle = {
  flex: 1,
  overflowY: "auto",
  padding: "1.5rem"
};

const spinnerContainerStyle = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  padding: "4rem 0"
};

const spinnerStyle = {
  width: "32px",
  height: "32px",
  border: "3px solid var(--dg-real)",
  borderTopColor: "transparent",
  borderRadius: "50%",
  animation: "spin 1s linear infinite",
  marginBottom: "1rem"
};

const errorBoxStyle = {
  padding: "1rem",
  background: "rgba(217, 96, 79, 0.15)",
  border: "1px solid rgba(217, 96, 79, 0.3)",
  borderRadius: "8px",
  color: "#f0968a",
  fontSize: "0.85rem"
};

const summaryCardStyle = {
  padding: "1.25rem",
  background: "var(--dg-panel)",
  border: "1px solid var(--dg-line)",
  borderRadius: "12px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center"
};

const summaryLabelStyle = {
  fontSize: "0.7rem",
  color: "var(--dg-muted)",
  fontWeight: "700",
  textTransform: "uppercase",
  letterSpacing: "0.05em"
};

const summaryValueStyle = {
  fontSize: "1.5rem",
  fontWeight: "900",
  color: "#8fd3a5",
  marginTop: "2px"
};

const sectionTitleStyle = {
  fontSize: "0.75rem",
  fontWeight: "700",
  color: "var(--dg-muted)",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  margin: "0.5rem 0"
};

const itemRowStyle = {
  flexWrap: "wrap",
  gap: "0.75rem",
  padding: "0.85rem 1rem",
  background: "var(--dg-panel)",
  border: "1px solid var(--dg-line)",
  borderRadius: "10px",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  transition: "all 0.2s"
};

const thumbnailStyle = {
  flex: "none",
  width: "36px",
  height: "50px",
  objectFit: "cover",
  borderRadius: "4px"
};

const noThumbnailStyle = {
  flex: "none",
  width: "36px",
  height: "50px",
  background: "var(--dg-field)",
  borderRadius: "4px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "1.25rem"
};

const foilBadgeStyle = {
  fontSize: "0.65rem",
  fontWeight: "700",
  padding: "1px 5px",
  background: "rgba(243, 178, 62, 0.2)",
  color: "var(--dg-gold)",
  border: "1px solid rgba(243, 178, 62, 0.3)",
  borderRadius: "4px"
};

const buyBtnStyle = {
  whiteSpace: "nowrap",
  padding: "0.4rem 0.85rem",
  border: "1px solid #f0a078",
  background: "transparent",
  color: "var(--dg-text)",
  fontSize: "0.75rem",
  fontWeight: "700",
  borderRadius: "6px",
  textDecoration: "none",
  display: "inline-block",
  transition: "all 0.2s"
};

const infoBannerStyle = {
  padding: "0.85rem 1rem",
  background: "var(--dg-panel)",
  border: "1px solid var(--dg-line)",
  borderRadius: "8px",
  fontSize: "0.8rem",
  color: "#d6cbd2"
};

const manaPoolCardStyle = {
  padding: "1.5rem",
  background: "var(--dg-panel)",
  border: "1px solid var(--dg-line)",
  borderRadius: "12px",
  display: "flex",
  flexDirection: "column",
  gap: "1rem"
};

const packageBadgeStyle = {
  padding: "0.35rem 0.75rem",
  background: "var(--dg-panel-raised)",
  color: "var(--dg-text)",
  border: "1px solid var(--dg-line)",
  borderRadius: "8px",
  fontSize: "0.75rem",
  fontWeight: "700"
};

const subMetricStyle = {
  padding: "0.6rem 0.5rem",
  background: "var(--dg-field)",
  border: "1px solid var(--dg-line)",
  borderRadius: "8px"
};

const subMetricLabelStyle = {
  fontSize: "0.65rem",
  color: "var(--dg-muted)",
  fontWeight: "700"
};

const subMetricValueStyle = {
  fontSize: "1rem",
  fontWeight: "800",
  color: "var(--dg-text)",
  marginTop: "2px"
};

const manaPoolCheckoutBtnStyle = {
  padding: "0.75rem",
  background: "var(--dg-real)",
  color: "var(--dg-ink)",
  fontSize: "0.85rem",
  fontWeight: "700",
  borderRadius: "8px",
  textAlign: "center",
  textDecoration: "none",
  display: "block"
};

const footerStyle = {
  padding: "1rem 1.5rem",
  borderTop: "1px solid var(--dg-line)",
  background: "var(--dg-field)",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  fontSize: "0.75rem",
  color: "var(--dg-muted)"
};

const closeFooterBtnStyle = {
  background: "var(--dg-panel)",
  color: "#d6cbd2",
  border: "none",
  padding: "0.4rem 0.85rem",
  borderRadius: "6px",
  fontSize: "0.75rem",
  fontWeight: "600",
  cursor: "pointer"
};
