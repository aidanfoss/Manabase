// frontend/src/pages/FriendsPage.jsx
import React, { useState, useEffect, useCallback } from "react";
import {
  UserGroupIcon,
  UserPlusIcon,
  ChatBubbleLeftRightIcon,
  NoSymbolIcon,
  Cog6ToothIcon,
  ArrowsRightLeftIcon,
  PrinterIcon,
  CheckIcon,
  XMarkIcon,
  MagnifyingGlassIcon,
  PaperAirplaneIcon,
  UserCircleIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/solid";
import { useLocation } from "react-router-dom";
import { api } from "../api/client";
import FriendCodeChip from "../components/friends/FriendCodeChip";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import { useToast } from "../context/ToastContext";
import FriendSettingsModal from "../components/friends/FriendSettingsModal";
import "../styles/tabs.css";
import "../components/friends/friends.css";

// Avatar, name and email. Pass `online` to show a presence dot.
function Person({ person, online }) {
  return (
    <span className="friends-person">
      <span className="friends-avatar">
        {person.avatar_url ? <img src={person.avatar_url} alt="" /> : <UserCircleIcon aria-hidden="true" />}
        {online !== undefined && (
          <span className={`friends-presence ${online ? "online" : ""}`} title={online ? "Online" : "Offline"} />
        )}
      </span>
      <span className="friends-person-text">
        <span className="friends-name">{person.username}</span>
        <span className="friends-email">{person.email}</span>
      </span>
    </span>
  );
}

export default function FriendsPage() {
  const { user } = useAuth();
  const {
    openChatWithFriend,
    onlineUsers,
    unreadMessagesCount,
    pendingRequestsCount,
    refreshUnreadCounts,
    conversations,
    refreshConversations,
  } = useChat();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState("friends"); // "friends", "requests", "messages", "blocked"

  // Open the tab named in ?tab= (used by the account menu), also when already on this page
  const location = useLocation();
  useEffect(() => {
    const requested = new URLSearchParams(location.search).get("tab");
    if (["friends", "requests", "messages", "blocked"].includes(requested)) {
      setActiveTab(requested);
    }
  }, [location.search]);

  // Friends state
  const [friends, setFriends] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [friendSearchQuery, setFriendSearchQuery] = useState("");
  const [selectedFriendForSettings, setSelectedFriendForSettings] = useState(null);

  // Requests state
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [outgoingRequests, setOutgoingRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [searchUsersQuery, setSearchUsersQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  // Blocked state
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [loadingBlocked, setLoadingBlocked] = useState(false);

  // Load Friends
  const loadFriends = useCallback(async () => {
    setLoadingFriends(true);
    try {
      const data = await api.getFriends();
      setFriends(data || []);
    } catch (err) {
      console.error("Failed to load friends:", err);
    } finally {
      setLoadingFriends(false);
    }
  }, []);

  // Load Requests
  const loadRequests = useCallback(async () => {
    setLoadingRequests(true);
    try {
      const data = await api.getFriendRequests();
      setIncomingRequests(data?.incoming || []);
      setOutgoingRequests(data?.outgoing || []);
    } catch (err) {
      console.error("Failed to load friend requests:", err);
    } finally {
      setLoadingRequests(false);
    }
  }, []);

  // Load Blocked
  const loadBlocked = useCallback(async () => {
    setLoadingBlocked(true);
    try {
      const data = await api.getBlockedUsers();
      setBlockedUsers(data || []);
    } catch (err) {
      console.error("Failed to load blocked users:", err);
    } finally {
      setLoadingBlocked(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      loadFriends();
      loadRequests();
      loadBlocked();
    }
  }, [user, loadFriends, loadRequests, loadBlocked]);

  // Debounced User Search for Adding Friends
  useEffect(() => {
    const q = searchUsersQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const results = await api.searchUsers(q);
        setSearchResults(results || []);
      } catch (err) {
        console.error("User search failed:", err);
      } finally {
        setSearchingUsers(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchUsersQuery]);

  // Handle Send Friend Request
  const handleSendRequest = async (target) => {
    try {
      const res = await api.sendFriendRequest(target);
      showToast(res.message || "Friend request sent.", "success");
      setSearchUsersQuery("");
      setSearchResults([]);
      loadRequests();
      loadFriends();
      refreshUnreadCounts();
    } catch (err) {
      showToast(err.message || "Failed to send friend request.", "error");
    }
  };

  // Handle Accept Request
  const handleAcceptRequest = async (requestId) => {
    try {
      await api.acceptFriendRequest(requestId);
      showToast("Friend request accepted!", "success");
      loadRequests();
      loadFriends();
      refreshUnreadCounts();
    } catch (err) {
      showToast(err.message || "Failed to accept friend request.", "error");
    }
  };

  // Handle Decline Request
  const handleDeclineRequest = async (requestId) => {
    try {
      await api.declineFriendRequest(requestId);
      showToast("Friend request declined.", "info");
      loadRequests();
      refreshUnreadCounts();
    } catch (err) {
      showToast(err.message || "Failed to decline friend request.", "error");
    }
  };

  // Handle Cancel Request
  const handleCancelRequest = async (requestId) => {
    try {
      await api.cancelFriendRequest(requestId);
      showToast("Friend request cancelled.", "info");
      loadRequests();
    } catch (err) {
      showToast(err.message || "Failed to cancel friend request.", "error");
    }
  };

  // Handle Unblock User
  const handleUnblockUser = async (userId, username) => {
    try {
      await api.unblockUser(userId);
      showToast(`Unblocked ${username}.`, "success");
      loadBlocked();
    } catch (err) {
      showToast(err.message || "Failed to unblock user.", "error");
    }
  };

  const filteredFriends = friends.filter((f) =>
    f.username.toLowerCase().includes(friendSearchQuery.toLowerCase()) ||
    f.email.toLowerCase().includes(friendSearchQuery.toLowerCase())
  );

  const tabClass = (tab) => `tab-btn ${activeTab === tab ? "active" : ""}`;

  return (
    <div className="friends-page">
      <header className="dg proxy-hero">
        <div className="proxy-hero-inner friends-hero-inner">
          <div>
            <h1>Friends</h1>
            <p>Choose what each friend can do, message them, and agree on trades.</p>
          </div>
          <button
            type="button"
            className="dg-btn"
            onClick={() => {
              loadFriends();
              loadRequests();
              loadBlocked();
              refreshConversations();
              refreshUnreadCounts();
            }}
          >
            <ArrowPathIcon aria-hidden="true" /> Refresh
          </button>
        </div>
      </header>

      <div className="friends-body">
        {/* Tabs Bar */}
        <div className="tabs-header">
          <button type="button" className={tabClass("friends")} onClick={() => setActiveTab("friends")}>
            <UserGroupIcon aria-hidden="true" />
            <span>Friends</span>
            <span className="tab-badge">{friends.length}</span>
          </button>

          <button type="button" className={tabClass("requests")} onClick={() => setActiveTab("requests")}>
            <UserPlusIcon aria-hidden="true" />
            <span>Requests</span>
            {incomingRequests.length > 0 && <span className="tab-badge is-new">{incomingRequests.length}</span>}
          </button>

          <button type="button" className={tabClass("messages")} onClick={() => setActiveTab("messages")}>
            <ChatBubbleLeftRightIcon aria-hidden="true" />
            <span>Messages</span>
            {unreadMessagesCount > 0 && <span className="tab-badge is-new">{unreadMessagesCount}</span>}
          </button>

          <button type="button" className={tabClass("blocked")} onClick={() => setActiveTab("blocked")}>
            <NoSymbolIcon aria-hidden="true" />
            <span>Blocked</span>
            {blockedUsers.length > 0 && <span className="tab-badge">{blockedUsers.length}</span>}
          </button>
        </div>

        {/* Tab 1: Friends List */}
        {activeTab === "friends" && (
          <div>
            <div className="friends-search">
              <MagnifyingGlassIcon aria-hidden="true" />
              <input
                type="text"
                placeholder="Search friends by username or email..."
                value={friendSearchQuery}
                onChange={(e) => setFriendSearchQuery(e.target.value)}
              />
            </div>

            {loadingFriends ? (
              <div className="friends-loading">Loading friends list...</div>
            ) : filteredFriends.length === 0 ? (
              <div className="friends-empty">
                <UserGroupIcon aria-hidden="true" />
                <h2>No friends found</h2>
                <p>
                  {friendSearchQuery ? "No friends match your search query." : "Connect with other collectors to trade and order proxies together."}
                </p>
                <button type="button" className="friends-btn primary" onClick={() => setActiveTab("requests")}>
                  <UserPlusIcon aria-hidden="true" /> Add Friends
                </button>
              </div>
            ) : (
              <div className="friends-grid">
                {filteredFriends.map((f) => {
                  const isOnline = Boolean(onlineUsers.has(f.id) || f.is_online);
                  const canTradeTogether = f.allow_trading && f.friend_allows_trading;

                  return (
                    <div key={f.id} className="friends-card">
                      <div className="friends-row">
                        <Person person={f} online={isOnline} />
                        <button
                          type="button"
                          className="friends-btn icon"
                          onClick={() => setSelectedFriendForSettings(f)}
                          title="Configure friend permissions"
                        >
                          <Cog6ToothIcon aria-hidden="true" />
                        </button>
                      </div>

                      {/* Permissions summary */}
                      <div className="friends-permissions">
                        <div>
                          <span><ArrowsRightLeftIcon aria-hidden="true" /> Trading</span>
                          <strong className={canTradeTogether ? "on" : ""}>
                            {canTradeTogether
                              ? "Enabled by both"
                              : !f.allow_trading
                              ? "Disabled by you"
                              : "Disabled by friend"}
                          </strong>
                        </div>
                        <div>
                          <span><PrinterIcon aria-hidden="true" /> Proxy orders</span>
                          <strong className={f.proxy_orders_forced || f.allow_proxy_orders ? "on" : ""}>
                            {f.proxy_orders_forced ? "Turned on by an admin" : f.allow_proxy_orders ? "Allowed by you" : "Not allowed"}
                          </strong>
                        </div>
                      </div>

                      <div className="friends-actions">
                        <button type="button" className="friends-btn primary" onClick={() => openChatWithFriend(f)}>
                          <ChatBubbleLeftRightIcon aria-hidden="true" /> Trade DM
                        </button>
                        <button type="button" className="friends-btn" onClick={() => setSelectedFriendForSettings(f)}>
                          Permissions
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Requests & Add Friend */}
        {activeTab === "requests" && (
          <div className="friends-sections">
            <section className="friends-card">
              <div>
                <h2>Add a friend</h2>
                <p className="friends-muted">
                  Search for other collectors by username, email or friend code to send a friend request.
                </p>
              </div>

              <FriendCodeChip />

              <div className="friends-search">
                <MagnifyingGlassIcon aria-hidden="true" />
                <input
                  type="text"
                  placeholder="Username, email or friend code..."
                  value={searchUsersQuery}
                  onChange={(e) => setSearchUsersQuery(e.target.value)}
                />
              </div>

              {searchingUsers ? (
                <div className="friends-muted">Searching users...</div>
              ) : searchResults.length > 0 ? (
                <div className="friends-results">
                  {searchResults.map((userResult) => (
                    <div key={userResult.id} className="friends-row">
                      <Person person={userResult} />

                      {userResult.relationship === "friend" ? (
                        <span className="friends-state on">Already friends</span>
                      ) : userResult.relationship === "pending_outgoing" ? (
                        <span className="friends-state pending">Request sent</span>
                      ) : userResult.relationship === "pending_incoming" ? (
                        <button
                          type="button"
                          className="friends-btn primary"
                          onClick={() => handleAcceptRequest(userResult.request_id)}
                        >
                          Accept Request
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="friends-btn primary"
                          onClick={() => handleSendRequest(userResult.id)}
                        >
                          <UserPlusIcon aria-hidden="true" /> Add
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : searchUsersQuery.trim().length >= 2 && !searchingUsers ? (
                <div className="friends-muted">No users found matching "{searchUsersQuery}".</div>
              ) : null}
            </section>

            {/* Incoming Requests Section */}
            <section>
              <h2>Incoming requests ({incomingRequests.length})</h2>
              {incomingRequests.length === 0 ? (
                <div className="friends-empty small">No pending incoming friend requests.</div>
              ) : (
                <div className="friends-grid">
                  {incomingRequests.map((req) => (
                    <div key={req.request_id} className="friends-card friends-row">
                      <Person person={req} />
                      <div className="friends-actions">
                        <button
                          type="button"
                          className="friends-btn primary"
                          onClick={() => handleAcceptRequest(req.request_id)}
                          title="Accept friend request"
                        >
                          <CheckIcon aria-hidden="true" /> Accept
                        </button>
                        <button
                          type="button"
                          className="friends-btn icon"
                          onClick={() => handleDeclineRequest(req.request_id)}
                          title="Decline request"
                        >
                          <XMarkIcon aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Outgoing Requests Section */}
            <section>
              <h2>Outgoing requests ({outgoingRequests.length})</h2>
              {outgoingRequests.length === 0 ? (
                <div className="friends-empty small">No pending outgoing friend requests.</div>
              ) : (
                <div className="friends-grid">
                  {outgoingRequests.map((req) => (
                    <div key={req.request_id} className="friends-card friends-row">
                      <Person person={req} />
                      <button type="button" className="friends-btn" onClick={() => handleCancelRequest(req.request_id)}>
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Tab 3: Messages / Conversations */}
        {activeTab === "messages" &&
          (conversations.length === 0 ? (
            <div className="friends-empty">
              <ChatBubbleLeftRightIcon aria-hidden="true" />
              <h2>No conversation history</h2>
              <p>Direct messages let you negotiate card trades and coordinate deliveries with friends in real time.</p>
            </div>
          ) : (
            <div className="friends-grid">
              {conversations.map((conv) => (
                <button
                  key={conv.friend.id}
                  type="button"
                  className="friends-card friends-conversation"
                  onClick={() => openChatWithFriend(conv.friend)}
                >
                  <span className="friends-row">
                    <Person person={conv.friend} online={Boolean(onlineUsers.has(conv.friend.id) || conv.friend.is_online)} />
                    {conv.unread_count > 0 && <span className="friends-unread">{conv.unread_count} new</span>}
                  </span>
                  <span className="friends-preview">
                    {conv.last_message
                      ? `${conv.last_message.sender_id === user?.id ? "You: " : ""}${conv.last_message.content}`
                      : "No messages exchanged"}
                  </span>
                </button>
              ))}
            </div>
          ))}

        {/* Tab 4: Blocked Users */}
        {activeTab === "blocked" &&
          (loadingBlocked ? (
            <div className="friends-loading">Loading blocked users...</div>
          ) : blockedUsers.length === 0 ? (
            <div className="friends-empty">
              <ShieldCheckIcon aria-hidden="true" />
              <h2>No blocked users</h2>
              <p>
                You haven't blocked anyone. Blocked users cannot see your trade matches, send friend requests, or message you.
              </p>
            </div>
          ) : (
            <div className="friends-grid">
              {blockedUsers.map((b) => (
                <div key={b.id} className="friends-card friends-row">
                  <Person person={b} />
                  <button type="button" className="friends-btn" onClick={() => handleUnblockUser(b.id, b.username)}>
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          ))}
      </div>

      {/* Permissions Settings Modal */}
      {selectedFriendForSettings && (
        <FriendSettingsModal
          friend={selectedFriendForSettings}
          onClose={() => setSelectedFriendForSettings(null)}
          onSettingsUpdated={(updated) => {
            setFriends((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
          }}
          onFriendRemoved={(friendId) => {
            setFriends((prev) => prev.filter((f) => f.id !== friendId));
          }}
          onUserBlocked={(userId) => {
            setFriends((prev) => prev.filter((f) => f.id !== userId));
            loadBlocked();
          }}
        />
      )}
    </div>
  );
}
