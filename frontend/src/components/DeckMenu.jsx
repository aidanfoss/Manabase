import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArchiveBoxIcon, ArrowTopRightOnSquareIcon, ArrowTrendingUpIcon, Cog6ToothIcon, EllipsisHorizontalIcon
} from "@heroicons/react/24/solid";
import { deckUrl, platformName } from "../utils/deckSync";

/** Everything you can do to one deck besides syncing it. */
export default function DeckMenu({ deck, disabled, onSettings, onArchive }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const pick = (action) => () => {
    setOpen(false);
    action();
  };

  return (
    <div className="dv-menu" ref={root}>
      <button ref={trigger} type="button" className="dg-btn" aria-expanded={open} aria-controls="deck-menu" disabled={disabled} onClick={() => setOpen(!open)}>
        <EllipsisHorizontalIcon className="dv-icon" aria-hidden="true" /> Deck options
      </button>
      {open && (
        <ul id="deck-menu" className="dv-menu-list">
          <li>
            <button type="button" onClick={pick(onSettings)}>
              <Cog6ToothIcon className="dv-icon" aria-hidden="true" /> Tag mappings and settings
            </button>
          </li>
          <li>
            <Link to="/updater"><ArrowTrendingUpIcon className="dv-icon" aria-hidden="true" /> Find upgrades</Link>
          </li>
          <li>
            <a href={deckUrl(deck)} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
              <ArrowTopRightOnSquareIcon className="dv-icon" aria-hidden="true" /> Open on {platformName(deck)}
            </a>
          </li>
          <li>
            <button type="button" onClick={pick(onArchive)}>
              <ArchiveBoxIcon className="dv-icon" aria-hidden="true" /> {deck.status === "archived" ? "Restore from archive" : "Archive deck"}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
