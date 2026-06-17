"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";
import AuroraBackground from "@/components/AuroraBackground";
import MicButton from "@/components/MicButton";

// Assistant replies come back as markdown (bold tips, "***" section breaks,
// bullet lists, etc.) — render them properly instead of showing raw
// asterisks. User messages stay as plain pre-wrapped text since they're
// typed, not generated, and we don't want a stray "*" in someone's message
// to suddenly turn italic.
const MARKDOWN_PLUGINS = [remarkGfm, remarkBreaks];
function AssistantContent({ text }) {
  return (
    <div className="msg-markdown">
      <ReactMarkdown remarkPlugins={MARKDOWN_PLUGINS}>{text}</ReactMarkdown>
    </div>
  );
}

function formatPricePerMillion(pricing) {
  if (!pricing) return "";
  const inP = pricing.promptPerToken * 1_000_000;
  const outP = pricing.completionPerToken * 1_000_000;
  if (inP === 0 && outP === 0) return "Free";
  const fmt = (n) => (n < 0.01 ? n.toFixed(4) : n.toFixed(2));
  return `$${fmt(inP)} in / $${fmt(outP)} out per 1M tok`;
}

function relativeLabel(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const today = new Date();
  const isToday = d.toDateString() === today.toDateString();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const isYesterday = d.toDateString() === yesterday.toDateString();
  if (isToday) return "Today";
  if (isYesterday) return "Yesterday";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function MessageRow({ m, isStreaming }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current) return;
    gsap.fromTo(
      ref.current,
      { opacity: 0, y: 14, scale: 0.98 },
      { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: "power2.out" }
    );
    // Mount animation should only run once per bubble, not on every content update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={ref} className={`msg-row ${m.role}`}>
      <div>
        <div className="msg-bubble">
          {m.content ? (
            m.role === "assistant" ? (
              <AssistantContent text={m.content} />
            ) : (
              m.content
            )
          ) : isStreaming ? (
            "..."
          ) : (
            ""
          )}
        </div>
        {m.role === "assistant" && m.costUsd != null && m.costUsd > 0 && (
          <div className="msg-meta">${m.costUsd.toFixed(5)}</div>
        )}
      </div>
    </div>
  );
}

export default function ChatPage() {
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [models, setModels] = useState([]);
  const [modelsError, setModelsError] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(null); // null = unsaved new chat
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [usage, setUsage] = useState({ sessionUsd: 0, totalUsd: 0 });
  const [recapLoading, setRecapLoading] = useState(false);
  const [toast, setToast] = useState("");
  const [banner, setBanner] = useState("");
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState("");

  const messagesRef = useRef(null);
  const sidebarListRef = useRef(null);

  const showToast = useCallback((text) => {
    setToast(text);
    setTimeout(() => setToast(""), 3500);
  }, []);

  const refreshUsage = useCallback(async (sessionId) => {
    try {
      const qs = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
      const res = await fetch(`/api/usage${qs}`);
      const data = await res.json();
      setUsage({ sessionUsd: data.sessionUsd || 0, totalUsd: data.totalUsd || 0 });
    } catch {
      // non-critical, ignore
    }
  }, []);

  const refreshSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/sessions");
      const data = await res.json();
      setSessions(data.sessions || []);
      return data.sessions || [];
    } catch {
      return [];
    }
  }, []);

  const loadHistory = useCallback(async (sessionId) => {
    if (!sessionId) {
      setMessages([]);
      return;
    }
    try {
      const res = await fetch(`/api/chat/history?sessionId=${encodeURIComponent(sessionId)}`);
      const data = await res.json();
      setMessages(data.messages || []);
    } catch {
      setMessages([]);
    }
  }, []);

  // Initial load.
  useEffect(() => {
    (async () => {
      try {
        const meRes = await fetch("/api/auth/me");
        const meData = await meRes.json();
        setUser(meData.user || null);
      } catch {
        /* ignore */
      }

      try {
        const modelsRes = await fetch("/api/models");
        const modelsData = await modelsRes.json();
        if (!modelsRes.ok) {
          setModelsError(modelsData.error || "Couldn't load models.");
        } else {
          setModels(modelsData.models || []);
          setSelectedModel(modelsData.default || modelsData.models?.[0]?.id || "");
        }
      } catch {
        setModelsError("Couldn't reach the server to load models.");
      }

      const list = await refreshSessions();
      if (list.length > 0) {
        setSelectedSessionId(list[0].id);
        await loadHistory(list[0].id);
        await refreshUsage(list[0].id);
      } else {
        await refreshUsage(null);
      }
    })();
  }, [refreshSessions, loadHistory, refreshUsage]);

  // Smooth GSAP-driven scroll-to-bottom whenever messages change.
  useEffect(() => {
    const el = messagesRef.current;
    if (!el) return;
    gsap.to(el, { scrollTop: el.scrollHeight, duration: 0.45, ease: "power2.out" });
  }, [messages]);

  // Staggered sidebar entrance whenever the session list changes shape.
  useEffect(() => {
    if (!sidebarListRef.current) return;
    const items = sidebarListRef.current.querySelectorAll(".session-item");
    if (items.length === 0) return;
    gsap.fromTo(
      items,
      { opacity: 0, x: -10 },
      { opacity: 1, x: 0, duration: 0.35, ease: "power2.out", stagger: 0.04 }
    );
  }, [sessions.length]);

  function startNewChat() {
    setSelectedSessionId(null);
    setMessages([]);
    setBanner("");
    refreshUsage(null);
  }

  async function selectSession(id) {
    if (id === selectedSessionId) return;
    setSelectedSessionId(id);
    setBanner("");
    await loadHistory(id);
    await refreshUsage(id);
  }

  function beginRename(session) {
    setRenamingId(session.id);
    setRenameValue(session.title);
  }

  async function commitRename() {
    const id = renamingId;
    const title = renameValue.trim();
    setRenamingId(null);
    if (!id || !title) return;
    try {
      const res = await fetch(`/api/chat/sessions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) throw new Error("Rename failed");
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title } : s)));
    } catch {
      showToast("Couldn't rename that chat.");
    }
  }

  async function deleteSession(id) {
    try {
      const res = await fetch(`/api/chat/sessions/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      const wasSelected = id === selectedSessionId;
      const remaining = await refreshSessions();
      if (wasSelected) {
        if (remaining.length > 0) {
          setSelectedSessionId(remaining[0].id);
          await loadHistory(remaining[0].id);
          await refreshUsage(remaining[0].id);
        } else {
          startNewChat();
        }
      }
    } catch {
      showToast("Couldn't delete that chat.");
    }
  }

  async function sendMessage() {
    const text = input.trim();
    if (!text || isStreaming) return;
    if (!selectedModel) {
      setBanner("No model selected — check that OPENROUTER_API_KEY is set in .env.");
      return;
    }

    setBanner("");
    setInput("");
    setIsStreaming(true);

    const userMsg = { id: `local-${Date.now()}`, role: "user", content: text, createdAt: new Date().toISOString() };
    const assistantMsg = { id: `local-${Date.now() + 1}`, role: "assistant", content: "", model: selectedModel };
    setMessages((prev) => [...prev, userMsg, assistantMsg]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, model: selectedModel, sessionId: selectedSessionId || undefined }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "The bot couldn't respond. Try again.");
      }

      const newSessionId = res.headers.get("X-Session-Id");
      const isNewSession = newSessionId && newSessionId !== selectedSessionId;
      if (isNewSession) setSelectedSessionId(newSessionId);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { ...next[next.length - 1], content: acc };
          return next;
        });
      }

      await refreshSessions();
      refreshUsage(newSessionId || selectedSessionId);
    } catch (e) {
      setBanner(e.message || "Something went wrong.");
      setMessages((prev) => prev.slice(0, -1)); // drop the empty assistant placeholder
    } finally {
      setIsStreaming(false);
    }
  }

  function onComposerKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  function onMicResult(transcript) {
    setInput(transcript);
  }

  async function sendRecap() {
    if (!selectedSessionId) {
      showToast("Start chatting first, then send the recap.");
      return;
    }
    setRecapLoading(true);
    try {
      const res = await fetch("/api/recap/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: selectedSessionId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't send the recap.");
      showToast(`Recap emailed to ${user?.email || "your inbox"}.`);
    } catch (e) {
      showToast(e.message || "Couldn't send the recap.");
    } finally {
      setRecapLoading(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const currentModel = models.find((m) => m.id === selectedModel);
  const selectedSession = sessions.find((s) => s.id === selectedSessionId);

  return (
    <div className="app-shell">
      <AuroraBackground />
      <aside className="sidebar">
        <div className="sidebar-title">English Speaking Coach</div>
        <button className="new-chat-btn" onClick={startNewChat}>
          <span className="new-chat-plus">+</span> New chat
        </button>
        <div className="day-list" ref={sidebarListRef}>
          {sessions.length === 0 && <div className="session-empty">No chats yet — say hello!</div>}
          {sessions.map((s) => (
            <div key={s.id} className={`session-item ${s.id === selectedSessionId ? "active" : ""}`}>
              {renamingId === s.id ? (
                <input
                  className="session-rename-input"
                  autoFocus
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitRename();
                    if (e.key === "Escape") setRenamingId(null);
                  }}
                />
              ) : (
                <button className="session-btn" onClick={() => selectSession(s.id)} title={s.title}>
                  <span className="session-title">{s.title}</span>
                  <span className="session-date">{relativeLabel(s.updatedAt)}</span>
                </button>
              )}
              <div className="session-actions">
                <button
                  className="session-icon-btn"
                  title="Rename"
                  onClick={() => beginRename(s)}
                  aria-label="Rename chat"
                >
                  ✎
                </button>
                <button
                  className="session-icon-btn danger"
                  title="Delete"
                  onClick={() => deleteSession(s.id)}
                  aria-label="Delete chat"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="sidebar-footer">
          {user && (
            <>
              <div>{user.name}</div>
              <div className="user-email">{user.email}</div>
            </>
          )}
          <button className="btn-link" onClick={logout}>
            Log out
          </button>
        </div>
      </aside>

      <main className="chat-main">
        <div className="chat-header">
          <div className="model-select-wrap">
            <select
              className="model-select"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
            >
              {models.length === 0 && <option value="">No models available</option>}
              {models.map((m) => (
                <option key={m.id} value={m.id} title={m.blurb || ""}>
                  {m.name}
                </option>
              ))}
            </select>
            {currentModel && (
              <span className="model-price" title={currentModel.blurb || ""}>
                {formatPricePerMillion(currentModel.pricing)}
              </span>
            )}
            {currentModel?.blurb && <span className="model-blurb">{currentModel.blurb}</span>}
          </div>

          <div className="model-select-wrap">
            <span className="cost-indicator">
              {selectedSession ? selectedSession.title : "New chat"}: ${usage.sessionUsd.toFixed(4)} · Total: $
              {usage.totalUsd.toFixed(4)}
            </span>
            <button className="recap-btn" onClick={sendRecap} disabled={recapLoading || messages.length === 0}>
              {recapLoading ? "Sending..." : "Email me this recap"}
            </button>
          </div>
        </div>

        {(banner || modelsError) && <div className="banner">{banner || modelsError}</div>}

        <div className="messages" ref={messagesRef}>
          <div className="messages-inner">
            {messages.length === 0 && (
              <div className="empty-state">
                <h2>Say anything.</h2>
                <p>
                  Tell me about your day, an opinion, anything on your mind — I&apos;ll chat naturally and slip in
                  corrections, vocabulary, and fluency tips as we go.
                </p>
              </div>
            )}
            {messages.map((m) => (
              <MessageRow key={m.id} m={m} isStreaming={isStreaming} />
            ))}
          </div>
        </div>

        <div className="composer">
          <div className="composer-inner">
            <textarea
              rows={1}
              placeholder="Type or speak a message... (Enter to send, Shift+Enter for a new line)"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onComposerKeyDown}
              disabled={isStreaming}
            />
            <MicButton onResult={onMicResult} disabled={isStreaming} />
            <button className="send-btn" onClick={sendMessage} disabled={isStreaming || !input.trim()}>
              Send
            </button>
          </div>
        </div>
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
