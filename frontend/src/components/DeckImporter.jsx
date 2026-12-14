import React, { useState, useEffect, useMemo } from "react";
import { ArrowLeftIcon, ArrowPathIcon, DocumentArrowDownIcon, CheckCircleIcon } from "@heroicons/react/24/solid";

import { useAuth } from "../context/AuthContext";
import { api } from "../api/client";

import "../styles.css";
import "../styles/deck-hub.css";

const MAPPING_OPTIONS = [
  { value: "wishlist", label: "Add to Wishlist (need proxy OR real)" },
  { value: "tradelist", label: "Add to Tradelist (need real)" },
  { value: "ignore", label: "Ignore" },
  { value: "owned", label: "Add to Collection (Others can trade for)" },
  { value: "deck", label: "Add to In Decks (owned, not for trade)" }
];

export function isSideboardCategory(categoryName) {
  if (!categoryName || typeof categoryName !== "string") return false;
  return categoryName.trim().toLowerCase() === "sideboard";
}

export function isMaybeboardCategory(categoryName, customExcludedCategoryNames = null) {
  if (!categoryName || typeof categoryName !== "string") return false;
  const lower = categoryName.trim().toLowerCase();
  if (lower === "sideboard") return false;

  if (customExcludedCategoryNames) {
    if (customExcludedCategoryNames instanceof Set && customExcludedCategoryNames.has(lower)) return true;
    if (Array.isArray(customExcludedCategoryNames) && customExcludedCategoryNames.some(c => String(c).toLowerCase() === lower)) return true;
  }

  return (
    lower === "maybeboard" ||
    lower === "considering" ||
    lower === "cut cards" ||
    lower === "cut" ||
    lower === "cuts" ||
    lower.startsWith("cut ") ||
    lower.endsWith(" cut") ||
    lower.includes("cut cards") ||
    lower.includes("cuts")
  );
}

export function isCutOrExcludedCategory(categoryName, excludedCategoryNames = null) {
  return isSideboardCategory(categoryName) || isMaybeboardCategory(categoryName, excludedCategoryNames);
}

export function isCardInSideboard(item, platform) {
  if (!item) return false;
  if (platform === "moxfield") {
    const board = (item.boardName || "").toLowerCase();
    return board === "sideboard";
  }

  // Archidekt
  const categories = Array.isArray(item.categories)
    ? item.categories.map(c => typeof c === 'string' ? c : c?.name).filter(Boolean)
    : [];
  for (const cat of categories) {
    if (isSideboardCategory(cat)) return true;
  }
  const labelName = (item.label || "").split(',')[0].trim();
  if (labelName && isSideboardCategory(labelName)) return true;
  return false;
}

export function isCardInMaybeboard(item, platform, maybeboardExcludedCategoryNames = null) {
  if (!item) return false;
  if (platform === "moxfield") {
    const board = (item.boardName || "").toLowerCase();
    if (board === "maybeboard" || board === "considering") return true;
    if (Array.isArray(item.categories) && item.categories.some(cat => {
      const lower = String(cat).toLowerCase();
      return lower.includes("cut") || lower === "maybeboard" || lower === "considering";
    })) return true;
    return false;
  }

  // Archidekt
  const categories = Array.isArray(item.categories)
    ? item.categories.map(c => typeof c === 'string' ? c : c?.name).filter(Boolean)
    : [];
  for (const cat of categories) {
    if (isMaybeboardCategory(cat, maybeboardExcludedCategoryNames)) return true;
  }
  const labelName = (item.label || "").split(',')[0].trim();
  if (labelName && isMaybeboardCategory(labelName, maybeboardExcludedCategoryNames)) return true;
  return false;
}

export function isCardCutOrExcluded(item, platform, excludedCategoryNames = null) {
  return isCardInSideboard(item, platform) || isCardInMaybeboard(item, platform, excludedCategoryNames);
}

export default function DeckImporter({ initialDeck = null, onBack, backLabel = "Back to Hub" }) {
  const { user } = useAuth();
  const [platform, setPlatform] = useState(initialDeck ? (initialDeck.source || "archidekt") : "archidekt");
  const [deckId, setDeckId] = useState(initialDeck ? initialDeck.deck_id : "");
  const [deckInfo, setDeckInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [tagMappings, setTagMappings] = useState({});
  const [uniqueTags, setUniqueTags] = useState([]);

  // Options state
  const [isPublic, setIsPublic] = useState(initialDeck ? !!initialDeck.is_public : false);
  const [status, setStatus] = useState(initialDeck ? initialDeck.status || "active" : "active");
  const [excludeSideboard, setExcludeSideboard] = useState(
    initialDeck?.exclude_sideboard !== undefined
      ? !!initialDeck.exclude_sideboard
      : (initialDeck?.exclude_side_and_maybeboards !== undefined ? !!initialDeck.exclude_side_and_maybeboards : true)
  );
  const [excludeMaybeboard, setExcludeMaybeboard] = useState(
    initialDeck?.exclude_maybeboard !== undefined
      ? !!initialDeck.exclude_maybeboard
      : (initialDeck?.exclude_side_and_maybeboards !== undefined ? !!initialDeck.exclude_side_and_maybeboards : true)
  );
  const [optionsSaving, setOptionsSaving] = useState(false);

  const [syncStatus, setSyncStatus] = useState(null);

  // Compute maybeboard/cut category names from Archidekt deck metadata (categories marked includedInDeck: false, excluding sideboard)
  const maybeboardExcludedCategoryNames = useMemo(() => {
    const set = new Set();
    if (Array.isArray(deckInfo?.categories)) {
      deckInfo.categories.forEach(cat => {
        if (cat && cat.name && cat.includedInDeck === false) {
          const lower = cat.name.toLowerCase();
          if (lower !== "sideboard") {
            set.add(lower);
          }
        }
      });
    }
    return set;
  }, [deckInfo]);

  // Dynamically calculate active vs sideboard vs maybeboard/cut cards
  const cardStats = useMemo(() => {
    if (!deckInfo || !deckInfo.cards) return { total: 0, active: 0, sideboard: 0, maybeboard: 0, excluded: 0 };
    const total = deckInfo.cards.length;
    let sideboard = 0;
    let maybeboard = 0;
    let excluded = 0;
    for (const item of deckInfo.cards) {
      const inSide = isCardInSideboard(item, platform);
      const inMaybe = isCardInMaybeboard(item, platform, maybeboardExcludedCategoryNames);
      if (inSide) sideboard++;
      if (inMaybe) maybeboard++;
      if ((excludeSideboard && inSide) || (excludeMaybeboard && inMaybe)) {
        excluded++;
      }
    }
    const active = total - excluded;
    return { total, active, sideboard, maybeboard, excluded };
  }, [deckInfo, platform, maybeboardExcludedCategoryNames, excludeSideboard, excludeMaybeboard]);

  // Load saved config when platform or user changes
  useEffect(() => {
    if (platform === "moxfield") {
      if (user?.moxfield_tag_mappings) {
        setTagMappings(user.moxfield_tag_mappings);
      } else {
        setTagMappings({});
      }
    } else {
      if (user?.archidekt_tag_mappings) {
        setTagMappings(user.archidekt_tag_mappings);
      } else {
        setTagMappings({});
      }
    }
  }, [user, platform]);

  // Handle deck URL input change with auto-platform detection
  const handleInputChange = (e) => {
    const val = e.target.value;
    setDeckId(val);
    if (val.includes("moxfield.com/decks/")) {
      setPlatform("moxfield");
    } else if (val.includes("archidekt.com/decks/")) {
      setPlatform("archidekt");
    }
  };

  // Auto-preview if initialDeck is provided
  useEffect(() => {
    if (initialDeck) {
      handlePreview();
    }
  }, [initialDeck]);

  const handlePreview = async () => {
    if (!deckId) return;
    setLoading(true);
    setError(null);
    setSyncStatus(null);
    try {
      let parsedId = deckId.trim();

      if (platform === "moxfield") {
        if (parsedId.includes("moxfield.com/decks/")) {
          parsedId = parsedId.split("moxfield.com/decks/")[1].split("/")[0].split("?")[0];
          setDeckId(parsedId);
        }
        const info = await api.getMoxfieldDeckInfo(parsedId);
        setDeckInfo(info);
        setUniqueTags(info.uniqueTags || []);
      } else {
        if (parsedId.includes("archidekt.com/decks/")) {
          parsedId = parsedId.split("archidekt.com/decks/")[1].split("/")[0];
          setDeckId(parsedId);
        }
        const info = await api.getArchidektDeckInfo(parsedId);
        setDeckInfo(info);

        const tags = new Set();
        info.cards?.forEach(item => {
          let labelName = (item.label || "").split(',')[0].trim();
          if (labelName) {
            tags.add(labelName);
          } else {
            tags.add("Default color tag");
          }
        });
        if (tags.size === 0) tags.add("Default color tag");
        setUniqueTags(Array.from(tags).sort());
      }
    } catch (err) {
      setError(err.message || `Failed to load deck from ${platform === "moxfield" ? "Moxfield" : "Archidekt"}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveConfig = async () => {
    try {
      if (platform === "moxfield") {
        await api.updateMoxfieldConfig({ tag_mappings: tagMappings });
      } else {
        await api.updateArchidektConfig({ tag_mappings: tagMappings });
      }
      alert(`${platform === "moxfield" ? "Moxfield" : "Archidekt"} tag mappings saved as default for future syncs!`);
    } catch (err) {
      alert("Failed to save config: " + err.message);
    }
  };

  const handleSaveOptions = async () => {
    if (!deckInfo) return;
    setOptionsSaving(true);
    try {
      const optionsPayload = {
        is_public: isPublic,
        status,
        exclude_sideboard: excludeSideboard,
        exclude_maybeboard: excludeMaybeboard,
        exclude_side_and_maybeboards: excludeSideboard && excludeMaybeboard
      };
      if (platform === "moxfield") {
        await api.updateMoxfieldDeckOptions(deckInfo.id, optionsPayload);
      } else {
        await api.updateArchidektDeckOptions(deckInfo.id, optionsPayload);
      }
      alert("Deck options saved!");
    } catch (err) {
      alert("Failed to save options: " + err.message);
    } finally {
      setOptionsSaving(false);
    }
  };

  const handleSync = async () => {
    if (!deckInfo) return;
    setLoading(true);
    setSyncStatus(null);
    try {
      const syncOptions = {
        exclude_sideboard: excludeSideboard,
        exclude_maybeboard: excludeMaybeboard,
        exclude_side_and_maybeboards: excludeSideboard && excludeMaybeboard
      };
      const res = platform === "moxfield"
        ? await api.syncMoxfieldDeck(deckInfo.id, tagMappings, syncOptions)
        : await api.syncArchidektDeck(deckInfo.id, tagMappings, syncOptions);

      setSyncStatus({
        success: true,
        message: res.message,
        stats: res.stats
      });
    } catch (err) {
      setSyncStatus({
        success: false,
        message: err.message || "Failed to sync deck"
      });
    } finally {
      setLoading(false);
    }
  };

  const platformName = platform === "moxfield" ? "Moxfield" : "Archidekt";

  return (
    <div className="deck-hub deck-importer">
      <header className="dg proxy-hero">
        <div className="proxy-hero-inner">
          <button type="button" onClick={onBack} className="dg-btn deck-back-btn">
            <ArrowLeftIcon className="deck-btn-icon" /> {backLabel}
          </button>
          <h1>{initialDeck ? "Deck settings" : "Import a deck"}</h1>
          <p>Choose which of your Archidekt or Moxfield tags go to which Manabase list.</p>
        </div>
      </header>

      <div className="deck-hub-body">
        {/* Platform Selector Tabs */}
        <div className="subtabs-segmented">
          <button
            type="button"
            aria-pressed={platform === "archidekt"}
            className={`subtab-btn ${platform === "archidekt" ? "active" : ""}`}
            onClick={() => { setPlatform("archidekt"); setDeckInfo(null); }}
          >
            Archidekt
          </button>
          <button
            type="button"
            aria-pressed={platform === "moxfield"}
            className={`subtab-btn ${platform === "moxfield" ? "active" : ""}`}
            onClick={() => { setPlatform("moxfield"); setDeckInfo(null); }}
          >
            Moxfield
          </button>
        </div>

        <div className="deck-importer-columns">
          {/* Left Column: Deck Import */}
          <section className="deck-panel">
            <h2>Import from {platformName}</h2>
            <p>Paste the deck URL or enter its ID to preview cards and categories.</p>

            <div className="deck-importer-lookup">
              <input
                type="text"
                aria-label={`${platformName} deck ID or URL`}
                placeholder={platform === 'moxfield' ? "e.g. oEWXWHM5eEGMmopExLWRCA or moxfield.com/decks/..." : "e.g. 21190823 or archidekt.com/decks/..."}
                value={deckId}
                onChange={handleInputChange}
                className="deck-field"
              />
              <button
                type="button"
                onClick={handlePreview}
                disabled={loading || !deckId}
                className={`deck-btn ${deckInfo ? '' : 'primary'}`}
              >
                {loading && !deckInfo ? "Loading..." : "Preview"}
              </button>
            </div>

            {error && <div className="deck-importer-error" role="alert">{error}</div>}

            {deckInfo && (
              <div className="deck-subpanel">
                <div className="deck-title-row">
                  <h3>{deckInfo.name}</h3>
                  <span className="deck-platform-pill">{platformName}</span>
                </div>
                <p>
                  {deckInfo.commander && <>Commander: <strong>{deckInfo.commander}</strong><br/></>}
                  Total card entries: <strong>{cardStats.total}</strong>
                  <br/>
                  Active deck cards: <strong>{cardStats.active}</strong>
                  {cardStats.excluded > 0 && (
                    <span>
                      {' '}({cardStats.excluded} excluded: {excludeSideboard && cardStats.sideboard > 0 ? `${cardStats.sideboard} sideboard` : ''}{excludeSideboard && cardStats.sideboard > 0 && excludeMaybeboard && cardStats.maybeboard > 0 ? ', ' : ''}{excludeMaybeboard && cardStats.maybeboard > 0 ? `${cardStats.maybeboard} maybe/cut` : ''})
                    </span>
                  )}
                  <br/>
                  Found <strong>{uniqueTags.length}</strong> {platform === 'archidekt' ? 'corner color tags' : 'unique tags'}.
                </p>
              </div>
            )}

            {deckInfo && (
              <div className="deck-subpanel">
                <h3>Deck Options</h3>
                <div className="deck-option-row">
                  <label htmlFor="deck-option-privacy">Privacy</label>
                  <select
                    id="deck-option-privacy"
                    value={isPublic ? "public" : "private"}
                    onChange={e => setIsPublic(e.target.value === "public")}
                    className="deck-field"
                  >
                    <option value="private">Private</option>
                    <option value="public">Public (Future Feature)</option>
                  </select>
                </div>
                <div className="deck-option-row">
                  <label htmlFor="deck-option-status">Status</label>
                  <select
                    id="deck-option-status"
                    value={status}
                    onChange={e => setStatus(e.target.value)}
                    className="deck-field"
                  >
                    <option value="active">Active</option>
                    <option value="disabled">Disabled (No Sync)</option>
                    <option value="archived">Archived (Hidden)</option>
                  </select>
                </div>

                <div>
                  <h4>Sideboard and maybeboard</h4>
                  <small>
                    Cards on an excluded board stay off your wishlist and tradelist, and Deck Updater ignores them. Cards tagged as owned still go to your collection.
                  </small>
                </div>

                <div className="deck-option-row">
                  <div>
                    <div>Exclude Sideboard</div>
                    <small>{cardStats.sideboard} card{cardStats.sideboard === 1 ? '' : 's'} in sideboard</small>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExcludeSideboard(!excludeSideboard)}
                    className={`deck-btn toggle ${excludeSideboard ? 'on' : ''}`}
                  >
                    <CheckCircleIcon className="deck-btn-icon" />
                    {excludeSideboard ? 'Excluded' : 'Included'}
                  </button>
                </div>

                <div className="deck-option-row">
                  <div>
                    <div>Exclude Maybeboard & Cut Cards</div>
                    <small>{cardStats.maybeboard} card{cardStats.maybeboard === 1 ? '' : 's'} in maybeboard / cut categories</small>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExcludeMaybeboard(!excludeMaybeboard)}
                    className={`deck-btn toggle ${excludeMaybeboard ? 'on' : ''}`}
                  >
                    <CheckCircleIcon className="deck-btn-icon" />
                    {excludeMaybeboard ? 'Excluded' : 'Included'}
                  </button>
                </div>

                <button type="button" onClick={handleSaveOptions} disabled={optionsSaving} className="deck-btn">
                  {optionsSaving ? "Saving..." : "Save Options"}
                </button>
              </div>
            )}
          </section>

          {/* Right Column: Tag Mappings */}
          <section className="deck-panel">
            <div className="deck-title-row">
              <h2>Tag Mappings ({platformName})</h2>
              <button type="button" onClick={handleSaveConfig} className="deck-btn">
                <DocumentArrowDownIcon className="deck-btn-icon" /> Save Defaults
              </button>
            </div>
            <p>
              {platform === 'archidekt'
                ? 'Map your Archidekt corner color tags (e.g. Have, Proxied) to Manabase collection lists. Wishlist and tradelist tags are skipped on boards you exclude.'
                : 'Map tags from your Moxfield deck to actions in Manabase.'}
            </p>

            {!deckInfo ? (
              <p className="deck-importer-empty">Preview a deck first to see its tags.</p>
            ) : uniqueTags.length === 0 ? (
              <p className="deck-importer-empty">No tags found in this deck. All cards will be ignored unless mapped.</p>
            ) : (
              <div className="deck-tag-list">
                {uniqueTags.map(tag => {
                  const isSide = platform === 'moxfield' && isSideboardCategory(tag);
                  const isMaybe = platform === 'moxfield' && isMaybeboardCategory(tag);
                  return (
                    <div key={tag} className="deck-option-row">
                      <div>
                        <strong>{tag}</strong>
                        {isSide && (
                          <span className={`deck-tag ${excludeSideboard ? 'gold' : ''}`}>
                            {excludeSideboard ? 'Sideboard (Excluded)' : 'Sideboard'}
                          </span>
                        )}
                        {isMaybe && (
                          <span className={`deck-tag ${excludeMaybeboard ? 'gold' : ''}`}>
                            {excludeMaybeboard ? 'Maybeboard (Excluded)' : 'Maybeboard'}
                          </span>
                        )}
                      </div>
                      <select
                        aria-label={`List for ${tag}`}
                        value={tagMappings[tag] || "ignore"}
                        onChange={(e) => setTagMappings(prev => ({ ...prev, [tag]: e.target.value }))}
                        className="deck-field"
                      >
                        {MAPPING_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}

            {deckInfo && (
              <button type="button" onClick={handleSync} disabled={loading} className="deck-btn primary">
                {loading ? "Syncing..." : <><ArrowPathIcon className="deck-btn-icon" /> Sync Deck to Manabase</>}
              </button>
            )}

            {syncStatus && (
              <div className={`deck-sync-alert ${syncStatus.success ? 'success' : 'error'}`} role="status">
                <div>
                  <div className="deck-sync-alert-header">
                    <h3>{syncStatus.success ? "Sync Complete!" : "Sync Failed"}</h3>
                  </div>
                  <p className="deck-sync-alert-msg">{syncStatus.message}</p>

                  {syncStatus.stats && (
                    <div className="deck-sync-stats">
                      <span className="added">Cards Added/Moved: <strong>+{syncStatus.stats.added}</strong></span>
                      <span className="removed">Cards Removed: <strong>-{syncStatus.stats.removed}</strong></span>
                      <span>Cards Ignored: <strong>{syncStatus.stats.ignored}</strong></span>
                      {syncStatus.stats.excluded > 0 && <span>Left off (side/maybeboard): <strong>{syncStatus.stats.excluded}</strong></span>}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
