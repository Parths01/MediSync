import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery as usePublicQuery,
} from "@tanstack/react-query";
import "./advanced-search-tools.css";
type Api = <T>(
  path: string,
  method?: string,
  data?: unknown,
  signal?: AbortSignal,
) => Promise<T>;
type Result = {
  id: number | string;
  category: string;
  title: string;
  subtitle: string;
  href: string;
  distanceKm: number | null;
  illustrativeFeePaise: number | null;
  rating: number | null;
  available: boolean | null;
  relevance: number;
};
type Results = {
  items: Result[];
  page: number;
  limit: number;
  hasMore: boolean;
  notice?: string;
};
type Options = {
  cities: { city: string }[];
  categories: string[];
  specialties: { id: number | string; name: string }[];
};
type Recent = {
  category: string;
  itemId: number | string;
  title: string;
  savedAt: string;
};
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
const publicCategories = [
  "doctor",
  "hospital",
  "pharmacy",
  "laboratory",
  "insurer",
  "medicine",
  "lab_test",
  "article",
];
const privateCategories = ["appointment", "record", "reminder", "support"];
const hrefs: Record<string, string> = {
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
function safeHref(item: Result, scope: "public" | "private") {
  if (
    !(scope === "public" ? publicCategories : privateCategories).includes(
      item.category,
    )
  )
    return null;
  if (item.category === "article")
    return /^\/help\/[1-9]\d*$/.test(item.href) ? item.href : null;
  return item.href === hrefs[item.category] ? item.href : null;
}
const initial = {
  q: "",
  category: "all",
  sort: "relevance",
  city: "",
  originCity: "",
  maxDistanceKm: "",
  specialty: "",
  maxFeePaise: "",
  minRating: "",
  language: "",
  consultationType: "",
  availableOnly: false,
};
type Query = typeof initial;
type SearchProps = { api: Api; privateEnabled: boolean; saveEnabled: boolean };
export function AdvancedSearchTools(props: SearchProps) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: 15_000,
            gcTime: 0,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <AdvancedSearchContent {...props} />
    </QueryClientProvider>
  );
}
function AdvancedSearchContent({
  api,
  privateEnabled,
  saveEnabled,
}: SearchProps) {
  const nav = useNavigate(),
    dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    seq = useRef(0),
    recentsSeq = useRef(0);
  const [open, setOpen] = useState(false),
    [scope, setScope] = useState<"public" | "private">("public");
  // Only public taxonomy participates in this query client. Account recents,
  // search results and all private state remain uncached and independently scoped.
  const optionQuery = usePublicQuery({
    queryKey: ["fictional-public-taxonomy"],
    queryFn: ({ signal }) =>
      api<Options>("/demo-advanced-search/options", "GET", undefined, signal),
    enabled: open,
  });
  const options = optionQuery.isError ? null : (optionQuery.data ?? null),
    optionsLoading = open && optionQuery.isFetching,
    optionsError = optionQuery.isError
      ? "Advanced public filter options unavailable."
      : "";
  const [draft, setDraft] = useState<Query>(initial),
    [applied, setApplied] = useState<Query | null>(null),
    [data, setData] = useState<Results | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [recent, setRecent] = useState<Recent[]>([]),
    [recentLoading, setRecentLoading] = useState(false),
    [recentError, setRecentError] = useState(""),
    [busy, setBusy] = useState(false);
  const close = () => {
    seq.current++;
    recentsSeq.current++;
    setOpen(false);
    setScope("public");
    setDraft(initial);
    setApplied(null);
    setData(null);
    setError("");
    setSuccess("");
    setRecent([]);
    dialog.current?.close();
    trigger.current?.focus();
  };
  function show() {
    setOpen(true);
    dialog.current?.showModal();
  }
  async function loadRecent() {
    if (!saveEnabled) return;
    const r = ++recentsSeq.current;
    setRecentLoading(true);
    setRecentError("");
    try {
      const result = await api<{ items: Recent[] }>(
        "/demo-advanced-search/recents",
      );
      if (r === recentsSeq.current) setRecent(result.items);
    } catch {
      if (r === recentsSeq.current)
        setRecentError("Unable to load your saved public suggestions.");
    } finally {
      if (r === recentsSeq.current) setRecentLoading(false);
    }
  }
  useEffect(() => {
    if (open && scope === "public" && saveEnabled) void loadRecent();
    return () => {
      recentsSeq.current++;
    };
  }, [open, scope, saveEnabled]);
  function switchScope(next: "public" | "private") {
    seq.current++;
    setScope(next);
    setDraft(initial);
    setApplied(null);
    setData(null);
    setError("");
    setSuccess("");
    setLoading(false);
  }
  async function search(q: Query, page = 1) {
    const trimmed = q.q.trim();
    if (
      (trimmed && trimmed.length < 2) ||
      (scope === "private" && trimmed.length < 2)
    ) {
      setError("Enter at least two characters for a text search.");
      return;
    }
    if (
      scope === "public" &&
      (q.maxDistanceKm || q.sort === "distance") &&
      !q.originCity
    ) {
      setError("Choose an illustrative origin city before setting distance.");
      return;
    }
    const attempt = ++seq.current;
    setLoading(true);
    setError("");
    setSuccess("");
    setData(null);
    const params = new URLSearchParams({
      category: q.category,
      page: String(page),
      limit: "10",
    });
    if (trimmed) params.set("q", trimmed);
    if (scope === "public") {
      params.set("sort", q.sort);
      for (const k of [
        "city",
        "originCity",
        "maxDistanceKm",
        "specialty",
        "maxFeePaise",
        "minRating",
        "language",
        "consultationType",
      ] as const)
        if (q[k] !== "") params.set(k, q[k]);
      if (q.availableOnly) params.set("availableOnly", "true");
    }
    try {
      const next = await api<Results>(
        (scope === "public"
          ? "/demo-advanced-search/public"
          : "/search/private") +
          "?" +
          params,
      );
      if (attempt === seq.current) {
        setData(next);
        setApplied({ ...q });
      }
    } catch (e) {
      if (attempt === seq.current)
        setError(
          e instanceof Error ? e.message : "Advanced search unavailable.",
        );
    } finally {
      if (attempt === seq.current) setLoading(false);
    }
  }
  async function saveSuggestion(item: Result) {
    if (!saveEnabled || scope !== "public" || busy) return;
    setBusy(true);
    setRecentError("");
    setSuccess("");
    try {
      await api("/demo-advanced-search/recents", "POST", {
        category: item.category,
        itemId: Number(item.id),
        confirmedPublic: true,
      });
      await loadRecent();
      setSuccess("Public suggestion saved privately.");
    } catch (e) {
      setRecentError(
        e instanceof Error ? e.message : "Unable to save public suggestion.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function clearSuggestions() {
    setBusy(true);
    setRecentError("");
    setSuccess("");
    try {
      await api("/demo-advanced-search/recents", "DELETE", {});
      await loadRecent();
      setSuccess("Saved public suggestions cleared.");
    } catch {
      setRecentError("Unable to clear suggestions.");
    } finally {
      setBusy(false);
    }
  }
  const field = (key: keyof Query, val: string | boolean) =>
    setDraft((old) => ({ ...old, [key]: val }));
  const providerFilters =
    scope === "public" &&
    (draft.category === "all" || draft.category === "doctor");
  return (
    <>
      <button
        type="button"
        className="button outline"
        ref={trigger}
        onClick={show}
      >
        Advanced search
      </button>
      <dialog
        className="as-dialog"
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        aria-labelledby="as-title"
      >
        {open && (
          <div className="as-panel">
            <div className="as-heading">
              <div>
                <span className="kicker">Directory exploration</span>
                <h2 id="as-title">Advanced search</h2>
              </div>
              <button type="button" className="button outline" onClick={close}>
                Close advanced search
              </button>
            </div>
            <p>
              Search actual eligible synthetic public directory and published
              help entries. Distances use approximate illustrative city centers,
              never your location or clinic-to-home distance. Unknown values are
              excluded when bounded. No real provider, medical availability or
              pricing guarantee.
            </p>
            {privateEnabled && (
              <div
                className="as-actions"
                role="group"
                aria-label="Advanced search scope"
              >
                <button
                  className={
                    "button " + (scope === "public" ? "primary" : "outline")
                  }
                  aria-pressed={scope === "public"}
                  onClick={() => switchScope("public")}
                >
                  Public directory
                </button>
                <button
                  className={
                    "button " + (scope === "private" ? "primary" : "outline")
                  }
                  aria-pressed={scope === "private"}
                  onClick={() => switchScope("private")}
                >
                  Own private titles
                </button>
              </div>
            )}
            {scope === "private" && (
              <p>
                Search only your authorized own titles. No public suggestion
                saving or private query history.
              </p>
            )}
            {error && (
              <p role="alert" className="as-error">
                {error}
              </p>
            )}
            {optionsError && scope === "public" && (
              <p role="alert" className="as-error">
                {optionsError}
              </p>
            )}
            {success && (
              <p role="status" className="as-success">
                {success}
              </p>
            )}
            <form
              className="as-filters"
              aria-label="Advanced search filters"
              onSubmit={(e) => {
                e.preventDefault();
                void search(draft);
              }}
            >
              <label>
                Search text
                <input
                  type="search"
                  maxLength={100}
                  value={draft.q}
                  onChange={(e) => field("q", e.target.value)}
                  placeholder={
                    scope === "private" ? "Own title" : "Public directory terms"
                  }
                />
              </label>
              <label>
                Search category
                <select
                  aria-label="Advanced search category"
                  value={draft.category}
                  onChange={(e) => {
                    const category = e.target.value;
                    setDraft((old) => ({
                      ...old,
                      category,
                      ...(category !== "all" && category !== "doctor"
                        ? {
                            specialty: "",
                            maxFeePaise: "",
                            minRating: "",
                            language: "",
                            consultationType: "",
                            availableOnly: false,
                          }
                        : {}),
                    }));
                  }}
                >
                  <option value="all">All categories</option>
                  {(scope === "private"
                    ? privateCategories
                    : publicCategories
                  ).map((c) => (
                    <option key={c} value={c}>
                      {labels[c]}
                    </option>
                  ))}
                </select>
              </label>
              {scope === "public" && (
                <>
                  <label>
                    Result sort
                    <select
                      aria-label="Result sort"
                      value={draft.sort}
                      onChange={(e) => field("sort", e.target.value)}
                    >
                      {[
                        "relevance",
                        "distance",
                        "price",
                        "rating",
                        "title",
                      ].map((s) => (
                        <option key={s} value={s}>
                          {s === "distance"
                            ? "Illustrative city distance"
                            : s === "price"
                              ? "Illustrative fee"
                              : s[0].toUpperCase() + s.slice(1)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Destination city
                    <select
                      aria-label="Destination city"
                      value={draft.city}
                      onChange={(e) => field("city", e.target.value)}
                    >
                      <option value="">Any listed city</option>
                      {options?.cities.map((c) => (
                        <option key={c.city}>{c.city}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Illustrative origin city
                    <select
                      aria-label="Illustrative origin city"
                      value={draft.originCity}
                      onChange={(e) =>
                        setDraft((old) => ({
                          ...old,
                          originCity: e.target.value,
                          maxDistanceKm: e.target.value
                            ? old.maxDistanceKm
                            : "",
                        }))
                      }
                    >
                      <option value="">No origin selected</option>
                      {options?.cities.map((c) => (
                        <option key={c.city}>{c.city}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Maximum city distance (km)
                    <input
                      type="number"
                      min={1}
                      max={3000}
                      step={1}
                      disabled={!draft.originCity}
                      value={draft.maxDistanceKm}
                      onChange={(e) => field("maxDistanceKm", e.target.value)}
                    />
                  </label>
                  {providerFilters && (
                    <>
                      <label>
                        Doctor specialty
                        <select
                          aria-label="Doctor specialty"
                          value={draft.specialty}
                          onChange={(e) => field("specialty", e.target.value)}
                        >
                          <option value="">Any</option>
                          {options?.specialties.map((s) => (
                            <option key={s.id} value={s.name}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Maximum illustrative doctor fee (paise)
                        <input
                          type="number"
                          min={0}
                          max={100000}
                          step={1}
                          value={draft.maxFeePaise}
                          onChange={(e) => field("maxFeePaise", e.target.value)}
                        />
                      </label>
                      <label>
                        Minimum published training rating
                        <select
                          aria-label="Minimum published training rating"
                          value={draft.minRating}
                          onChange={(e) => field("minRating", e.target.value)}
                        >
                          <option value="">Any</option>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n} / 5
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Doctor language
                        <select
                          aria-label="Doctor language"
                          value={draft.language}
                          onChange={(e) => field("language", e.target.value)}
                        >
                          <option value="">Any</option>
                          {[
                            ["en", "English"],
                            ["hi", "Hindi"],
                            ["mr", "Marathi"],
                            ["gu", "Gujarati"],
                          ].map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Consultation mode
                        <select
                          aria-label="Consultation mode"
                          value={draft.consultationType}
                          onChange={(e) =>
                            field("consultationType", e.target.value)
                          }
                        >
                          <option value="">Any</option>
                          <option value="in_person">In person (demo)</option>
                          <option value="online">Online (demo)</option>
                        </select>
                      </label>
                      <label className="as-check">
                        <input
                          type="checkbox"
                          checked={draft.availableOnly}
                          onChange={(e) =>
                            field("availableOnly", e.target.checked)
                          }
                        />
                        Only doctors with current synthetic slots
                      </label>
                    </>
                  )}
                </>
              )}
              <button
                className="button primary"
                disabled={loading || (scope === "public" && optionsLoading)}
              >
                Run advanced search
              </button>
              <button
                type="button"
                className="button outline"
                onClick={() => {
                  seq.current++;
                  setDraft(initial);
                  setApplied(null);
                  setData(null);
                  setError("");
                  setLoading(false);
                }}
              >
                Reset search filters
              </button>
            </form>
            {loading ? (
              <p role="status">Searching actual eligible entries…</p>
            ) : data ? (
              <>
                <p>{data.notice}</p>
                {data.items.length ? (
                  <div className="as-list">
                    {data.items.map((r) => (
                      <article
                        key={r.category + ":" + r.id}
                        className="as-card"
                        aria-label={
                          "Advanced search result " + r.category + " " + r.id
                        }
                      >
                        <h3>{r.title}</h3>
                        <small>{labels[r.category] || r.category}</small>
                        <p>{r.subtitle}</p>
                        {scope === "public" && (
                          <p>
                            City-center distance:{" "}
                            {r.distanceKm == null
                              ? "Unknown"
                              : r.distanceKm + " km"}{" "}
                            · Illustrative fee:{" "}
                            {r.illustrativeFeePaise == null
                              ? "Unknown"
                              : new Intl.NumberFormat("en-IN", {
                                  style: "currency",
                                  currency: "INR",
                                }).format(r.illustrativeFeePaise / 100)}{" "}
                            · Training rating:{" "}
                            {r.rating == null ? "Unknown" : r.rating + " / 5"} ·
                            Synthetic slots:{" "}
                            {r.available == null
                              ? "Unknown"
                              : r.available
                                ? "Available"
                                : "Unavailable"}
                          </p>
                        )}
                        <div className="as-actions">
                          {safeHref(r, scope) && (
                            <button
                              className="button outline"
                              onClick={() => {
                                const href = safeHref(r, scope);
                                close();
                                if (href) nav(href);
                              }}
                            >
                              Open matching section
                            </button>
                          )}
                          {scope === "public" && saveEnabled && (
                            <button
                              className="button outline"
                              disabled={
                                busy ||
                                recent.some(
                                  (x) =>
                                    x.category === r.category &&
                                    String(x.itemId) === String(r.id),
                                )
                              }
                              onClick={() => void saveSuggestion(r)}
                            >
                              Save public suggestion
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p>No matching authorized entries.</p>
                )}
                {applied && (
                  <div className="as-actions">
                    <button
                      className="button outline"
                      disabled={data.page <= 1}
                      onClick={() => void search(applied, data.page - 1)}
                    >
                      Previous search results
                    </button>
                    <span>Page {data.page}</span>
                    <button
                      className="button outline"
                      disabled={!data.hasMore}
                      onClick={() => void search(applied, data.page + 1)}
                    >
                      More search results
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p>Choose filters to search.</p>
            )}
            {scope === "public" && saveEnabled && (
              <section
                aria-label="Saved public suggestions"
                className="as-panel"
              >
                <div className="as-heading">
                  <h3>Saved public suggestions</h3>
                  <button
                    className="button outline"
                    disabled={busy || recentLoading || !recent.length}
                    onClick={() => void clearSuggestions()}
                  >
                    Clear saved public suggestions
                  </button>
                </div>
                <p>
                  Only explicitly saved public entries, never your raw search
                  phrases or private records.
                </p>
                {recentError && (
                  <p role="alert" className="as-error">
                    {recentError}
                  </p>
                )}
                {recentLoading ? (
                  <p role="status">Loading saved suggestions…</p>
                ) : recent.length ? (
                  <div className="as-list">
                    {recent.map((r) => (
                      <article
                        className="as-card"
                        key={r.category + ":" + r.itemId}
                        aria-label={
                          "Saved public suggestion " +
                          r.category +
                          " " +
                          r.itemId
                        }
                      >
                        <strong>{r.title}</strong>
                        <small>{labels[r.category] || r.category}</small>
                        <button
                          className="button outline"
                          onClick={() => {
                            const next = {
                              ...initial,
                              category: r.category,
                              q: r.title.slice(0, 100),
                            };
                            setDraft(next);
                            void search(next);
                          }}
                        >
                          Search this public suggestion
                        </button>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p>No saved public suggestions.</p>
                )}
              </section>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
