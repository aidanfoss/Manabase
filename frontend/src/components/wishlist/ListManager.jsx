import React, { useState, useRef, useEffect } from "react";
import {
  ClipboardDocumentListIcon,
  CheckCircleIcon,
  ArrowPathIcon,
  WrenchScrewdriverIcon,
  PaintBrushIcon,
  SparklesIcon,
  PrinterIcon,
  BoltIcon,
  MagnifyingGlassIcon,
  InboxIcon,
  TagIcon,
  DocumentArrowDownIcon,
  TrashIcon,
  DocumentTextIcon,
  HandRaisedIcon,
  ChevronDownIcon
} from "@heroicons/react/24/solid";
import { Link } from "react-router-dom";

import { useWishlist } from "../../context/WishlistProvider";
import ProxyArtSettings from "../ProxyArtSettings";
import ProxyRows from "./ProxyRows";
import TradeRows from "./TradeRows";

// What each list is for, shown under the list tabs.
const LIST_HELP = {
  proxy_wishlist: "Cards your decks need. A proxy is fine, so these go into your print orders.",
  optional_proxies: "Nice-to-have proxies. Print them when you have room in an order.",
  tradelist: "Cards you want a real copy of. Your playgroup sees these when you trade.",
  proxy_arts: "Custom art for the proxies you print.",
};

const SEARCH_PLACEHOLDER = {
  proxy_wishlist: "Search card to add to Required Proxies...",
  optional_proxies: "Search card to add to Optional Proxies...",
  tradelist: "Search card to add to your Tradelist...",
};

const ProxyDropdown = ({ id, isOpen, toggleOpen, triggerLabel, triggerIcon: TriggerIcon, children, disabled }) => {
  const containerRef = useRef(null);
  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        if (isOpen) toggleOpen(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [containerRef, isOpen, toggleOpen]);

  return (
    <div className="proxy-dropdown-container" ref={containerRef}>
      <button
        className={`proxy-btn proxy-dropdown-trigger ${isOpen ? "active" : ""}`}
        onClick={() => toggleOpen(isOpen ? null : id)}
        disabled={disabled}
        aria-expanded={isOpen}
        aria-haspopup="true"
      >
        <TriggerIcon className="inline-icon" /> {triggerLabel}
        <ChevronDownIcon className={`inline-icon dropdown-chevron-icon ${isOpen ? "open" : ""}`} />
      </button>
      {isOpen && (
        <div className="proxy-dropdown-menu">
          {children}
        </div>
      )}
    </div>
  );
};

export default function ListManager({...props}) {
  let contextWishlist = [];
  let contextOptionalProxies = [];
  let contextTradelist = [];
  try {
    const context = useWishlist();
    if (context) {
      contextWishlist = context.wishlist || [];
      contextOptionalProxies = context.optionalProxies || [];
      contextTradelist = context.tradelist || [];
    }
  } catch (e) {
    // Context not available, fallback to props
  }

  const wishlist = props.wishlist ?? contextWishlist;
  const optionalProxies = props.optionalProxies ?? contextOptionalProxies;
  const tradelist = props.tradelist ?? contextTradelist;
  const isTradelist = props.selectedList === "tradelist";
  const isCardList = isTradelist || props.selectedList === "proxy_wishlist" || props.selectedList === "optional_proxies";
  const activeList = isTradelist ? tradelist : props.selectedList === "optional_proxies" ? optionalProxies : wishlist;
  const cheapCardsList = props.cheapCardsList || [];
  const tradeValue = activeList.reduce((sum, c) => sum + (Number(c.market_price) || 0) * c.quantity, 0);

  const [isOpen, setIsOpen] = useState(null);

  const toggleOpen = (id) => setIsOpen(id);

  const unitCost = props.mpcUnitCost ?? 0.25;
  const copyCount = activeList.reduce((sum, c) => sum + c.quantity, 0);
  const openOrderReview = () => {
    props.setConfirmTargetScope("personal");
    props.setConfirmChecked(false);
    props.setShowConfirmModal(true);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Sub-tabs Selection */}
      <div className="subtabs-segmented">
        <button
          className={`subtab-btn ${props.selectedList === "proxy_wishlist" ? "active" : ""}`}
          onClick={() => props.setSelectedList("proxy_wishlist")}
        >
          <PrinterIcon className="inline-icon" /> Required Proxies
          <span className="subtab-badge">{wishlist.length}</span>
        </button>
        <button
          className={`subtab-btn ${props.selectedList === "optional_proxies" ? "active" : ""}`}
          onClick={() => props.setSelectedList("optional_proxies")}
        >
          <PrinterIcon className="inline-icon" /> Optional Proxies
          <span className="subtab-badge">{optionalProxies.length}</span>
        </button>
        <button
          className={`subtab-btn ${isTradelist ? "active" : ""}`}
          onClick={() => props.setSelectedList("tradelist")}
        >
          <HandRaisedIcon className="inline-icon" /> Tradelist
          <span className="subtab-badge">{tradelist.length}</span>
        </button>
        <button
          className={`subtab-btn ${props.selectedList === "proxy_arts" ? "active" : ""}`}
          onClick={() => props.setSelectedList("proxy_arts")}
        >
          <PaintBrushIcon className="inline-icon" /> Art Selections
          <span className="subtab-badge">{(props.userProxyArts || []).length}</span>
          {props.missingArtsCount > 0 && <span style={{ marginLeft: '4px', background: '#f0968a', color: 'var(--dg-ink)', padding: '1px 5px', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 'bold' }}>{props.missingArtsCount} missing</span>}
        </button>
        <button
          className="subtab-btn"
          onClick={() => {
            props.setDrawerCardName("");
            props.setDrawerCardList(isTradelist ? tradelist : wishlist);
            props.setShowMarketplaceDrawer(true);
          }}
          title="Compare LotusVault local stock, ManaPool cart shipping and TCGPlayer market prices"
        >
          <SparklesIcon className="inline-icon" /> Retail Deals & Live Shipping
        </button>
      </div>

      {LIST_HELP[props.selectedList] && (
        <p className="list-help-text" style={{ margin: "-0.75rem 0 0", color: "var(--dg-muted)", fontSize: "0.9rem" }}>
          {LIST_HELP[props.selectedList]}
        </p>
      )}

      {/* Search bar */}
      {isCardList && (
        <>
          <div className="search-bar-row">
            <div className="search-input-wrapper">
              <span className="search-icon"><MagnifyingGlassIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /></span>
              <input
                type="text"
                value={props.searchQuery}
                onChange={props.handleSearchChange}
                placeholder={SEARCH_PLACEHOLDER[props.selectedList]}
                className="collection-search-input"
              />
              {props.searching && <span className="search-spinner-inline">Searching...</span>}
            </div>

            {props.searchResults.length > 0 && (
              <div className="search-suggestions-overlay">
                {props.searchResults.map((card) => (
                  <div
                    key={card.id}
                    className="suggestion-row"
                    onClick={() => props.addCard(card)}
                  >
                    <span className="name">{card.name}</span>
                    <span className="set">({card.set ? card.set.toUpperCase() : "N/A"})</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="wishlist-summary-bar">
              <div className="stat-cards-row">
                <div className="summary-stat-card">
                  <span className="label">Unique Cards</span>
                  <span className="val">{activeList.length}</span>
                </div>
                <div className="summary-stat-card">
                  <span className="label">Total Quantity</span>
                  <span className="val">
                    {copyCount}
                  </span>
                </div>
                <div className="summary-stat-card">
                  <span className="label">{isTradelist ? "Est. Value" : "Est. Cost"}</span>
                  <span className="val">
                    ${(isTradelist ? tradeValue : copyCount * unitCost).toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="proxy-actions-row">
                <ProxyDropdown
                  id="export"
                  isOpen={isOpen === "export"}
                  toggleOpen={toggleOpen}
                  triggerLabel="Export"
                  triggerIcon={DocumentArrowDownIcon}
                  disabled={activeList.length === 0}
                >
                  <button className="proxy-dropdown-item" onClick={props.handleCopyMoxfield}><ClipboardDocumentListIcon className="dropdown-item-icon" /> <span className="dropdown-item-title">Copy Decklist</span></button>
                  {!isTradelist && (
                    <>
                      <button className="proxy-dropdown-item" onClick={props.handleDownloadMpcCsv}><DocumentArrowDownIcon className="dropdown-item-icon" /> <span className="dropdown-item-title">Download CSV</span></button>
                      <button className="proxy-dropdown-item" onClick={props.handleDownloadMyMpcXml}><WrenchScrewdriverIcon className="dropdown-item-icon" /> <span className="dropdown-item-title">Download XML</span></button>
                    </>
                  )}
                </ProxyDropdown>

                <ProxyDropdown
                  id="actions"
                  isOpen={isOpen === "actions"}
                  toggleOpen={toggleOpen}
                  triggerLabel="Actions"
                  triggerIcon={WrenchScrewdriverIcon}
                >
                  <button className="proxy-dropdown-item" onClick={() => props.setShowImportModal(true)}><InboxIcon className="dropdown-item-icon" /> <span className="dropdown-item-title">Bulk Import</span></button>
                  {!isTradelist && (
                    <>
                      <button className="proxy-dropdown-item" onClick={() => props.setShowPrintMode(true)} disabled={activeList.length === 0}><PrinterIcon className="dropdown-item-icon" /> <span className="dropdown-item-title">Print Sheets</span></button>
                      <button className="proxy-dropdown-item" onClick={props.handleSetAllAnyPrinting} disabled={activeList.length === 0}><ArrowPathIcon className="dropdown-item-icon" /> <span className="dropdown-item-title">Clear Printing Rules</span></button>
                    </>
                  )}
                </ProxyDropdown>

                <ProxyDropdown
                  id="manage"
                  isOpen={isOpen === "manage"}
                  toggleOpen={toggleOpen}
                  triggerLabel="Manage"
                  triggerIcon={TagIcon}
                  disabled={activeList.length === 0}
                >
                  {!isTradelist && (
                    <>
                      <button className="proxy-dropdown-item" style={{ color: "#8fd3a5" }} onClick={openOrderReview}><CheckCircleIcon className="dropdown-item-icon" /> <span className="dropdown-item-title" style={{ color: "#8fd3a5" }}>Confirm Order</span></button>
                      <button className="proxy-dropdown-item" onClick={() => props.setShowCheapModal(true)}><TagIcon className="dropdown-item-icon" /> <span className="dropdown-item-title">Remove Cheap</span></button>
                      <div className="proxy-dropdown-divider" />
                    </>
                  )}
                  <button className="proxy-dropdown-item danger" onClick={props.handleClearAll}><TrashIcon className="dropdown-item-icon" /> <span className="dropdown-item-title danger-text">Clear All</span></button>
                </ProxyDropdown>
              </div>
          </div>

          {/* Retail Provider Toggles Bar */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", background: "var(--dg-panel)", padding: "0.6rem 1rem", borderRadius: "10px", border: "1px solid var(--dg-line)", marginBottom: "0.75rem", flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem 1.25rem", flexWrap: "wrap" }}>
                <span style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--dg-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Retail Providers:
                </span>
                <label style={{ fontSize: "0.85rem", color: "var(--dg-text)", fontWeight: "600", display: "flex", alignItems: "center", gap: "0.4rem", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={props.showLotusColumn}
                    onChange={(e) => props.setShowLotusColumn(e.target.checked)}
                  />
                  <SparklesIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> LotusVault
                </label>
                <label style={{ fontSize: "0.85rem", color: "var(--dg-text)", fontWeight: "600", display: "flex", alignItems: "center", gap: "0.4rem", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={props.showManaPoolColumn}
                    onChange={(e) => props.setShowManaPoolColumn(e.target.checked)}
                  />
                  <BoltIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> ManaPool Market
                </label>
                <label style={{ fontSize: "0.85rem", color: "var(--dg-text)", fontWeight: "600", display: "flex", alignItems: "center", gap: "0.4rem", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={props.showTcgPlayerColumn}
                    onChange={(e) => props.setShowTcgPlayerColumn(e.target.checked)}
                  />
                  <TagIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> TCGPlayer Market
                </label>
              </div>

              {!isTradelist && (
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <button
                  className="proxy-btn"
                  style={{ padding: "0.4rem 0.85rem", fontSize: "0.8rem", fontWeight: "700" }}
                  onClick={props.handleBuyCheapCardsOnManaPool}
                  disabled={wishlist.length === 0 || cheapCardsList.length === 0}
                  title="Send cards under your cheap price limit to a ManaPool cart"
                >
                  <BoltIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Buy Cheap Cards ({cheapCardsList.length})
                </button>

                <button
                  className="proxy-btn"
                  style={{ padding: "0.4rem 0.85rem", fontSize: "0.8rem", fontWeight: "700" }}
                  onClick={props.handleBuyCheapCardsOnTcgPlayer}
                  disabled={wishlist.length === 0 || cheapCardsList.length === 0}
                  title="Send cards under your cheap price limit to TCGPlayer Mass Entry"
                >
                  <TagIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Buy Cheap on TCGPlayer
                </button>

                <button
                  className="proxy-btn"
                  style={{ background: "transparent", borderColor: "rgba(240, 150, 138, 0.5)", color: "#f0968a", padding: "0.4rem 0.85rem", fontSize: "0.8rem" }}
                  onClick={() => props.setShowCheapModal(true)}
                  disabled={wishlist.length === 0}
                >
                  <TrashIcon className="inline-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Purge Cheap Cards
                </button>
              </div>
              )}
            </div>

            {/* Grid cards */}
            {activeList.length === 0 ? (
              <div className="empty-wishlist-box">
                This list is empty. Search cards above to add them.
              </div>
            ) : isTradelist ? (
              <>
                <TradeRows cards={activeList} {...props} />
                <div className="dg dg-order">
                  <p>{copyCount} real {copyCount === 1 ? "card" : "cards"} wanted, worth about ${tradeValue.toFixed(2)}</p>
                  <Link className="dg-btn copy" to="/trade">Find trades</Link>
                </div>
              </>
            ) : (
              <>
                <ProxyRows cards={activeList} {...props} />
                <div className="dg dg-order">
                  <p>{copyCount} {copyCount === 1 ? "proxy" : "proxies"} at ${unitCost.toFixed(2)} each, ${(copyCount * unitCost).toFixed(2)}</p>
                  <button type="button" className="dg-btn copy" onClick={openOrderReview}>Review order</button>
                </div>
              </>
            )}
        </>
      )}

      {props.selectedList === "proxy_arts" && (
        <ProxyArtSettings
          userProxyArts={props.userProxyArts}
          fetchProxyArts={props.fetchProxyArts}
          missingArtsCount={props.missingArtsCount}
          onDownloadMissingArts={props.handleDownloadMissingArtsXml}
        />
      )}
    </div>
  );
}
