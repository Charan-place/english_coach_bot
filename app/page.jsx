"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";

function toLocalDay(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDayLabel(day) {
  const today = toLocalDay();
  const yesterday = toLocalDay(new Date(Date.now() - 86400000));
  if (day === today) return "Today";
  if (day === yesterday) return "Yesterday";
  return day;
}

function formatPricePerMillion(pricing) {
  if (!pricing) return "";
  const inP = pricing.promptPerToken * 1_000_000;
  const outP = pricing.completionPerToken * 1_000_000;
  if (inP === 0 && outP === 0) return "Free";
  const fmt = (n) => (n < 0.01 ? n.toFixed(4) : n.toFixed(2));
  return `$${fmt(inP)} in / $${fmt(outP)} out per 1M tok`;
}

export default function ChatPage() {
  const router = useRouter();
  const today = toLocalDay();

  const [user, setUser] = useState(null);
  const [models, setModels] = useState([]);
  const [modelsError, setModelsError] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [days, setDays] = useState([]);
  const [selectedDay, setSelectedDay] = useState(today);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [usage, setUsage] = useState({ selectedDayUsd: 0, totalUsd: 0 });
  const [recapLoading, setRecapLoading] = useState(false);
  const [toast, setToast] = useState("");
  const [banner, setBanner] = useState("");

  const messagesEndRef = useRef(null);

  const showToast = useCallback((text) => {
    setToast(text);
    setTimeout(() => setToast(""), 3500);
  }, []);

  const refreshUsage = useCallback(async (day) => {
    try {
      const res = await fetch(`/api/usage?day=${encodeURIComponent(day)}`);
      const data = await res.json();
      setUsage({ selectedDayUsd: data.todayUsd || 0, totalUsd: data.totalUsd || 0 });
    } catch {
      // non-critical, ignore
    }
  }, []);

  const refreshDays = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/days");
      const data = await res.json();
      const list = data.days || [];
      if (!list.find((d) => d.day === today)) {
        list.unshift({ day: today, count: 0 });
      }
      setDays(list);
    } catch {
      // non-critical, ignore
    }
  }, [today]);

  const loadHistory = useCallback(async (day) => {
    try {
      const res = await fetch(`/api/chat/history?day=${encodeURIComponent(day)}`);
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

      await refreshDays();
      await loadHistory(today);
      await refreshUsage(today);
    })();
  }, [refreshDays, loadHistory, refreshUsage, today]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function selectDay(day) {
    setSelectedDay(day);
    setBanner("");
    await loadHistory(day);
    await refreshUsage(day);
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
        body: JSON.stringify({ message: text, model: selectedModel, day: selectedDay }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "The bot couldn't respond. Try again.");
      }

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

      if (selectedDay === today) {
        refreshDays();
      }
      refreshUsage(selectedDay);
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

  async function sendRecap() {
    setRecapLoading(true);
    try {
      const res = await fetch("/api/recap/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: selectedDay }),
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

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-title">English Speaking Coach</div>
        <div className="day-list">
          {days.map((d) => (
            <button
              key={d.day}
              className={`day-item ${d.day === selectedDay ? "active" : ""}`}
              onClick={() => selectDay(d.day)}
            >
              {formatDayLabel(d.day)}
            </button>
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
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            {currentModel && <span className="model-price">{formatPricePerMillion(currentModel.pricing)}</span>}
          </div>

          <div className="model-select-wrap">
            <span className="cost-indicator">
              {formatDayLabel(selectedDay)}: ${usage.selectedDayUsd.toFixed(4)} · Total: ${usage.totalUsd.toFixed(4)}
            </span>
            <button className="recap-btn" onClick={sendRecap} disabled={recapLoading || messages.length === 0}>
              {recapLoading ? "Sending..." : "Email me today's recap"}
            </button>
          </div>
        </div>

        {(banner || modelsError) && <div className="banner">{banner || modelsError}</div>}

        <div className="messages">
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
              <div key={m.id} className={`msg-row ${m.role}`}>
                <div>
                  <div className="msg-bubble">{m.content || (isStreaming ? "..." : "")}</div>
                  {m.role === "assistant" && m.costUsd != null && m.costUsd > 0 && (
                    <div className="msg-meta">${m.costUsd.toFixed(5)}</div>
                  )}
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>
        </div>

        <div className="composer">
          <div className="composer-inner">
            <textarea
              rows={1}
              placeholder="Type a message... (Enter to send, Shift+Enter for a new line)"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onComposerKeyDown}
              disabled={isStreaming}
            />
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
