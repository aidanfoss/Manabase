// frontend/src/components/friends/FriendSettingsModal.jsx
import React, { useState } from "react";
import {
  XMarkIcon,
  ArrowsRightLeftIcon,
  PrinterIcon,
  TrashIcon,
  NoSymbolIcon,
  UserCircleIcon,
  CheckIcon,
} from "@heroicons/react/24/solid";
import { api } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import "./friends.css";

export default function FriendSettingsModal({ friend, onClose, onSettingsUpdated, onFriendRemoved, onUserBlocked }) {
  const { showToast } = useToast();
  const [allowTrading, setAllowTrading] = useState(friend.allow_trading ?? true);
  const [allowProxyOrders, setAllowProxyOrders] = useState(friend.allow_proxy_orders ?? false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      await api.updateFriendSettings(friend.id, {
        allow_trading: allowTrading,
        allow_proxy_orders: allowProxyOrders,
      });
      showToast(`Updated permissions for ${friend.username}.`, "success");
      onSettingsUpdated?.({
        ...friend,
        allow_trading: allowTrading,
        allow_proxy_orders: allowProxyOrders,
      });
      onClose();
    } catch (err) {
      showToast(err.message || "Failed to save settings.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveFriend = async () => {
    try {
      await api.removeFriend(friend.id);
      showToast(`Removed ${friend.username} from friends.`, "info");
      onFriendRemoved?.(friend.id);
      onClose();
    } catch (err) {
      showToast(err.message || "Failed to remove friend.", "error");
    }
  };

  const handleBlockUser = async () => {
    try {
      await api.blockUser(friend.id);
      showToast(`Blocked ${friend.username}. You are no longer friends.`, "warning");
      onUserBlocked?.(friend.id);
      onClose();
    } catch (err) {
      showToast(err.message || "Failed to block user.", "error");
    }
  };

  return (
    <div className="friends-modal-backdrop" onClick={onClose}>
      <div className="friends-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="friends-modal-header">
          <h3>Permissions: {friend.username}</h3>
          <button type="button" className="friends-btn icon" onClick={onClose} aria-label="Close">
            <XMarkIcon aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="friends-modal-body">
          <div className="friends-person">
            <span className="friends-avatar">
              {friend.avatar_url ? <img src={friend.avatar_url} alt="" /> : <UserCircleIcon aria-hidden="true" />}
            </span>
            <span className="friends-person-text">
              <span className="friends-name">{friend.username}</span>
              <span className="friends-email">{friend.email}</span>
            </span>
          </div>

          {/* Toggle: Trading Permission */}
          <label className="friends-toggle">
            <span className="friends-toggle-text">
              <strong id="allow-trading-label">
                <ArrowsRightLeftIcon aria-hidden="true" /> Allow trading
              </strong>
              <span className="friends-muted">
                Lets this friend see trade matches with your collection and propose trades. Both of you must allow it.
              </span>
              {!friend.friend_allows_trading && (
                <span className="friends-state pending">{friend.username} has trading turned off on their side.</span>
              )}
            </span>
            <input
              type="checkbox"
              aria-labelledby="allow-trading-label"
              checked={allowTrading}
              onChange={(e) => setAllowTrading(e.target.checked)}
            />
            <span className="friends-switch" aria-hidden="true" />
          </label>

          {/* Toggle: Proxy Orders Permission */}
          <label className="friends-toggle">
            <span className="friends-toggle-text">
              <strong id="allow-proxy-orders-label">
                <PrinterIcon aria-hidden="true" /> Allow proxy orders
              </strong>
              <span className="friends-muted">
                Lets this friend include cards from your proxy wishlist when they put together a shared printing order.
              </span>
              {friend.proxy_orders_forced && (
                <span className="friends-state pending">An admin turned this on, so it cannot be turned off here.</span>
              )}
              {friend.friend_allows_proxy_orders && (
                <span className="friends-state on">You can order proxies for {friend.username}.</span>
              )}
            </span>
            <input
              type="checkbox"
              aria-labelledby="allow-proxy-orders-label"
              checked={friend.proxy_orders_forced || allowProxyOrders}
              disabled={friend.proxy_orders_forced}
              onChange={(e) => setAllowProxyOrders(e.target.checked)}
            />
            <span className="friends-switch" aria-hidden="true" />
          </label>

          <button type="button" className="friends-btn primary" onClick={handleSaveSettings} disabled={saving}>
            <CheckIcon aria-hidden="true" />
            {saving ? "Saving changes..." : "Save Settings"}
          </button>

          {/* Danger Zone */}
          <div className="friends-danger">
            {confirmDelete ? (
              <div className="friends-actions">
                <button type="button" className="friends-btn danger solid" onClick={handleRemoveFriend}>
                  Confirm Remove Friend
                </button>
                <button type="button" className="friends-btn" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button type="button" className="friends-btn danger" onClick={() => setConfirmDelete(true)}>
                <TrashIcon aria-hidden="true" /> Remove Friend
              </button>
            )}

            {confirmBlock ? (
              <div className="friends-actions">
                <button type="button" className="friends-btn danger solid" onClick={handleBlockUser}>
                  Confirm Block
                </button>
                <button type="button" className="friends-btn" onClick={() => setConfirmBlock(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="friends-btn danger"
                onClick={() => setConfirmBlock(true)}
                title="End the friendship and block messages from this person"
              >
                <NoSymbolIcon aria-hidden="true" /> Block User
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
