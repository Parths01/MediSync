import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./structured-article-tools.css";
const PREFIX = "MEDISYNC_HELP_V1\n";
const references = {
  "/help": "Help center",
  "/doctors": "Doctor directory",
  "/hospitals": "Hospital directory",
  "/pharmacy": "Pharmacy catalog",
  "/laboratory": "Laboratory catalog",
  "/reviews": "Demo feedback",
  "/emergency": "Emergency information",
} as const;
type Reference = keyof typeof references;
type Block =
  | { kind: "heading"; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] };
type Document = { blocks: Block[]; references: Reference[] };
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
const err = (e: unknown) =>
  e instanceof Error ? e.message : "Fictional preference unavailable.";
const isRef = (v: unknown): v is Reference =>
  typeof v === "string" && Object.hasOwn(references, v);
const maxText = (kind: "heading" | "paragraph") =>
  kind === "heading" ? 140 : 700;
function read(body: string, strict: boolean): Document | null {
  if (!body.startsWith(PREFIX)) return null;
  try {
    const raw: unknown = JSON.parse(body.slice(PREFIX.length));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const o = raw as Record<string, unknown>;
    if (
      Object.keys(o).sort().join(",") !== "blocks,references" ||
      !Array.isArray(o.blocks) ||
      o.blocks.length < 1 ||
      o.blocks.length > 10 ||
      !Array.isArray(o.references) ||
      o.references.length > 5 ||
      !o.references.every(isRef) ||
      new Set(o.references).size !== o.references.length
    )
      return null;
    const blocks: Block[] = [];
    for (const rawBlock of o.blocks) {
      if (!rawBlock || typeof rawBlock !== "object" || Array.isArray(rawBlock))
        return null;
      const b = rawBlock as Record<string, unknown>;
      if (b.kind === "heading" || b.kind === "paragraph") {
        if (
          Object.keys(b).sort().join(",") !== "kind,text" ||
          typeof b.text !== "string" ||
          b.text.length > maxText(b.kind) ||
          (strict && !b.text.trim())
        )
          return null;
        blocks.push({ kind: b.kind, text: strict ? b.text.trim() : b.text });
      } else if (b.kind === "list") {
        if (
          Object.keys(b).sort().join(",") !== "items,kind" ||
          !Array.isArray(b.items) ||
          b.items.length < 1 ||
          b.items.length > 6 ||
          !b.items.every(
            (x) =>
              typeof x === "string" &&
              x.length <= 200 &&
              (!strict || x.trim().length > 0),
          )
        )
          return null;
        blocks.push({
          kind: "list",
          items: b.items.map((x: string) => (strict ? x.trim() : x)),
        });
      } else return null;
    }
    const result = { blocks, references: o.references as Reference[] };
    if (strict && encode(result).length > 5000) return null;
    return result;
  } catch {
    return null;
  }
}
const encode = (d: Document) => PREFIX + JSON.stringify(d);
const defaultBlock = (kind: Block["kind"]): Block =>
  kind === "list" ? { kind, items: [""] } : { kind, text: "" };
function plainToBlocks(text: string): Block[] {
  if (!text.trim()) return [{ kind: "paragraph", text: "" }];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > 700) {
    let at = rest.lastIndexOf(" ", 700);
    if (at < 300) at = 700;
    chunks.push(rest.slice(0, at));
    rest = rest.slice(at).trimStart();
  }
  if (rest.length) chunks.push(rest);
  return chunks.map((text) => ({ kind: "paragraph", text }));
}
function toPlain(doc: Document) {
  return doc.blocks
    .map((b) =>
      b.kind === "list" ? b.items.map((i) => "• " + i).join("\n") : b.text,
    )
    .join("\n\n");
}
export function StructuredArticleBody({ body }: { body?: string | null }) {
  const text = body ?? "";
  if (!text.startsWith(PREFIX))
    return <div className="article-body">{text}</div>;
  const doc = read(text, true);
  if (!doc)
    return (
      <p className="notice">Structured platform-help content unavailable.</p>
    );
  return (
    <div className="structured-article-body">
      {doc.blocks.map((block, i) =>
        block.kind === "heading" ? (
          <h3 key={i}>{block.text}</h3>
        ) : block.kind === "paragraph" ? (
          <p key={i}>{block.text}</p>
        ) : (
          <ul key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{item}</li>
            ))}
          </ul>
        ),
      )}
      {doc.references.length > 0 && (
        <nav aria-label="Platform-help references">
          <h4>Related MediSync pages</h4>
          <ul>
            {doc.references.map((path) => (
              <li key={path}>
                <Link to={path}>{references[path]}</Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
export function StructuredArticleEditor({
  body,
  onChanged,
}: {
  body: string;
  onChanged: (body: string) => void;
}) {
  const structured = body.startsWith(PREFIX),
    doc = structured ? read(body, false) : null;
  const [pick, setPick] = useState<Block["kind"]>("paragraph");
  const valid = doc ? Boolean(read(body, true)) : false;
  const guard = (
    node: HTMLInputElement | HTMLTextAreaElement | null,
    first: boolean,
  ) => {
    if (node)
      node.setCustomValidity(
        valid || !first
          ? ""
          : "Complete every structured block and keep the article within 5000 characters.",
      );
  };
  const update = (next: Document) => onChanged(encode(next));
  function replace(i: number, b: Block) {
    if (doc)
      update({
        ...doc,
        blocks: doc.blocks.map((block, j) => (j === i ? b : block)),
      });
  }
  function move(i: number, d: number) {
    if (!doc) return;
    const next = [...doc.blocks],
      j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    update({ ...doc, blocks: next });
  }
  return (
    <div className="structured-editor">
      <div className="structured-editor-actions">
        <span className="kicker">Article format</span>
        {!structured ? (
          <button
            type="button"
            className="button outline"
            onClick={() =>
              onChanged(encode({ blocks: plainToBlocks(body), references: [] }))
            }
          >
            Use structured block editor
          </button>
        ) : (
          <button
            type="button"
            className="button outline"
            onClick={() => onChanged(doc ? toPlain(doc) : "")}
          >
            Switch to plain text (remove formatting and references)
          </button>
        )}
      </div>
      {!structured ? (
        <label>
          Plain text article
          <textarea
            value={body}
            onChange={(e) => onChanged(e.target.value)}
            maxLength={5000}
            required
            placeholder="Original account or platform help only. No medical content."
          />
        </label>
      ) : !doc ? (
        <div role="alert">
          Invalid structured draft. Switch to plain text to start again.
        </div>
      ) : (
        <>
          <p>
            Original platform help only. Use headings, paragraphs, lists, and
            fixed internal MediSync page references. Text is rendered safely as
            text, never raw HTML. No medical advice, patient information or
            external links.
          </p>
          <div className="structured-block-list">
            {doc.blocks.map((b, i) => (
              <fieldset key={i} className="structured-block">
                <legend>
                  Block {i + 1}: {b.kind}
                </legend>
                <div className="structured-editor-actions">
                  <button
                    type="button"
                    className="button outline"
                    aria-label={"Move block " + (i + 1) + " up"}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    Move up
                  </button>
                  <button
                    type="button"
                    className="button outline"
                    aria-label={"Move block " + (i + 1) + " down"}
                    disabled={i === doc.blocks.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    Move down
                  </button>
                  <button
                    type="button"
                    className="button outline"
                    aria-label={"Remove block " + (i + 1)}
                    disabled={doc.blocks.length === 1}
                    onClick={() =>
                      update({
                        ...doc,
                        blocks: doc.blocks.filter((_, j) => j !== i),
                      })
                    }
                  >
                    Remove block
                  </button>
                </div>
                {b.kind === "heading" ? (
                  <label>
                    Heading {i + 1}
                    <input
                      aria-label={"Heading " + (i + 1)}
                      ref={(node) => guard(node, i === 0)}
                      required
                      maxLength={140}
                      value={b.text}
                      onChange={(e) =>
                        replace(i, { kind: "heading", text: e.target.value })
                      }
                    />
                  </label>
                ) : b.kind === "paragraph" ? (
                  <label>
                    Paragraph {i + 1}
                    <textarea
                      aria-label={"Paragraph " + (i + 1)}
                      ref={(node) => guard(node, i === 0)}
                      required
                      maxLength={700}
                      value={b.text}
                      onChange={(e) =>
                        replace(i, { kind: "paragraph", text: e.target.value })
                      }
                    />
                  </label>
                ) : (
                  <div>
                    {b.items.map((item, j) => (
                      <div className="structured-editor-actions" key={j}>
                        <label>
                          List {i + 1} item {j + 1}
                          <input
                            aria-label={"List " + (i + 1) + " item " + (j + 1)}
                            ref={(node) => guard(node, i === 0 && j === 0)}
                            required
                            maxLength={200}
                            value={item}
                            onChange={(e) =>
                              replace(i, {
                                kind: "list",
                                items: b.items.map((v, k) =>
                                  k === j ? e.target.value : v,
                                ),
                              })
                            }
                          />
                        </label>
                        <button
                          type="button"
                          className="button outline"
                          aria-label={
                            "Remove list " + (i + 1) + " item " + (j + 1)
                          }
                          disabled={b.items.length === 1}
                          onClick={() =>
                            replace(i, {
                              kind: "list",
                              items: b.items.filter((_, k) => k !== j),
                            })
                          }
                        >
                          Remove item
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="button outline"
                      disabled={b.items.length >= 6}
                      onClick={() =>
                        replace(i, { kind: "list", items: [...b.items, ""] })
                      }
                    >
                      Add list item
                    </button>
                  </div>
                )}
              </fieldset>
            ))}
          </div>
          <div className="structured-editor-actions">
            <label>
              New block type
              <select
                aria-label="New block type"
                value={pick}
                onChange={(e) => setPick(e.target.value as Block["kind"])}
              >
                <option value="heading">Heading</option>
                <option value="paragraph">Paragraph</option>
                <option value="list">List</option>
              </select>
            </label>
            <button
              type="button"
              className="button outline"
              disabled={doc.blocks.length >= 10}
              onClick={() =>
                update({ ...doc, blocks: [...doc.blocks, defaultBlock(pick)] })
              }
            >
              Add structured block
            </button>
          </div>
          <fieldset className="structured-block">
            <legend>Internal platform references (up to 5)</legend>
            {(Object.keys(references) as Reference[]).map((path) => (
              <label className="check-row" key={path}>
                <input
                  type="checkbox"
                  checked={doc.references.includes(path)}
                  disabled={
                    !doc.references.includes(path) && doc.references.length >= 5
                  }
                  onChange={(e) =>
                    update({
                      ...doc,
                      references: e.target.checked
                        ? [...doc.references, path]
                        : doc.references.filter((v) => v !== path),
                    })
                  }
                />
                {references[path]}
              </label>
            ))}
          </fieldset>
          <p>
            {body.length} / 5000 characters, including structured format.{" "}
            {!valid && "Complete all blocks and stay within the article limit."}
          </p>
          {valid && (
            <section className="structured-preview">
              <h3>Structured draft preview</h3>
              <StructuredArticleBody body={body} />
            </section>
          )}
        </>
      )}
      {structured && !doc && (
        <label>
          Draft recovery required
          <input
            required
            value=""
            onChange={() => {}}
            aria-label="Draft recovery required"
            placeholder="Switch to plain text before saving"
          />
        </label>
      )}
    </div>
  );
}
type Newsletter = {
  subscribed: boolean;
  consentedAt: string | null;
  unsubscribedAt: string | null;
};
export function NewsletterPreferenceTools({ api }: { api: Api }) {
  const [state, setState] = useState<Newsletter | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    generation = useRef(0);
  const reload = useCallback(async () => {
    const n = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const data = await api<Newsletter>("/demo-newsletter");
      if (n === generation.current) setState(data);
    } catch (e) {
      if (n === generation.current) {
        setState(null);
        setError(err(e));
      }
    } finally {
      if (n === generation.current) setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void reload();
    return () => {
      generation.current++;
    };
  }, [reload]);
  async function change() {
    if (!confirmed || !state) return;
    setBusy(true);
    setError("");
    const n = ++generation.current;
    try {
      const data = await api<Newsletter>("/demo-newsletter", "PATCH", {
        subscribed: !state.subscribed,
        confirmedFictional: true,
      });
      if (n === generation.current) {
        setState(data);
        setConfirmed(false);
      }
    } catch (e) {
      if (n === generation.current) setError(err(e));
    } finally {
      if (n === generation.current) setBusy(false);
    }
  }
  return (
    <section
      className="panel newsletter-preference"
      aria-label="Fictional newsletter preference"
    >
      <span className="kicker">Private demo consent</span>
      <h2>Fictional newsletter preference</h2>
      <p>
        This is a local synthetic opt-in/unsubscribe exercise. No newsletter is
        sent, no real email address is collected, and no external mailing list
        or provider is contacted.
      </p>
      {loading && <p role="status">Loading newsletter preference…</p>}
      {error && <p role="alert">{error}</p>}
      {!state && !loading && (
        <button
          type="button"
          className="button outline"
          onClick={() => void reload()}
        >
          Retry newsletter preference
        </button>
      )}
      {state && (
        <>
          <p data-testid="newsletter-status">
            Preference:{" "}
            {state.subscribed
              ? "Subscribed to demo preference"
              : "Not subscribed"}
          </p>
          {state.consentedAt && (
            <p>Local consent recorded exclusively for this exercise.</p>
          )}
          {state.unsubscribedAt && <p>Local unsubscribe recorded.</p>}
          <label className="check-row">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I confirm this is only a fictional newsletter preference change.
          </label>
          <button
            type="button"
            className="button primary"
            disabled={busy || loading || !confirmed}
            onClick={() => void change()}
          >
            {state.subscribed
              ? "Unsubscribe from fictional newsletter"
              : "Opt in to fictional newsletter"}
          </button>
        </>
      )}
    </section>
  );
}
