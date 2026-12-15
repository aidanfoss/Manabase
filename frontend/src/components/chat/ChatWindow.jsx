// frontend/src/components/chat/ChatWindow.jsx
import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  XMarkIcon,
  MinusIcon,
  ChevronUpIcon,
  PaperAirplaneIcon,
  ChatBubbleLeftRightIcon,
  CheckIcon,
  ArrowsRightLeftIcon,
  UserCircleIcon,
  BanknotesIcon,
} from "@heroicons/react/24/solid";
import { useChat } from "../../context/ChatContext";
import { useAuth } from "../../context/AuthContext";
import { parseIouMessage } from "../../utils/iou";
import { parseTradeLogMessage, tradeLogLink } from "../../utils/tradeLog";
import IouCard from "./IouCard";
import IouForm from "./IouForm";
import TradeLogCard from "./TradeLogCard";
import "../../styles/iou.css";

const isSmallScreen = () => window.matchMedia("(max-width: 768px)").matches;

const formatTime = (isoString) => {
  if (!isoString) return "";
  try {
    return new Date(isoString).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
};

// One docked DM session. Several of these can be open side by side.
export default function ChatWindow({ chat, unreadCount = 0 }) {
  const { user } = useAuth();
  const { closeChat, toggleMinimizeChat, sendMessage, sendTyping, onlineUsers } = useChat();
  const { friend, messages, loading, typing, minimized } = chat;

  const navigate = useNavigate();
  const [inputContent, setInputContent] = useState("");
  const [showIouForm, setShowIouForm] = useState(false);
  const messagesEndRef = useRef(null);
  const typingTimerRef = useRef(null);
  const logIouButtonRef = useRef(null);
  const restoreIouFocusRef = useRef(false);

  // Keyed on the newest message so edits to older ones do not move the view.
  const lastMessageId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (!minimized) messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [lastMessageId, loading, typing, minimized]);

  // Return keyboard focus to the button that opened the form.
  useEffect(() => {
    if (!showIouForm && restoreIouFocusRef.current) {
      restoreIouFocusRef.current = false;
      logIouButtonRef.current?.focus();
    }
  }, [showIouForm]);

  // Stop the typing indicator if the window goes away mid-sentence.
  useEffect(() => () => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
  }, []);

  const closeIouForm = () => {
    restoreIouFocusRef.current = true;
    setShowIouForm(false);
  };

  const isOnline = onlineUsers.has(friend.id) || friend.is_online;

  // On small screens a chat window would cover the trade page.
  const goTo = (path) => {
    navigate(path);
    if (isSmallScreen() && !minimized) toggleMinimizeChat(friend.id);
  };

  const handleInputChange = (e) => {
    setInputContent(e.target.value);
    sendTyping(friend.id, true);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => sendTyping(friend.id, false), 2000);
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    const trimmed = inputContent.trim();
    if (!trimmed) return;

    setInputContent("");
    sendTyping(friend.id, false);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);

    await sendMessage(friend.id, trimmed);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleClose = () => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      sendTyping(friend.id, false);
    }
    closeChat(friend.id);
  };

  return (
    <section
      className={`chat-window ${minimized ? "minimized" : ""}`}
      aria-label={`Chat with ${friend.username}`}
    >
      {/* Header: click to collapse or expand */}
      <div className="chat-header">
        <button
          type="button"
          className="chat-header-toggle"
          onClick={() => toggleMinimizeChat(friend.id)}
          aria-expanded={!minimized}
          title={minimized ? "Expand chat" : "Minimize chat"}
        >
          <span className="chat-avatar">
            {friend.avatar_url ? <img src={friend.avatar_url} alt="" /> : <UserCircleIcon aria-hidden="true" />}
            <span className={`chat-presence ${isOnline ? "online" : ""}`} />
          </span>
          <span className="chat-heading">
            <span className="chat-name">{friend.username}</span>
            <span className="iou-muted">{typing ? "typing..." : isOnline ? "Online" : "Offline"}</span>
          </span>
          {minimized && unreadCount > 0 && (
            <span className="chat-unread-badge" aria-label={`${unreadCount} unread`}>
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>
        <button
          type="button"
          className="iou-icon-btn"
          onClick={() => toggleMinimizeChat(friend.id)}
          title={minimized ? "Expand chat" : "Minimize chat"}
          aria-label={minimized ? "Expand chat" : "Minimize chat"}
        >
          {minimized ? <ChevronUpIcon aria-hidden="true" /> : <MinusIcon aria-hidden="true" />}
        </button>
        <button type="button" className="iou-icon-btn" onClick={handleClose} title="Close chat" aria-label="Close chat">
          <XMarkIcon aria-hidden="true" />
        </button>
      </div>

      {!minimized && (
        <>
          {/* Messages Stream */}
          <div className="chat-log" role="log" aria-label={`Conversation with ${friend.username}`}>
            {loading && messages.length === 0 ? (
              <div className="chat-empty">Loading conversation...</div>
            ) : messages.length === 0 ? (
              <div className="chat-empty">
                <ChatBubbleLeftRightIcon aria-hidden="true" />
                <strong>No messages yet</strong>
                <span>Agree on a trade here, or log a card one of you owes.</span>
              </div>
            ) : (
              messages.map((msg) => {
                const isMe = msg.sender_id === user?.id;
                const iou = parseIouMessage(msg);
                const tradeLog = iou ? null : parseTradeLogMessage(msg);
                return (
                  <div key={msg.id} className={`chat-message ${isMe ? "mine" : ""}`}>
                    {iou ? (
                      <IouCard iou={iou} isCreator={isMe} currentUserId={user?.id} partnerName={friend.username} />
                    ) : tradeLog ? (
                      <TradeLogCard
                        log={tradeLog}
                        isMe={isMe}
                        currentUserId={user?.id}
                        partnerName={friend.username}
                        onViewTrade={() => goTo(tradeLogLink(tradeLog))}
                      />
                    ) : (
                      <div className="chat-bubble">{msg.content}</div>
                    )}
                    <div className="chat-meta">
                      <span>{formatTime(msg.created_at)}</span>
                      {isMe && (
                        <span className={msg.read_at ? "read" : ""} title={msg.read_at ? "Read" : "Sent"}>
                          <CheckIcon aria-hidden="true" />
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {typing && <div className="chat-typing">{friend.username} is typing...</div>}
            <div ref={messagesEndRef} />
          </div>

          {showIouForm ? (
            <IouForm key={friend.id} friend={friend} onClose={closeIouForm} />
          ) : (
            <div className="chat-quick-actions">
              <button ref={logIouButtonRef} type="button" className="iou-btn" onClick={() => setShowIouForm(true)}>
                <BanknotesIcon aria-hidden="true" /> Log IOU
              </button>
              <button
                type="button"
                className="iou-btn"
                onClick={() => goTo(`/trade?partner=${encodeURIComponent(friend.id)}`)}
              >
                <ArrowsRightLeftIcon aria-hidden="true" /> Start trade
              </button>
            </div>
          )}

          {/* Input Footer: hidden while logging an IOU to leave room for the form */}
          <form className="chat-composer" hidden={showIouForm} onSubmit={handleSend}>
            <input
              type="text"
              value={inputContent}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              placeholder={`Message ${friend.username}...`}
              aria-label={`Message ${friend.username}`}
              maxLength={2000}
            />
            <button type="submit" className="iou-btn primary" disabled={!inputContent.trim()} title="Send message">
              <PaperAirplaneIcon aria-hidden="true" />
            </button>
          </form>
        </>
      )}
    </section>
  );
}
