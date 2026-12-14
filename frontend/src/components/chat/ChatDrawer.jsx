// frontend/src/components/chat/ChatDrawer.jsx
import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  XMarkIcon,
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
import IouCard from "./IouCard";
import IouForm from "./IouForm";
import "../../styles/iou.css";

export default function ChatDrawer() {
  const { user } = useAuth();
  const {
    activeChatFriend,
    activeMessages,
    loadingMessages,
    isPartnerTyping,
    closeChat,
    sendMessage,
    sendTyping,
    onlineUsers,
  } = useChat();

  const navigate = useNavigate();
  const [inputContent, setInputContent] = useState("");
  const [showIouForm, setShowIouForm] = useState(false);
  const messagesEndRef = useRef(null);
  const typingTimerRef = useRef(null);
  const logIouButtonRef = useRef(null);
  const restoreIouFocusRef = useRef(false);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Keyed on the newest message so edits to older ones do not move the view.
  const lastMessageId = activeMessages[activeMessages.length - 1]?.id;
  useEffect(() => {
    scrollToBottom();
  }, [lastMessageId, loadingMessages, isPartnerTyping]);

  // An IOU draft belongs to one friend, so drop it when the conversation changes.
  useEffect(() => {
    setShowIouForm(false);
  }, [activeChatFriend?.id]);

  // Return keyboard focus to the button that opened the form.
  useEffect(() => {
    if (!showIouForm && restoreIouFocusRef.current) {
      restoreIouFocusRef.current = false;
      logIouButtonRef.current?.focus();
    }
  }, [showIouForm]);

  const closeIouForm = () => {
    restoreIouFocusRef.current = true;
    setShowIouForm(false);
  };

  if (!activeChatFriend) return null;

  const isOnline = onlineUsers.has(activeChatFriend.id) || activeChatFriend.is_online;

  const handleStartTrade = () => {
    navigate(`/trade?partner=${encodeURIComponent(activeChatFriend.id)}`);
    // On small screens the drawer would cover the trade page.
    if (window.matchMedia("(max-width: 768px)").matches) closeChat();
  };

  const handleInputChange = (e) => {
    const val = e.target.value;
    setInputContent(val);

    // Broadcast typing state
    sendTyping(activeChatFriend.id, true);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      sendTyping(activeChatFriend.id, false);
    }, 2000);
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    const trimmed = inputContent.trim();
    if (!trimmed) return;

    setInputContent("");
    sendTyping(activeChatFriend.id, false);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);

    await sendMessage(activeChatFriend.id, trimmed);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const formatTime = (isoString) => {
    if (!isoString) return "";
    try {
      const date = new Date(isoString);
      return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    } catch {
      return "";
    }
  };

  return (
    <div className="chat-drawer">
      {/* Header */}
      <div className="chat-header">
        <div className="chat-avatar">
          {activeChatFriend.avatar_url ? (
            <img src={activeChatFriend.avatar_url} alt="" />
          ) : (
            <UserCircleIcon aria-hidden="true" />
          )}
          <span className={`chat-presence ${isOnline ? "online" : ""}`} />
        </div>
        <div className="chat-heading">
          <span className="chat-name">{activeChatFriend.username}</span>
          <span className="iou-muted">{isOnline ? "Online" : "Offline"}</span>
        </div>
        <button type="button" className="iou-icon-btn" onClick={closeChat} title="Close chat">
          <XMarkIcon aria-hidden="true" />
        </button>
      </div>

      {/* Messages Stream */}
      <div className="chat-log" role="log" aria-label={`Conversation with ${activeChatFriend.username}`}>
        {loadingMessages ? (
          <div className="chat-empty">Loading conversation...</div>
        ) : activeMessages.length === 0 ? (
          <div className="chat-empty">
            <ChatBubbleLeftRightIcon aria-hidden="true" />
            <strong>No messages yet</strong>
            <span>Agree on a trade here, or log a card one of you owes.</span>
          </div>
        ) : (
          activeMessages.map((msg) => {
            const isMe = msg.sender_id === user?.id;
            const iou = parseIouMessage(msg);
            return (
              <div key={msg.id} className={`chat-message ${isMe ? "mine" : ""}`}>
                {iou ? (
                  <IouCard
                    iou={iou}
                    isCreator={isMe}
                    currentUserId={user?.id}
                    partnerName={activeChatFriend.username}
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

        {isPartnerTyping && <div className="chat-typing">{activeChatFriend.username} is typing...</div>}
        <div ref={messagesEndRef} />
      </div>

      {showIouForm ? (
        <IouForm key={activeChatFriend.id} friend={activeChatFriend} onClose={closeIouForm} />
      ) : (
        <div className="chat-quick-actions">
          <button ref={logIouButtonRef} type="button" className="iou-btn" onClick={() => setShowIouForm(true)}>
            <BanknotesIcon aria-hidden="true" /> Log IOU
          </button>
          <button type="button" className="iou-btn" onClick={handleStartTrade}>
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
          placeholder={`Message ${activeChatFriend.username}...`}
          maxLength={2000}
        />
        <button type="submit" className="iou-btn primary" disabled={!inputContent.trim()} title="Send message">
          <PaperAirplaneIcon aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
