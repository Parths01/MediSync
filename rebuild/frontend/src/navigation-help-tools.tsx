import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./navigation-help-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Topic =
  "appointments" | "account" | "privacy" | "records" | "delivery" | "security";
type Item = {
  id: number;
  topic: Topic;
  response: string;
  version: 1;
  sources: { id: number; title: string }[];
  createdAt: string;
};
type History = { items: Item[]; page: number; limit: number; hasMore: boolean };
const root = "/demo-navigation-help";
const labels: Record<Topic, string> = {
  appointments: "Fictional appointment navigation",
  account: "Account and profile navigation",
  privacy: "Sharing and privacy navigation",
  records: "Personal record navigation",
  delivery: "In-app update navigation",
  security: "Security and sessions navigation",
};
// A bounded local alias table only. Never send, save or log the typed phrase.
const questionTopics: Record<string, Topic> = {
  "how do i book an appointment": "appointments",
  "how do i view my appointments": "appointments",
  "how do i manage my account": "account",
  "how do i edit my profile": "account",
  "how do i manage my privacy settings": "privacy",
  "how do i revoke sharing access": "privacy",
  "how do i view my records": "records",
  "how do i find my personal notes": "records",
  "how do i view my notifications": "delivery",
  "how do i manage notification settings": "delivery",
  "how do i manage account security": "security",
  "how do i view my sessions": "security",
};
const localTopic = (value: string): Topic | undefined => {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, " ").replace(/[?!.]+$/, "").trim();
  return Object.prototype.hasOwnProperty.call(questionTopics, normalized) ? questionTopics[normalized] : undefined;
};
const time = (s: string) =>
  new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
function ItemCard({
  item,
  busy,
  remove,
}: {
  item: Item;
  busy: boolean;
  remove: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <article
      className="nh-card"
      aria-label={"Saved navigation help " + item.id}
    >
      <h3>{labels[item.topic]}</h3>
      <small>
        Fixed response version {item.version} · {time(item.createdAt)} IST
      </small>
      <p>{item.response}</p>
      <h4>Current reviewed related platform help</h4>
      {item.sources.length ? (
        <ul className="nh-links">
          {item.sources
            .filter((s) => /^[1-9][0-9]{0,15}$/.test(String(s.id)))
            .map((s) => (
              <li key={s.id}>
                <Link to={"/help/" + s.id}>{s.title}</Link>
              </li>
            ))}
        </ul>
      ) : (
        <p>
          No current related published reference. This fixed response is general
          navigation guidance, not official policy or clinical advice.
        </p>
      )}
      {confirm ? (
        <form
          className="nh-form"
          aria-label="Confirm navigation history deletion"
          onSubmit={(e) => {
            e.preventDefault();
            remove();
          }}
        >
          <p>Remove this private saved response from your own history.</p>
          <div className="nh-actions">
            <button className="button primary" disabled={busy}>
              Confirm delete saved response
            </button>
            <button
              type="button"
              className="button outline"
              onClick={() => setConfirm(false)}
            >
              Keep saved response
            </button>
          </div>
        </form>
      ) : (
        <button
          className="button outline"
          disabled={busy}
          onClick={() => setConfirm(true)}
        >
          Delete saved response
        </button>
      )}
    </article>
  );
}
export function NavigationHelpTools({ api }: { api: Api }) {
  const [topic, setTopic] = useState<Topic>("appointments"),
    [question, setQuestion] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [clear, setClear] = useState(false),
    [clearConfirmed, setClearConfirmed] = useState(false),
    [page, setPage] = useState(1),
    [data, setData] = useState<History | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    setData(null);
    setError("");
    try {
      const result = await api<History>(
        root + "?" + new URLSearchParams({ page: String(page), limit: "20" }),
      );
      if (seq.current === n) setData(result);
    } catch (e) {
      if (seq.current === n)
        setError(
          e instanceof Error
            ? e.message
            : "Unable to load private navigation history.",
        );
    } finally {
      if (seq.current === n) setLoading(false);
    }
  }, [api, page]);
  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load]);
  async function request(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmed || busy) return;
    const selectedTopic = question.trim() ? localTopic(question) : topic;
    // Discard input before performing any network operation, even when rejected.
    setQuestion("");
    setError("");
    setSuccess("");
    if (!selectedTopic) {
      setConfirmed(false);
      setError("That question is not in the fixed platform navigation allowlist. Choose a listed topic. Medical or other free-text questions are not sent or saved.");
      return;
    }
    setTopic(selectedTopic);
    setBusy(true);
    try {
      await api<Item>(root, "POST", { topic: selectedTopic, confirmedTraining: true });
      setConfirmed(false);
      if (page !== 1) setPage(1);
      else await load();
      setSuccess("Fixed navigation response saved privately.");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to record navigation response.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function remove(id?: number) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(root + (id === undefined ? "" : "/" + id), "DELETE", {
        confirmedTraining: true,
      });
      setClear(false);
      setClearConfirmed(false);
      if (id === undefined && page !== 1) setPage(1);
      else await load();
      setSuccess(
        id === undefined
          ? "Private navigation history cleared."
          : "Saved navigation response deleted.",
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to delete private navigation history.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel nh-panel" aria-labelledby="nh-title">
      <div className="nh-heading">
        <div>
          <span className="kicker">Fixed platform guidance</span>
          <h2 id="nh-title">Private navigation help</h2>
        </div>
        <button
          className="button outline"
          disabled={busy || loading}
          onClick={() => void load()}
        >
          Refresh private navigation history
        </button>
      </div>
      <p>
        Choose a fixed nonclinical platform navigation topic. Your response is
        saved privately, with only currently available reviewed related platform
        articles as independent references, not verification of the fixed
        response. Optional typed questions are matched locally to exact fixed
        platform phrases; the typed words are never sent or saved. No general
        free-text chat, external AI/Gemini, actual clinical advice, diagnosis,
        policy guarantee, or automatic action. You can remove
        individual or all saved responses.
      </p>
      {error && (
        <p className="nh-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="nh-success" role="status">
          {success}
        </p>
      )}
      <form
        className="nh-form"
        aria-label="Request fixed navigation help"
        onSubmit={request}
      >
        <label>
          Optional fixed platform question
          <input
            type="text"
            aria-label="Optional fixed platform question"
            autoComplete="off"
            spellCheck={false}
            maxLength={100}
            value={question}
            onChange={(e) => {
              const text = e.target.value;
              setQuestion(text);
              const match = localTopic(text);
              if (match) setTopic(match);
            }}
            disabled={busy}
            placeholder="How do I book an appointment?"
          />
          <small>Use a listed phrase such as “How do I manage my account?” or choose a topic below. Never enter personal or medical information.</small>
        </label>
        {question.trim() && localTopic(question) && (
          <p role="status">Recognized fixed topic: {labels[localTopic(question)!]}</p>
        )}
        <label>
          Platform navigation topic
          <select
            aria-label="Platform navigation topic"
            value={topic}
            onChange={(e) => {setTopic(e.target.value as Topic);setQuestion("");}}
            disabled={busy}
          >
            {Object.entries(labels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="nh-check">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            disabled={busy}
          />
          I confirm I want to save this fixed fictional platform guidance in my
          private history.
        </label>
        <button className="button primary" disabled={busy || !confirmed}>
          Get fixed navigation help
        </button>
      </form>
      <div className="nh-heading">
        <h3>Your saved navigation responses</h3>
        <button
          className="button outline"
          disabled={busy || loading || !data?.items.length}
          onClick={() => {
            setClear((v) => !v);
            setClearConfirmed(false);
          }}
        >
          {clear
            ? "Close clear history confirmation"
            : "Clear saved navigation history"}
        </button>
      </div>
      {clear && (
        <form
          className="nh-form"
          aria-label="Confirm clear navigation history"
          onSubmit={(e) => {
            e.preventDefault();
            if (clearConfirmed) void remove();
          }}
        >
          <label className="nh-check">
            <input
              type="checkbox"
              checked={clearConfirmed}
              onChange={(e) => setClearConfirmed(e.target.checked)}
              disabled={busy}
            />
            I confirm I want to delete all of my saved private navigation
            responses.
          </label>
          <button className="button primary" disabled={busy || !clearConfirmed}>
            Confirm clear all navigation history
          </button>
        </form>
      )}
      {loading ? (
        <p role="status">Loading private navigation history…</p>
      ) : data?.items.length ? (
        <div className="nh-list">
          {data.items.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              busy={busy}
              remove={() => void remove(item.id)}
            />
          ))}
        </div>
      ) : (
        <p>No saved navigation responses.</p>
      )}
      {data && (
        <div className="nh-actions">
          <button
            className="button outline"
            disabled={busy || loading || page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous navigation responses
          </button>
          <span>Page {page}</span>
          <button
            className="button outline"
            disabled={busy || loading || !data.hasMore}
            onClick={() => setPage((p) => p + 1)}
          >
            More navigation responses
          </button>
        </div>
      )}
    </section>
  );
}
