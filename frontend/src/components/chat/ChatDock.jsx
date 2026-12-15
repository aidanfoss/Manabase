// frontend/src/components/chat/ChatDock.jsx
import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ChatBubbleLeftRightIcon,
  XMarkIcon,
  UserCircleIcon,
  ArrowsRightLeftIcon,
  BanknotesIcon,
} from "@heroicons/react/24/solid";
import { useAuth } from "../../context/AuthContext";
import { useChat, getMaxOpenChats } from "../../context/ChatContext";
import ChatWindow from "./ChatWindow";
import "../../styles/chat-dock.css";

function previewText(message, myId) {
  if (!message) return "No messages yet";
  const prefix = message.sender_id === myId && message.message_type !== "trade_log" ? "You: " : "";
  return `${prefix}${message.content}`;
}

function PreviewIcon({ type }) {
  if (type === "trade_log") return <ArrowsRightLeftIcon aria-hidden="true" className="chat-launcher-preview-icon" />;
  if (type === "iou") return <BanknotesIcon aria-hidden="true" className="chat-launcher-preview-icon" />;
  return null;
}

// Messages button in the bottom-right corner, its conversation menu, and the open chat windows.
export default function ChatDock() {
  const { user } = useAuth();
  const {
    conversations,
    unreadMessagesCount,
    onlineUsers,
    openChats,
    launcherOpen,
    setLauncherOpen,
    toggleLauncher,
    openChatWithFriend,
  } = useChat();

  const [maxOpen, setMaxOpen] = useState(getMaxOpenChats);
  const launcherRef = useRef(null);
  const buttonRef = useRef(null);

  // Windows that no longer fit after a resize stay open but hidden until there is room.
  useEffect(() => {
    const onResize = () => setMaxOpen(getMaxOpenChats());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Close the menu on Escape or a click outside it.
  useEffect(() => {
    if (!launcherOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setLauncherOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointer = (e) => {
      if (launcherRef.current?.contains(e.target) || buttonRef.current?.contains(e.target)) return;
      setLauncherOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [launcherOpen, setLauncherOpen]);

  if (!user) return null;

  const unreadByFriend = Object.fromEntries(conversations.map((c) => [c.friend.id, c.unread_count || 0]));
  const visibleChats = openChats.slice(0, maxOpen);
  const openIds = new Set(openChats.map((c) => c.friend.id));

  return (
    <>
      <div className="chat-dock" aria-label="Open chats">
        {visibleChats.map((chat) => (
          <ChatWindow key={chat.friend.id} chat={chat} unreadCount={unreadByFriend[chat.friend.id] || 0} />
        ))}
      </div>

      {launcherOpen && (
        <div ref={launcherRef} className="chat-launcher" id="chat-launcher" role="dialog" aria-label="Messages">
          <div className="chat-launcher-header">
            <span className="chat-launcher-title">Messages</span>
            <button
              type="button"
              className="iou-icon-btn"
              onClick={() => setLauncherOpen(false)}
              aria-label="Close messages"
              title="Close"
            >
              <XMarkIcon aria-hidden="true" />
            </button>
          </div>

          {conversations.length === 0 ? (
            <div className="chat-launcher-empty">
              <ChatBubbleLeftRightIcon aria-hidden="true" />
              <strong>No conversations yet</strong>
              <span>Add friends to message them and trade.</span>
              <Link className="iou-btn" to="/friends" onClick={() => setLauncherOpen(false)}>
                Find friends
              </Link>
            </div>
          ) : (
            <ul className="chat-launcher-list">
              {conversations.map((conv) => {
                const { friend, last_message: last, unread_count: unread } = conv;
                const online = onlineUsers.has(friend.id) || friend.is_online;
                return (
                  <li key={friend.id}>
                    <button
                      type="button"
                      className={`chat-launcher-item ${unread > 0 ? "unread" : ""} ${openIds.has(friend.id) ? "open" : ""}`}
                      onClick={() => openChatWithFriend(friend)}
                    >
                      <span className="chat-avatar">
                        {friend.avatar_url ? <img src={friend.avatar_url} alt="" /> : <UserCircleIcon aria-hidden="true" />}
                        <span className={`chat-presence ${online ? "online" : ""}`} />
                      </span>
                      <span className="chat-launcher-text">
                        <span className="chat-launcher-name">{friend.username}</span>
                        <span className="chat-launcher-preview">
                          <PreviewIcon type={last?.message_type} />
                          <span>{previewText(last, user.id)}</span>
                        </span>
                      </span>
                      {unread > 0 && (
                        <span className="chat-unread-badge" aria-label={`${unread} unread`}>
                          {unread > 99 ? "99+" : unread}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <Link className="chat-launcher-footer" to="/friends" onClick={() => setLauncherOpen(false)}>
            Manage friends
          </Link>
        </div>
      )}

      <button
        ref={buttonRef}
        type="button"
        className={`chat-fab ${launcherOpen ? "active" : ""}`}
        onClick={toggleLauncher}
        aria-expanded={launcherOpen}
        aria-controls="chat-launcher"
        aria-label={unreadMessagesCount > 0 ? `Messages, ${unreadMessagesCount} unread` : "Messages"}
        title="Messages"
      >
        <ChatBubbleLeftRightIcon aria-hidden="true" />
        {unreadMessagesCount > 0 && (
          <span className="chat-fab-badge" aria-hidden="true">
            {unreadMessagesCount > 99 ? "99+" : unreadMessagesCount}
          </span>
        )}
      </button>
    </>
  );
}
