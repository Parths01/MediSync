import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, X, ArrowRight } from "lucide-react";
import "./global-search-tools.css";

type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Match = {
  category: string;
  id: number | string;
  title: string;
  subtitle: string;
  href: string;
  isDemo: boolean;
};
type Results = {
  items: Match[];
  page: number;
  limit: number;
  hasMore: boolean;
};
type Scope = "public" | "private";
const publicCategories = [
  "all",
  "doctor",
  "hospital",
  "pharmacy",
  "laboratory",
  "insurer",
  "medicine",
  "lab_test",
  "article",
];
const privateCategories = [
  "all",
  "appointment",
  "record",
  "reminder",
  "support",
];
const labels: Record<string, string> = {
  all: "All categories",
  doctor: "Doctors",
  hospital: "Hospitals",
  pharmacy: "Pharmacies",
  laboratory: "Laboratories",
  insurer: "Insurers",
  medicine: "Medicine catalog",
  lab_test: "Laboratory tests",
  article: "Platform help",
  appointment: "Appointments",
  record: "Personal notes",
  reminder: "Reminders",
  support: "Support",
};
const hrefMap: Record<string, string> = {
  doctor: "/doctors",
  hospital: "/hospitals",
  pharmacy: "/pharmacy",
  laboratory: "/laboratory",
  insurer: "/dashboard/insurance",
  medicine: "/pharmacy",
  lab_test: "/laboratory",
  appointment: "/dashboard/appointments",
  record: "/dashboard/records",
  reminder: "/dashboard/reminders",
  support: "/dashboard/support",
};
function safeHref(result: Match, scope: Scope) {
  if (
    !(scope === "private" ? privateCategories : publicCategories).includes(
      result.category,
    )
  )
    return null;
  if (result.category === "article")
    return /^\/help\/[1-9]\d*$/.test(result.href) ? result.href : null;
  return hrefMap[result.category] === result.href ? result.href : null;
}
export function GlobalSearchTools({
  api,
  privateEnabled,
}: {
  api: Api;
  privateEnabled: boolean;
}) {
  const navigate = useNavigate(),
    trigger = useRef<HTMLButtonElement>(null),
    dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false),
    [scope, setScope] = useState<Scope>("public"),
    [category, setCategory] = useState("all"),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1),
    [expanded, setExpanded] = useState(false);
  const [data, setData] = useState<Results | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const sequence = useRef(0);
  function close() {
    sequence.current++;
    setOpen(false);
    setQuery("");
    setScope("public");
    setCategory("all");
    setPage(1);
    setExpanded(false);
    setData(null);
    setError("");
    setLoading(false);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    const d = dialog.current;
    if (open) {
      if (d && !d.open) d.showModal();
      input.current?.focus();
    } else if (d?.open) {
      d.close();
      trigger.current?.focus();
    }
  }, [open]);
  useEffect(() => {
    if (!privateEnabled && scope === "private") {
      sequence.current++;
      setScope("public");
      setCategory("all");
      setQuery("");
      setData(null);
      setPage(1);
      setExpanded(false);
    }
  }, [privateEnabled, scope]);
  useEffect(() => {
    const seq = ++sequence.current,
      q = query.trim();
    setData(null);
    setError("");
    setLoading(false);
    if (!open || q.length < 2 || (scope === "private" && !privateEnabled))
      return;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q,
          category,
          page: String(page),
          limit: expanded ? "10" : "5",
        });
        const result = await api<Results>(
          (scope === "private" ? "/search/private" : "/search") + "?" + params,
        );
        if (seq === sequence.current) setData(result);
      } catch (e) {
        if (seq === sequence.current)
          setError(e instanceof Error ? e.message : "Search unavailable.");
      } finally {
        if (seq === sequence.current) setLoading(false);
      }
    }, 260);
    return () => {
      window.clearTimeout(timer);
      sequence.current++;
    };
  }, [open, query, scope, privateEnabled, category, page, expanded, api]);
  function moveFocus(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const items = Array.from(
      dialog.current?.querySelectorAll<HTMLButtonElement>(
        ".global-search-item:not(:disabled)",
      ) || [],
    );
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    if (current === -1) {
      if (e.target !== input.current) return;
      e.preventDefault();
      (e.key === "ArrowDown" ? items[0] : items.at(-1))?.focus();
      return;
    }
    e.preventDefault();
    const target = current + (e.key === "ArrowDown" ? 1 : -1);
    if (target < 0 || target >= items.length) input.current?.focus();
    else items[target].focus();
  }
  return (
    <>
      <button
        type="button"
        className="button outline global-search-trigger"
        ref={trigger}
        aria-keyshortcuts="Control+K Meta+K"
        title="Keyboard shortcut: Control or Command + K"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Search size={18} aria-hidden="true" />
        <span className="global-search-text">Search</span>
      </button>
      <dialog
        className="global-search-dialog"
        ref={dialog}
        aria-labelledby="global-search-heading"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onKeyDown={moveFocus}
      >
        <div className="global-search-heading">
          <div>
            <span className="kicker">Actual directory results</span>
            <h2 id="global-search-heading">Search MediSync</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Close search"
            onClick={close}
          >
            <X />
          </button>
        </div>
        <p>
          Search listed directory entries or your own synthetic workspace. No
          location tracking or map service is used.
        </p>
        <form
          className="global-search-filter"
          onSubmit={(e) => {
            e.preventDefault();
            setExpanded(true);
            setPage(1);
          }}
        >
          {privateEnabled && (
            <label>
              Search scope
              <select
                value={scope}
                aria-label="Search scope"
                onChange={(e) => {
                  setScope(e.target.value as Scope);
                  setCategory("all");
                  setQuery("");
                  setPage(1);
                  setExpanded(false);
                }}
              >
                <option value="public">Public directory</option>
                <option value="private">My private workspace</option>
              </select>
            </label>
          )}
          <label>
            Category
            <select
              aria-label="Search category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
                setExpanded(false);
              }}
            >
              {(scope === "private" ? privateCategories : publicCategories).map(
                (c) => (
                  <option key={c} value={c}>
                    {labels[c]}
                  </option>
                ),
              )}
            </select>
          </label>
          <label className="global-search-input">
            Search terms
            <input
              ref={input}
              value={query}
              autoComplete="off"
              maxLength={100}
              placeholder={
                scope === "private"
                  ? "Search titles in your own workspace"
                  : "Search names, specialties or cities"
              }
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
                setExpanded(false);
              }}
            />
          </label>
          <button
            className="button primary"
            disabled={query.trim().length < 2}
            type="submit"
          >
            Search results
          </button>
        </form>
        <div className="global-search-status" aria-live="polite" role="status">
          {query.trim().length < 2
            ? "Enter at least two characters."
            : loading
              ? "Searching…"
              : data
                ? data.items.length === 0
                  ? "No matching results."
                  : data.items.length +
                    " matching result" +
                    (data.items.length === 1 ? "" : "s") +
                    (expanded ? " on this page." : " in suggestions.")
                : ""}
        </div>
        {error && (
          <div className="feedback error" role="alert">
            {error}
          </div>
        )}
        {data && data.items.length > 0 && (
          <ul
            className="global-search-list"
            aria-label={expanded ? "Search results" : "Search suggestions"}
          >
            {data.items.map((r) => {
              const href = safeHref(r, scope);
              return (
                <li key={r.category + ":" + r.id}>
                  <button
                    type="button"
                    className="global-search-item"
                    disabled={!href}
                    onClick={() => {
                      if (href) {
                        close();
                        navigate(href);
                      }
                    }}
                  >
                    <div>
                      <strong>{r.title}</strong>
                      <small>
                        {labels[r.category] || r.category} · {r.subtitle}
                      </small>
                      {r.isDemo && <span className="badge">Demo</span>}
                    </div>
                    <ArrowRight size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {data &&
          data.hasMore &&
          (!expanded ? (
            <button
              className="button outline"
              onClick={() => {
                setExpanded(true);
                setPage(1);
              }}
            >
              Show more search results
            </button>
          ) : null)}
        {expanded && data && (
          <div className="global-search-pagination">
            <button
              className="button outline"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous page
            </button>
            <span>Page {page}</span>
            <button
              className="button outline"
              disabled={!data.hasMore || page >= 20 || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next page
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}
