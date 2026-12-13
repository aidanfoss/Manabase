// frontend/src/components/chat/IouActions.jsx
import React, { useState } from "react";
import { api } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { getIouActions } from "../../utils/iou";
import "../../styles/iou.css";

const LABELS = { confirm: "Confirm", decline: "Decline", cancel: "Cancel IOU", settle: "Mark settled" };

// Action buttons for one IOU. Renders nothing when the user has no available action.
export default function IouActions({ iouId, status, isCreator, owedToMe, onUpdated }) {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [confirmingSettle, setConfirmingSettle] = useState(false);

  const actions = getIouActions({ status, isCreator, owedToMe });
  if (actions.length === 0) return null;

  const run = async (action) => {
    setBusy(true);
    try {
      const res = await api.iouAction(iouId, action);
      onUpdated?.(res);
      window.dispatchEvent(new Event("refreshAlerts"));
    } catch (err) {
      showToast(err.message || "Failed to update IOU.", "error");
    } finally {
      setBusy(false);
      setConfirmingSettle(false);
    }
  };

  if (confirmingSettle) {
    return (
      <div className="iou-settle-confirm">
        <p>
          Settle only if this was repaid outside of a logged trade. Logged trades already count toward your balance.
        </p>
        <div className="iou-actions">
          <button type="button" className="iou-btn primary" disabled={busy} onClick={() => run("settle")}>
            Yes, settle it
          </button>
          <button type="button" className="iou-btn" disabled={busy} onClick={() => setConfirmingSettle(false)}>
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="iou-actions">
      {actions.map((action) => (
        <button
          key={action}
          type="button"
          className={`iou-btn ${action === "confirm" ? "primary" : ""}`}
          disabled={busy}
          onClick={() => (action === "settle" ? setConfirmingSettle(true) : run(action))}
        >
          {LABELS[action]}
        </button>
      ))}
    </div>
  );
}
