import React, { useEffect, useId, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

/**
 * Click-to-open nav menu. Closes on outside click, Escape and route change,
 * so it works for keyboard and touch users (the old menus were hover-only).
 */
export default function NavDropdown({ trigger, label, triggerClassName = "nav-link dropdown-trigger", align = "center", children }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    // Capture phase: some page widgets stop propagation of pointer events.
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`nav-dropdown-container${open ? " open" : ""}`}>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={label}
        title={label}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
      </button>
      <div id={menuId} className={`nav-dropdown-menu align-${align}`} onClick={(e) => {
        // Links and buttons close the menu, unless they sit inside [data-keep-open]
        if (e.target.closest("a, button") && !e.target.closest("[data-keep-open]")) setOpen(false);
      }}>
        {children}
      </div>
    </div>
  );
}
