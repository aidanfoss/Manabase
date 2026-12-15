// frontend/src/context/ChatContext.jsx
import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { useAuth } from "./AuthContext";
import { api } from "../api/client";

const ChatContext = createContext(null);

// Width of one docked chat window plus the gap between windows (keep in sync with chat-dock.css).
const CHAT_WINDOW_SLOT = 352;
// Room kept free on the right for the Messages button.
const DOCK_RESERVED = 120;

// How many chat windows fit side by side on this screen.
export function getMaxOpenChats() {
  if (typeof window === "undefined") return 3;
  if (window.matchMedia?.("(max-width: 768px)").matches) return 1;
  const fit = Math.floor((window.innerWidth - DOCK_RESERVED) / CHAT_WINDOW_SLOT);
  return Math.max(1, Math.min(4, fit));
}

// Messages that should refresh trade or IOU views elsewhere in the app.
function notifyTradeViews(msg) {
  if (msg?.message_type === "iou") {
    window.dispatchEvent(new Event("refreshAlerts"));
    window.dispatchEvent(new Event("iousChanged"));
  } else if (msg?.message_type === "trade_log") {
    window.dispatchEvent(new Event("refreshAlerts"));
    window.dispatchEvent(new Event("tradesChanged"));
  }
}

const appendUnique = (messages, msg) => (messages.some((m) => m.id === msg.id) ? messages : [...messages, msg]);

export function ChatProvider({ children }) {
  const { user, token } = useAuth();
  const [connected, setConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState(new Set());
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);
  const [conversations, setConversations] = useState([]);

  // Open DM sessions, newest first: [{ friend, messages, loading, typing, minimized }]
  const [openChats, setOpenChats] = useState([]);
  // The conversation list opened from the Messages button
  const [launcherOpen, setLauncherOpen] = useState(false);

  const wsRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const typingTimeoutsRef = useRef(new Map());
  const openChatsRef = useRef(openChats);
  // The socket handler is created once per connection, so events go through this ref.
  const handleWsEventRef = useRef(() => {});

  useEffect(() => {
    openChatsRef.current = openChats;
  }, [openChats]);

  const findOpenChat = (friendId) => openChatsRef.current.find((c) => c.friend.id === friendId);

  const updateChat = useCallback((friendId, update) => {
    setOpenChats((prev) => prev.map((c) => (c.friend.id === friendId ? { ...c, ...update(c) } : c)));
  }, []);

  // Refresh unread counts from API
  const refreshUnreadCounts = useCallback(async () => {
    if (!token) return;
    try {
      const [msgRes, reqRes] = await Promise.allSettled([
        api.getUnreadMessagesCount(),
        api.getFriendRequests(),
      ]);

      if (msgRes.status === "fulfilled" && typeof msgRes.value?.count === "number") {
        setUnreadMessagesCount(msgRes.value.count);
      }
      if (reqRes.status === "fulfilled" && Array.isArray(reqRes.value?.incoming)) {
        setPendingRequestsCount(reqRes.value.incoming.length);
      }
    } catch (err) {
      console.error("Failed to refresh unread counts:", err);
    }
  }, [token]);

  // Refresh conversations
  const refreshConversations = useCallback(async () => {
    if (!token) return;
    try {
      const data = await api.getConversations();
      setConversations(data || []);
    } catch (err) {
      console.error("Failed to load conversations:", err);
    }
  }, [token]);

  // Tell the server (and the sender) that we have read a friend's messages
  const markRead = useCallback((friendId) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "mark_read", sender_id: friendId }));
    } else {
      api.markMessagesRead(friendId).catch(() => {});
    }
  }, []);

  // Clear a conversation's unread badge locally and resync the total
  const clearUnread = useCallback((friendId) => {
    setConversations((prev) => prev.map((c) => (c.friend.id === friendId ? { ...c, unread_count: 0 } : c)));
    refreshUnreadCounts();
  }, [refreshUnreadCounts]);

  // WebSocket Connection Manager
  useEffect(() => {
    if (!token || !user) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setConnected(false);
      setOnlineUsers(new Set());
      setOpenChats([]);
      setLauncherOpen(false);
      return;
    }

    refreshUnreadCounts();
    refreshConversations();

    let isDisposed = false;

    function connectWebSocket() {
      if (isDisposed) return;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const host = window.location.host;
      const wsUrl = `${protocol}//${host}/ws?token=${encodeURIComponent(token)}`;

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (isDisposed) {
            ws.close();
            return;
          }
          setConnected(true);
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            handleWsEventRef.current(data);
          } catch (err) {
            console.error("Failed to parse WS message:", err);
          }
        };

        ws.onclose = () => {
          setConnected(false);
          wsRef.current = null;
          if (!isDisposed) {
            // Reconnect with backoff
            reconnectTimeoutRef.current = setTimeout(connectWebSocket, 3000);
          }
        };

        ws.onerror = (err) => {
          console.warn("WebSocket connection error:", err);
          ws.close();
        };
      } catch (err) {
        console.error("Error creating WebSocket:", err);
        if (!isDisposed) {
          reconnectTimeoutRef.current = setTimeout(connectWebSocket, 3000);
        }
      }
    }

    connectWebSocket();

    return () => {
      isDisposed = true;
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [token, user, refreshUnreadCounts, refreshConversations]);

  // Show a message the current user sent, unless the WebSocket already delivered it
  const addSentMessage = useCallback((msg) => {
    if (msg && findOpenChat(msg.recipient_id)) {
      updateChat(msg.recipient_id, (c) => ({ messages: appendUnique(c.messages, msg) }));
    }
    refreshConversations();
  }, [refreshConversations, updateChat]);

  // Replace a message whose contents changed (e.g. an IOU was confirmed)
  const applyMessageUpdate = useCallback((msg) => {
    setOpenChats((prev) =>
      prev.map((c) =>
        c.messages.some((m) => m.id === msg.id)
          ? { ...c, messages: c.messages.map((m) => (m.id === msg.id ? { ...m, metadata: msg.metadata } : m)) }
          : c
      )
    );
  }, []);

  // Handle incoming WS events
  const handleWsEvent = useCallback((data) => {
    if (!data || !data.type) return;

    switch (data.type) {
      case "new_message": {
        const msg = data.message;
        const partnerId = msg.sender_id;
        const chat = findOpenChat(partnerId);
        const isVisible = !!chat && !chat.minimized;

        if (chat) {
          updateChat(partnerId, (c) => ({ messages: appendUnique(c.messages, msg), typing: false }));
        }
        if (isVisible) {
          markRead(partnerId);
        } else {
          setUnreadMessagesCount((prev) => prev + 1);
        }

        notifyTradeViews(msg);

        // Update conversations
        setConversations((prev) => {
          const existing = prev.find((c) => c.friend.id === partnerId);
          if (!existing) {
            refreshConversations();
            return prev;
          }
          return prev
            .map((c) =>
              c.friend.id === partnerId
                ? { ...c, last_message: msg, unread_count: isVisible ? 0 : c.unread_count + 1 }
                : c
            )
            .sort((a, b) => new Date(b.last_message?.created_at || 0) - new Date(a.last_message?.created_at || 0));
        });
        break;
      }

      case "message_sent": {
        addSentMessage(data.message);
        notifyTradeViews(data.message);
        break;
      }

      case "message_updated": {
        applyMessageUpdate(data.message);
        window.dispatchEvent(new Event("refreshAlerts"));
        window.dispatchEvent(new Event("iousChanged"));
        break;
      }

      case "messages_read": {
        if (findOpenChat(data.read_by)) {
          const now = new Date().toISOString();
          updateChat(data.read_by, (c) => ({
            messages: c.messages.map((m) => (m.recipient_id === data.read_by && !m.read_at ? { ...m, read_at: now } : m)),
          }));
        }
        break;
      }

      case "user_typing": {
        const senderId = data.sender_id;
        if (!findOpenChat(senderId)) break;
        updateChat(senderId, () => ({ typing: !!data.is_typing }));

        const timers = typingTimeoutsRef.current;
        if (timers.has(senderId)) clearTimeout(timers.get(senderId));
        if (data.is_typing) {
          timers.set(senderId, setTimeout(() => {
            timers.delete(senderId);
            updateChat(senderId, () => ({ typing: false }));
          }, 4000));
        }
        break;
      }

      case "friend_presence": {
        const { user_id, status } = data;
        setOnlineUsers((prev) => {
          const next = new Set(prev);
          if (status === "online") {
            next.add(user_id);
          } else {
            next.delete(user_id);
          }
          return next;
        });

        // Also update conversations status
        setConversations((prev) =>
          prev.map((c) =>
            c.friend.id === user_id
              ? { ...c, friend: { ...c.friend, is_online: status === "online" } }
              : c
          )
        );
        break;
      }

      default:
        break;
    }
  }, [refreshConversations, addSentMessage, applyMessageUpdate, markRead, updateChat]);

  useEffect(() => {
    handleWsEventRef.current = handleWsEvent;
  }, [handleWsEvent]);

  const loadMessages = useCallback(async (friend) => {
    try {
      const res = await api.getMessages(friend.id);
      // Keep anything that arrived over the socket while history was loading.
      updateChat(friend.id, (c) => {
        const history = res?.messages || [];
        const ids = new Set(history.map((m) => m.id));
        return { messages: [...history, ...c.messages.filter((m) => !ids.has(m.id))], loading: false };
      });
      clearUnread(friend.id);
    } catch (err) {
      console.error("Failed to load chat messages:", err);
      updateChat(friend.id, () => ({ loading: false }));
    }
  }, [updateChat, clearUnread]);

  // Open (or bring forward) a chat window with a friend. Several can be open at once.
  const openChatWithFriend = useCallback((friend) => {
    if (!friend?.id) return;
    setLauncherOpen(false);

    const existing = findOpenChat(friend.id);
    if (existing) {
      setOpenChats((prev) => [
        { ...existing, friend: { ...existing.friend, ...friend }, minimized: false },
        ...prev.filter((c) => c.friend.id !== friend.id),
      ]);
      if (existing.minimized) {
        markRead(friend.id);
        clearUnread(friend.id);
      }
      return;
    }

    // Newest first; drop the oldest windows that no longer fit on screen.
    setOpenChats((prev) =>
      [{ friend, messages: [], loading: true, typing: false, minimized: false }, ...prev].slice(0, getMaxOpenChats())
    );
    loadMessages(friend);
  }, [loadMessages, markRead, clearUnread]);

  // Close one chat window
  const closeChat = useCallback((friendId) => {
    setOpenChats((prev) => prev.filter((c) => c.friend.id !== friendId));
  }, []);

  // Collapse a chat window to its header, or expand it again
  const toggleMinimizeChat = useCallback((friendId) => {
    const chat = findOpenChat(friendId);
    if (!chat) return;
    if (chat.minimized) {
      markRead(friendId);
      clearUnread(friendId);
    }
    updateChat(friendId, (c) => ({ minimized: !c.minimized }));
  }, [markRead, clearUnread, updateChat]);

  const toggleLauncher = useCallback(() => {
    setLauncherOpen((open) => {
      if (!open) refreshConversations();
      return !open;
    });
  }, [refreshConversations]);

  // Send message
  const sendMessage = useCallback(async (recipientId, content) => {
    if (!content || !content.trim()) return;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "send_message",
          recipient_id: recipientId,
          content: content.trim(),
        })
      );
    } else {
      // REST fallback
      const saved = await api.sendMessage(recipientId, content.trim());
      addSentMessage(saved?.message || saved);
    }
  }, [addSentMessage]);

  // Send typing indicator
  const sendTyping = useCallback((recipientId, isTyping) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "typing",
          recipient_id: recipientId,
          is_typing: !!isTyping,
        })
      );
    }
  }, []);

  return (
    <ChatContext.Provider
      value={{
        connected,
        onlineUsers,
        unreadMessagesCount,
        pendingRequestsCount,
        refreshUnreadCounts,
        conversations,
        refreshConversations,
        openChats,
        launcherOpen,
        setLauncherOpen,
        toggleLauncher,
        openChatWithFriend,
        closeChat,
        toggleMinimizeChat,
        sendMessage,
        sendTyping,
        addSentMessage,
        applyMessageUpdate,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChat() {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error("useChat must be used within a ChatProvider");
  }
  return context;
}
