import React, { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ArrowPathIcon,
  PlusIcon,
  ArchiveBoxIcon,
  Cog6ToothIcon,
  ArrowUturnLeftIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  QueueListIcon,
  ArrowTopRightOnSquareIcon,
  MagnifyingGlassIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  XMarkIcon,
  Square2StackIcon
} from "@heroicons/react/24/solid";

import { api } from "../api/client";
import DeckImporter from "./DeckImporter";
import "../styles/deck-hub.css";

// Helper to format relative time
function formatRelativeTime(dateString) {
  if (!dateString) return "Never";
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now - date) / 1000);

  if (diffInSeconds < 60) return "Just now";
  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 30) return `${diffInDays}d ago`;
  return date.toLocaleDateString();
}

export default function DecksHub() {
  const [decks, setDecks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Commander Card Metadata Cache (Scryfall art_crop, images, color_identity, mana_cost)
  const [commanderCache, setCommanderCache] = useState({});

  // Floating Card Hover Preview
  const [hoveredPreviewCard, setHoveredPreviewCard] = useState(null);

  // State to manage importer view
  const [showImporter, setShowImporter] = useState(false);
  const [importerDeck, setImporterDeck] = useState(null);
  const [showArchived, setShowArchived] = useState(false);

  // State for syncing
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingId, setSyncingId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [popupStats, setPopupStats] = useState(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState("all"); // 'all', 'moxfield', 'archidekt'
  const [statusFilter, setStatusFilter] = useState("all"); // 'all', 'active', 'disabled'
  const [colorFilter, setColorFilter] = useState("all"); // 'all', 'W', 'U', 'B', 'R', 'G', 'C'

  const loadDecks = async () => {
    setLoading(true);
    try {
      const [archidektDecks, moxfieldDecks] = await Promise.all([
        api.getSavedArchidektDecks().catch(() => []),
        api.getSavedMoxfieldDecks().catch(() => [])
      ]);
      const combined = [...(archidektDecks || []), ...(moxfieldDecks || [])];
      combined.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
      setDecks(combined);

      // Extract unique commander names to batch fetch high-res artwork and metadata
      const commanderNames = new Set();
      combined.forEach(d => {
        if (d.commander) {
          commanderNames.add(d.commander);
        }
      });

      if (commanderNames.size > 0) {
        try {
          const namesList = Array.from(commanderNames);
          const metaBatch = await api.getCardDetailsBatch(namesList);
          setCommanderCache(prev => ({ ...prev, ...metaBatch }));

          // For any commander missing from batch, try searching individual cards
          for (const name of namesList) {
            if (!metaBatch[name]) {
              api.getCardSearch(name).then(results => {
                if (results && results.length > 0) {
                  setCommanderCache(prev => ({ ...prev, [name]: results[0] }));
                }
              }).catch(() => {});
            }
          }
        } catch (e) {
          console.warn("Could not batch load commander art:", e);
        }
      }
    } catch (err) {
      setError(err.message || "Failed to load saved decks");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!showImporter) {
      loadDecks();
    }
  }, [showImporter]);

  const handleOpenImporter = (deck = null) => {
    setImporterDeck(deck);
    setShowImporter(true);
  };

  const handleCloseImporter = () => {
    setShowImporter(false);
    setImporterDeck(null);
    loadDecks();
  };

  const handleQuickResync = async (deck) => {
    setSyncingId(deck.deck_id);
    setPopupStats(null);
    try {
      const isMoxfield = deck.source === "moxfield";
      const syncOpts = {
        exclude_sideboard: deck.exclude_sideboard !== undefined ? !!deck.exclude_sideboard : true,
        exclude_maybeboard: deck.exclude_maybeboard !== undefined ? !!deck.exclude_maybeboard : true,
        exclude_side_and_maybeboards: deck.exclude_side_and_maybeboards !== undefined ? !!deck.exclude_side_and_maybeboards : true
      };
      const res = isMoxfield
        ? await api.syncMoxfieldDeck(deck.deck_id, undefined, syncOpts)
        : await api.syncArchidektDeck(deck.deck_id, undefined, syncOpts);

      setPopupStats({
        title: "Sync Complete",
        message: `Successfully synced ${isMoxfield ? 'Moxfield' : 'Archidekt'} deck: ${deck.deck_name}`,
        stats: res.stats
      });
      loadDecks();
    } catch (err) {
      setPopupStats({
        title: "Sync Failed",
        message: err.message || `Failed to sync deck ${deck.deck_name}`,
        error: true
      });
    } finally {
      setSyncingId(null);
      setTimeout(() => setPopupStats(null), 10000);
    }
  };

  const handleResyncAll = async () => {
    if (decks.length === 0) return;

    const disabledDecks = decks.filter(d => d.status === 'disabled');
    let includeDisabled = false;
    if (disabledDecks.length > 0) {
      includeDisabled = window.confirm(
        `${disabledDecks.length} deck(s) are currently disabled (their cards were removed when you cleared your proxy list).\n\nClick OK to re-enable and resync them now, or Cancel to skip disabled decks.`
      );
    }

    const decksToSync = decks.filter(d => d.status !== 'disabled' || includeDisabled);
    if (decksToSync.length === 0) {
      setPopupStats({
        title: "Nothing to Sync",
        message: "All decks are disabled. Re-enable them by resyncing individually, or clear your proxy list and try again.",
        error: false
      });
      setTimeout(() => setPopupStats(null), 8000);
      return;
    }

    setSyncingAll(true);
    setPopupStats(null);

    let totalStats = { added: 0, removed: 0, ignored: 0 };
    let successCount = 0;

    try {
      for (const deck of decksToSync) {
        setSyncingId(deck.deck_id);
        const syncOpts = {
          exclude_sideboard: deck.exclude_sideboard !== undefined ? !!deck.exclude_sideboard : true,
          exclude_maybeboard: deck.exclude_maybeboard !== undefined ? !!deck.exclude_maybeboard : true,
          exclude_side_and_maybeboards: deck.exclude_side_and_maybeboards !== undefined ? !!deck.exclude_side_and_maybeboards : true
        };
        const res = deck.source === "moxfield"
          ? await api.syncMoxfieldDeck(deck.deck_id, undefined, syncOpts)
          : await api.syncArchidektDeck(deck.deck_id, undefined, syncOpts);

        if (res.stats) {
          totalStats.added += (res.stats.added || 0);
          totalStats.removed += (res.stats.removed || 0);
          totalStats.ignored += (res.stats.ignored || 0);
        }
        successCount++;
      }

      const skippedCount = decks.length - decksToSync.length;
      setPopupStats({
        title: "Resync All Complete",
        message: `Successfully synced ${successCount} deck(s).${skippedCount > 0 ? ` (${skippedCount} disabled deck(s) skipped)` : ""}`,
        stats: totalStats
      });
      loadDecks();
    } catch (err) {
      setPopupStats({
        title: "Resync All Failed",
        message: err.message || "An error occurred during bulk sync.",
        error: true
      });
    } finally {
      setSyncingAll(false);
      setSyncingId(null);
      setTimeout(() => setPopupStats(null), 10000);
    }
  };

  const handleRefreshLists = async () => {
    if (decks.length === 0) return;

    const confirmed = window.confirm(
      `This will clear all tradelist and wishlist cards that came from your synced decks (Archidekt & Moxfield), then re-add them fresh.\n\nManually-added cards will NOT be affected.\n\nProceed?`
    );
    if (!confirmed) return;

    setRefreshing(true);
    setPopupStats(null);
    try {
      const [archidektRes, moxfieldRes] = await Promise.all([
        api.refreshArchidektLists().catch(() => ({ stats: { added: 0, removed: 0, ignored: 0 } })),
        api.refreshMoxfieldLists().catch(() => ({ stats: { added: 0, removed: 0, ignored: 0 } }))
      ]);

      const added = (archidektRes.stats?.added || 0) + (moxfieldRes.stats?.added || 0);
      const removed = (archidektRes.stats?.removed || 0) + (moxfieldRes.stats?.removed || 0);
      const ignored = (archidektRes.stats?.ignored || 0) + (moxfieldRes.stats?.ignored || 0);

      setPopupStats({
        title: "Refresh Complete",
        message: "Tradelist and wishlist have been refreshed from your decks.",
        stats: { added, removed, ignored }
      });
      loadDecks();
    } catch (err) {
      setPopupStats({
        title: "Refresh Failed",
        message: err.message || "An error occurred while refreshing.",
        error: true
      });
    } finally {
      setRefreshing(false);
      setTimeout(() => setPopupStats(null), 12000);
    }
  };

  // Filter Decks
  const visibleDecks = useMemo(() => {
    return decks.filter(deck => {
      // Archive check
      if (deck.status === 'archived') return false;

      // Platform check
      if (platformFilter !== 'all' && deck.source !== platformFilter) return false;

      // Status check
      if (statusFilter === 'active' && deck.status === 'disabled') return false;
      if (statusFilter === 'disabled' && deck.status !== 'disabled') return false;

      // Search query check (name, commander, deck id)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = (deck.deck_name || "").toLowerCase().includes(q);
        const matchesComm = (deck.commander || "").toLowerCase().includes(q);
        const matchesId = String(deck.deck_id || "").toLowerCase().includes(q);
        if (!matchesName && !matchesComm && !matchesId) return false;
      }

      // Color Identity check
      if (colorFilter !== 'all') {
        const commMeta = deck.commander ? commanderCache[deck.commander] : null;
        const colorId = commMeta?.color_identity || [];
        if (colorFilter === 'C') {
          if (colorId.length > 0) return false;
        } else {
          if (!colorId.includes(colorFilter)) return false;
        }
      }

      return true;
    });
  }, [decks, platformFilter, statusFilter, searchQuery, colorFilter, commanderCache]);

  const archivedDecks = useMemo(() => {
    return decks.filter(d => d.status === 'archived');
  }, [decks]);

  // Aggregate stats
  const totalCardsCount = useMemo(() => {
    return decks.reduce((sum, d) => {
      const cardList = typeof d.cards === 'string' ? JSON.parse(d.cards || "[]") : (d.cards || []);
      return sum + (cardList.length || d.items?.length || 0);
    }, 0);
  }, [decks]);

  const totalDemandsCount = useMemo(() => {
    return decks.reduce((sum, d) => {
      const items = d.items || [];
      const requested = items.filter(i => i.list_type === "wishlist" || i.list_type === "tradelist");
      return sum + requested.reduce((s, i) => s + (i.quantity || 1), 0);
    }, 0);
  }, [decks]);

  const activeCommandersCount = useMemo(() => {
    return decks.filter(d => d.commander && d.status !== 'archived').length;
  }, [decks]);

  if (showImporter) {
    return <DeckImporter initialDeck={importerDeck} onBack={handleCloseImporter} />;
  }

  return (
    <div className="deck-hub">
      <header className="dg proxy-hero">
        <div className="proxy-hero-inner deck-hub-header">
          <div>
            <h1>Your decks</h1>
            <p>Open a deck to see its cards. Sync with Moxfield or Archidekt to keep it up to date.</p>
          </div>

          <div className="deck-hub-actions">
            <button
              type="button"
              onClick={() => handleOpenImporter()}
              disabled={syncingAll || syncingId !== null}
              className="dg-btn solid"
            >
              <PlusIcon className="deck-btn-icon" />
              <span>Import New Deck</span>
            </button>

            {decks.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleResyncAll}
                  disabled={syncingAll || syncingId !== null || refreshing}
                  className="dg-btn"
                  title="Sync all active decks with remote platforms"
                >
                  <ArrowPathIcon className={`deck-btn-icon ${syncingAll ? "icon-spin" : ""}`} />
                  <span>{syncingAll ? "Syncing Decks..." : "Resync All"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleRefreshLists}
                  disabled={syncingAll || syncingId !== null || refreshing}
                  className="dg-btn"
                  title="Clears tradelist and wishlist cards from your decks, then re-adds them fresh."
                >
                  <ArrowUturnLeftIcon className={`deck-btn-icon ${refreshing ? "icon-spin" : ""}`} />
                  <span>{refreshing ? "Refreshing..." : "Refresh Lists"}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="deck-hub-body">
        {/* Sync result */}
        {popupStats && (
          <div className={`deck-sync-alert ${popupStats.error ? 'error' : 'success'}`} role="status">
            <div>
              <div className="deck-sync-alert-header">
                {popupStats.error ? <ExclamationTriangleIcon /> : <CheckCircleIcon />}
                <h2>{popupStats.title}</h2>
              </div>
              <p className="deck-sync-alert-msg">{popupStats.message}</p>

              {popupStats.stats && (
                <div className="deck-sync-stats">
                  <span className="added">Added / Updated: <strong>+{popupStats.stats.added}</strong></span>
                  <span className="removed">Removed: <strong>-{popupStats.stats.removed}</strong></span>
                  <span>Ignored: <strong>{popupStats.stats.ignored}</strong></span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPopupStats(null)}
              className="deck-alert-close-btn"
              title="Dismiss notification"
            >
              <XMarkIcon />
            </button>
          </div>
        )}

        {/* Totals */}
        {decks.length > 0 && (
          <div className="deck-hub-summary-bar">
            <div>
              <div className="deck-stat-val">{decks.length}</div>
              <div className="deck-stat-lbl">Synced decks</div>
            </div>
            <div>
              <div className="deck-stat-val">{activeCommandersCount}</div>
              <div className="deck-stat-lbl">Commanders</div>
            </div>
            <div>
              <div className="deck-stat-val">{totalCardsCount > 0 ? totalCardsCount : decks.length * 100}</div>
              <div className="deck-stat-lbl">Cards in synced decks</div>
            </div>
            <div>
              <div className="deck-stat-val">{totalDemandsCount}</div>
              <div className="deck-stat-lbl">On tradelist or wishlist</div>
            </div>
          </div>
        )}

        {/* Search and filters */}
        {decks.length > 0 && (
          <div className="deck-hub-filter-bar">
            <div className="deck-search-box">
              <MagnifyingGlassIcon className="deck-search-icon" />
              <input
                type="text"
                aria-label="Filter decks"
                placeholder="Filter by deck name, commander, or ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="deck-search-input"
              />
            </div>

            <div className="deck-filter-pills">
              {[['all', 'All Platforms'], ['moxfield', 'Moxfield'], ['archidekt', 'Archidekt']].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={platformFilter === value}
                  className={`deck-filter-pill ${platformFilter === value ? 'active' : ''}`}
                  onClick={() => setPlatformFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="deck-filter-pills">
              <span className="deck-filter-label">Color:</span>
              {['all', 'W', 'U', 'B', 'R', 'G'].map(c => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={colorFilter === c}
                  className={`deck-filter-pill color ${colorFilter === c ? 'active' : ''}`}
                  onClick={() => setColorFilter(colorFilter === c ? 'all' : c)}
                  title={`Filter by ${c === 'all' ? 'All Colors' : c}`}
                >
                  {c === 'all' ? 'Any' : c}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Decks */}
        {loading ? (
          <div className="deck-hub-message" role="status">
            <ArrowPathIcon className="icon-spin" />
            <p>Loading your decks...</p>
          </div>
        ) : error ? (
          <div className="deck-hub-message error" role="alert">
            <ExclamationTriangleIcon />
            <p>{error}</p>
          </div>
        ) : decks.length === 0 ? (
          <div className="deck-hub-message">
            <h2>No decks synced yet</h2>
            <p>
              Import a deck from Archidekt or Moxfield to see its cards here and keep your collection, wishlist and tradelist in step with it.
            </p>
            <button type="button" onClick={() => handleOpenImporter()} className="deck-btn primary">
              <PlusIcon className="deck-btn-icon" />
              <span>Import Your First Deck</span>
            </button>
          </div>
        ) : visibleDecks.length === 0 ? (
          <div className="deck-hub-message">
            <h2>No decks match your filter</h2>
            <p>Try clearing your search query or color filters.</p>
            <button
              type="button"
              onClick={() => { setSearchQuery(""); setPlatformFilter("all"); setStatusFilter("all"); setColorFilter("all"); }}
              className="deck-btn"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="deck-hub-grid">
            {visibleDecks.map(deck => (
              <DeckCardItem
                key={deck.id}
                deck={deck}
                commanderMeta={deck.commander ? commanderCache[deck.commander] : null}
                syncing={syncingAll || syncingId === deck.deck_id}
                onQuickSync={() => handleQuickResync(deck)}
                onOpenImporter={() => handleOpenImporter(deck)}
                onHoverCard={setHoveredPreviewCard}
              />
            ))}
          </div>
        )}

        {/* Archived decks */}
        {archivedDecks.length > 0 && (
          <div className="deck-hub-archived">
            <button
              type="button"
              aria-expanded={showArchived}
              onClick={() => setShowArchived(!showArchived)}
              className="deck-btn"
            >
              <ArchiveBoxIcon className="deck-btn-icon" />
              <span>{showArchived ? "Hide Archived Decks" : `Show Archived Decks (${archivedDecks.length})`}</span>
            </button>

            {showArchived && (
              <div className="deck-hub-grid">
                {archivedDecks.map(deck => (
                  <DeckCardItem
                    key={deck.id}
                    deck={deck}
                    commanderMeta={deck.commander ? commanderCache[deck.commander] : null}
                    syncing={syncingAll || syncingId === deck.deck_id}
                    onQuickSync={() => handleQuickResync(deck)}
                    onOpenImporter={() => handleOpenImporter(deck)}
                    onHoverCard={setHoveredPreviewCard}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Card preview shown while hovering a card name */}
      {hoveredPreviewCard && (
        <div
          className="deck-hover-preview"
          style={{
            left: `${Math.min(typeof window !== 'undefined' ? window.innerWidth - 270 : 800, Math.max(10, hoveredPreviewCard.x || 100))}px`,
            top: `${Math.min(typeof window !== 'undefined' ? window.innerHeight - 420 : 600, Math.max(10, hoveredPreviewCard.y || 100))}px`,
          }}
        >
          {hoveredPreviewCard.image_url ? (
            <img src={hoveredPreviewCard.image_url} alt={hoveredPreviewCard.card_name} />
          ) : (
            <div className="deck-hover-preview-blank">{hoveredPreviewCard.card_name}</div>
          )}
          <div className="deck-hover-preview-meta">
            <strong>{hoveredPreviewCard.card_name}</strong>
            {hoveredPreviewCard.type_line && <span>{hoveredPreviewCard.type_line}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * One synced deck: commander art, name, actions and sync details.
 */
function DeckCardItem({ deck, commanderMeta, syncing, onQuickSync, onOpenImporter, onHoverCard }) {
  const isMoxfield = deck.source === "moxfield";
  const viewerPath = `/decks/${encodeURIComponent(deck.deck_id)}`;
  const remoteUrl = isMoxfield
    ? `https://www.moxfield.com/decks/${deck.deck_id}`
    : `https://archidekt.com/decks/${deck.deck_id}/`;

  // Commander artwork (art_crop for the banner, normal/large for the hover preview)
  // The batch endpoint only returns full card images; Scryfall serves the art crop at the same path.
  const commanderImages = commanderMeta?.image_uris || commanderMeta?.card_faces?.[0]?.image_uris;
  const commanderArtCrop = commanderImages?.art_crop
    || commanderImages?.normal?.replace("/normal/", "/art_crop/")
    || null;

  const commanderLarge = commanderMeta?.image_uris?.normal
    || commanderMeta?.image_uris?.large
    || commanderMeta?.card_faces?.[0]?.image_uris?.normal
    || commanderArtCrop;

  const colorIdentity = commanderMeta?.color_identity || [];
  const cardCount = typeof deck.cards === 'string'
    ? JSON.parse(deck.cards || "[]").length
    : (deck.cards?.length || 100);

  const isExcludingSide = deck.exclude_sideboard !== 0 && deck.exclude_sideboard !== false && deck.exclude_sideboard !== null && deck.exclude_sideboard !== undefined;
  const isExcludingMaybe = deck.exclude_maybeboard !== 0 && deck.exclude_maybeboard !== false && deck.exclude_maybeboard !== null && deck.exclude_maybeboard !== undefined;
  const isExcludingBoth = (isExcludingSide && isExcludingMaybe) || (deck.exclude_side_and_maybeboards !== 0 && deck.exclude_side_and_maybeboards !== false && deck.exclude_side_and_maybeboards !== null && deck.exclude_side_and_maybeboards !== undefined);

  let boardLabel = null;
  let boardTitle = "All boards included in active deck";
  if (isExcludingBoth) {
    boardLabel = " (Main)";
    boardTitle = "Mainboard only (sideboard and maybeboard/cut cards excluded)";
  } else if (isExcludingSide) {
    boardLabel = " (No Side)";
    boardTitle = "Sideboard excluded, maybeboard included";
  } else if (isExcludingMaybe) {
    boardLabel = " (No Maybe)";
    boardTitle = "Maybeboard/cut cards excluded, sideboard included";
  }

  return (
    <article className={`deck-tile ${deck.status === 'disabled' ? 'disabled' : ''}`}>
      {deck.commander && (
        <div
          className="deck-tile-art"
          style={commanderArtCrop ? { backgroundImage: `url("${commanderArtCrop}")` } : undefined}
        />
      )}

      <div className="deck-tile-body">
        <div>
          <div className="deck-title-row">
            <h2 className="deck-name-heading" title={deck.deck_name}>
              <Link to={viewerPath}>{deck.deck_name}</Link>
            </h2>
            <span className="deck-platform-pill">{isMoxfield ? 'Moxfield' : 'Archidekt'}</span>
          </div>

          {deck.commander && (
            <div className="deck-commander">
              <div className="deck-commander-line">
                <span className="deck-commander-label">Commander</span>
                {commanderMeta?.mana_cost && <span className="deck-commander-cost">{commanderMeta.mana_cost}</span>}
              </div>
              <div
                className="deck-commander-name"
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  onHoverCard({
                    card_name: deck.commander,
                    image_url: commanderLarge,
                    type_line: commanderMeta?.type_line,
                    x: rect.right + 12,
                    y: rect.top - 50
                  });
                }}
                onMouseLeave={() => onHoverCard(null)}
                title={`Hover to preview ${deck.commander}`}
              >
                {deck.commander}
              </div>
              {commanderMeta?.type_line && <div className="deck-commander-type">{commanderMeta.type_line}</div>}
            </div>
          )}

          {colorIdentity.length > 0 && (
            <div className="deck-color-identity-bar">
              {colorIdentity.map(c => (
                <span key={c} className={`deck-color-pip ${c}`} title={`Color: ${c}`}>{c}</span>
              ))}
            </div>
          )}
        </div>

        <Link to={viewerPath} className="deck-btn primary" aria-label={`View cards in ${deck.deck_name}`}>
          <Square2StackIcon className="deck-btn-icon" />
          <span>View cards</span>
        </Link>

        <div className="deck-action-cluster">
          <button
            type="button"
            onClick={onQuickSync}
            disabled={syncing}
            className={`deck-btn sync ${deck.status === 'disabled' ? 'warn' : ''}`}
            title={deck.status === 'disabled' ? "Click to resync and re-enable this deck's cards" : "Resync deck now"}
          >
            <ArrowPathIcon className={`deck-btn-icon ${syncing ? "icon-spin" : ""}`} />
            <span>
              {syncing
                ? "Syncing..."
                : (deck.status === 'disabled' ? "Re-Enable & Sync" : "Quick Sync")}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenImporter}
            disabled={syncing}
            className="deck-btn icon"
            title="Edit tag mappings & deck sync settings"
          >
            <Cog6ToothIcon className="deck-btn-icon" />
          </button>

          <a
            href={remoteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="deck-btn icon"
            title={`Open deck on ${isMoxfield ? 'Moxfield' : 'Archidekt'}`}
          >
            <ArrowTopRightOnSquareIcon className="deck-btn-icon" />
          </a>
        </div>

        <div className="deck-meta-grid">
          <div title={boardTitle}>
            Cards: <strong>{cardCount}</strong>{boardLabel}
          </div>
          <div>
            Synced: <strong>{formatRelativeTime(deck.updated_at)}</strong>
          </div>
          <div>
            Access: <strong>{deck.is_public ? "Public" : "Private"}</strong>
          </div>
          <div>
            {deck.status === 'disabled' ? (
              <span className="deck-status-disabled" title="Cards were removed when proxy list was cleared. Resync to re-add.">
                <ExclamationTriangleIcon /> Disabled
              </span>
            ) : (
              <>Status: <strong className="deck-status">{deck.status || "active"}</strong></>
            )}
          </div>
        </div>

        <DeckRequestedCardsDropdown deck={deck} onHoverCard={onHoverCard} />
      </div>
    </article>
  );
}

/**
 * Collapsible list of the cards this deck put on the user's lists.
 */
function DeckRequestedCardsDropdown({ deck, onHoverCard }) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState("requested"); // "requested", "wishlist", "tradelist", "owned", "deck", "all"
  const [searchTerm, setSearchTerm] = useState("");

  const items = deck.items || [];
  const wishlistItems = items.filter(i => i.list_type === "wishlist");
  const tradelistItems = items.filter(i => i.list_type === "tradelist");
  const ownedItems = items.filter(i => i.list_type === "owned");
  const inDeckItems = items.filter(i => i.list_type === "deck");
  const requestedItems = items.filter(i => i.list_type === "wishlist" || i.list_type === "tradelist");

  const totalRequestedCount = requestedItems.reduce((sum, i) => sum + (i.quantity || 1), 0);
  const wishlistCount = wishlistItems.reduce((sum, i) => sum + (i.quantity || 1), 0);
  const tradelistCount = tradelistItems.reduce((sum, i) => sum + (i.quantity || 1), 0);
  const ownedCount = ownedItems.reduce((sum, i) => sum + (i.quantity || 1), 0);
  const inDeckCount = inDeckItems.reduce((sum, i) => sum + (i.quantity || 1), 0);
  const totalAllCount = items.reduce((sum, i) => sum + (i.quantity || 1), 0);

  let effectiveFilter = activeFilter;
  if (requestedItems.length === 0 && items.length > 0 && activeFilter === "requested") {
    effectiveFilter = "all";
  }

  let displayedItems = [];
  if (effectiveFilter === "requested") displayedItems = requestedItems;
  else if (effectiveFilter === "wishlist") displayedItems = wishlistItems;
  else if (effectiveFilter === "tradelist") displayedItems = tradelistItems;
  else if (effectiveFilter === "owned") displayedItems = ownedItems;
  else if (effectiveFilter === "deck") displayedItems = inDeckItems;
  else displayedItems = items;

  if (searchTerm.trim()) {
    const term = searchTerm.toLowerCase();
    displayedItems = displayedItems.filter(i =>
      (i.card_name && i.card_name.toLowerCase().includes(term)) ||
      (i.set_code && i.set_code.toLowerCase().includes(term))
    );
  }

  const sortedItems = [...displayedItems].sort((a, b) => (a.card_name || "").localeCompare(b.card_name || ""));

  const pills = [
    requestedItems.length > 0 && ["requested", `Requested (${totalRequestedCount})`],
    wishlistItems.length > 0 && ["wishlist", `Wishlist (${wishlistCount})`],
    tradelistItems.length > 0 && ["tradelist", `Tradelist (${tradelistCount})`],
    ownedItems.length > 0 && ["owned", `Collection (${ownedCount})`],
    inDeckItems.length > 0 && ["deck", `In Deck (${inDeckCount})`],
    ["all", `All (${totalAllCount})`]
  ].filter(Boolean);

  return (
    <div>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="deck-drawer-toggle"
      >
        <span className="deck-drawer-summary">
          <QueueListIcon className="deck-btn-icon" />
          <span>Cards ({totalRequestedCount > 0 ? `${totalRequestedCount} Requested` : `${totalAllCount} Tracked`})</span>
          {wishlistCount > 0 && <span className="deck-tag">{wishlistCount} Wish</span>}
          {tradelistCount > 0 && <span className="deck-tag gold">{tradelistCount} Trade</span>}
        </span>
        {isOpen ? <ChevronUpIcon className="deck-btn-icon" /> : <ChevronDownIcon className="deck-btn-icon" />}
      </button>

      {isOpen && (
        <div className="deck-drawer">
          {items.length > 0 && (
            <div className="deck-filter-pills">
              {pills.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={effectiveFilter === value}
                  onClick={() => setActiveFilter(value)}
                  className={`deck-filter-pill small ${effectiveFilter === value ? 'active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {items.length > 5 && (
            <input
              type="text"
              aria-label="Search cards in this deck"
              placeholder="Search cards in this deck..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="deck-drawer-search"
            />
          )}

          {sortedItems.length === 0 ? (
            <div className="deck-drawer-empty">
              {searchTerm ? "No cards match search." : "No cards in this category."}
            </div>
          ) : (
            <div className="deck-drawer-list">
              {sortedItems.map((item, idx) => (
                <div
                  key={`${item.card_name}-${item.list_type}-${item.set_code}-${idx}`}
                  className="deck-drawer-row"
                >
                  <span className="deck-drawer-qty">{item.quantity}×</span>
                  <a
                    href={`https://scryfall.com/search?q=${encodeURIComponent(item.card_name)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Search "${item.card_name}" on Scryfall`}
                    className="deck-drawer-link"
                    onMouseEnter={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      onHoverCard({
                        card_name: item.card_name,
                        image_url: `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(item.card_name)}&format=image`,
                        x: rect.right + 12,
                        y: rect.top - 50
                      });
                    }}
                    onMouseLeave={() => onHoverCard(null)}
                  >
                    {item.card_name}
                  </a>
                  {item.set_code && <span className="deck-tag">{item.set_code}</span>}
                  {item.is_foil ? <span className="deck-tag gold">Foil</span> : null}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
