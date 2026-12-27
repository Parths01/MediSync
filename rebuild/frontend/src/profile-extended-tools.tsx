import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import "./profile-extended-tools.css";

type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Relationship = "family" | "friend" | "other";
type PreferredContact = "in_app" | "email_placeholder";
type ContactPrefs = {
  contactLabel: string | null;
  relationship: Relationship | null;
  contactEmail: string | null;
  preferredContact: PreferredContact;
};
const defaultPrefs: ContactPrefs = {
  contactLabel: null,
  relationship: null,
  contactEmail: null,
  preferredContact: "in_app",
};
const labelPattern = /^Demo Contact [A-Za-z0-9][A-Za-z0-9 -]{0,39}$/;
const emailPattern = /^demo[_-][a-z0-9_-]{1,40}@demo\.invalid$/;
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Unable to complete this request.";
function Feedback({ error, success }: { error?: string; success?: string }) {
  return (
    <>
      {error && (
        <p className="profile-tool-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="profile-tool-success" role="status">
          {success}
        </p>
      )}
    </>
  );
}
export function PatientProfileTools({
  api,
  download,
}: {
  api: Api;
  download: (path: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<ContactPrefs>(defaultPrefs);
  const [saved, setSaved] = useState<ContactPrefs | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [downloadSuccess, setDownloadSuccess] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const sequence = useRef(0);
  const reload = useCallback(async () => {
    const attempt = ++sequence.current;
    setLoading(true);
    setError("");
    setSaved(null);
    try {
      const data = await api<ContactPrefs>("/profile-tools");
      if (attempt === sequence.current) {
        setDraft(data);
        setSaved(data);
      }
    } catch (e) {
      if (attempt === sequence.current) setError(message(e));
    } finally {
      if (attempt === sequence.current) setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void reload();
    return () => {
      sequence.current++;
    };
  }, [reload]);
  async function persist(next: ContactPrefs, done: string) {
    setError("");
    setSuccess("");
    const fields = [next.contactLabel, next.relationship, next.contactEmail];
    const clear = fields.every((x) => x === null);
    if (
      !clear &&
      (!next.contactLabel ||
        !labelPattern.test(next.contactLabel) ||
        !next.relationship ||
        !next.contactEmail ||
        !emailPattern.test(next.contactEmail))
    ) {
      setError(
        "Enter all three fictional contact fields in the shown formats, or leave all three empty.",
      );
      return;
    }
    setBusy(true);
    const attempt = ++sequence.current;
    try {
      const data = await api<ContactPrefs>("/profile-tools", "PATCH", next);
      if (attempt === sequence.current) {
        setSaved(data);
        setDraft(data);
        setSuccess(done);
      }
    } catch (e) {
      if (attempt === sequence.current) setError(message(e));
    } finally {
      if (attempt === sequence.current) setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void persist(
      {
        contactLabel: draft.contactLabel?.trim() || null,
        relationship: draft.relationship || null,
        contactEmail: draft.contactEmail?.trim() || null,
        preferredContact: draft.preferredContact,
      },
      "Fictional contact preferences saved privately. No external message was sent.",
    );
  }
  async function exportSummary() {
    setDownloadError("");
    setDownloadSuccess("");
    setDownloading(true);
    try {
      await download("/profile-tools/summary.pdf");
      setDownloadSuccess("Private synthetic account summary download started.");
    } catch (e) {
      setDownloadError(message(e));
    } finally {
      setDownloading(false);
    }
  }
  return (
    <div className="profile-tools">
      <section
        className="panel profile-tool-panel"
        aria-labelledby="profile-contact-title"
      >
        <div className="profile-tool-heading">
          <div>
            <span className="kicker">Fictional demo data only</span>
            <h2 id="profile-contact-title">Synthetic contact preferences</h2>
          </div>
          <button
            type="button"
            className="button outline"
            onClick={() => void reload()}
            disabled={busy || loading || downloading}
          >
            Refresh preferences
          </button>
        </div>
        <p>
          Record a fictional relationship and reserved example email, or leave
          all three contact fields empty. This is private demo metadata; it is
          not an emergency contact, real notification setting, or dispatch
          service. No real name, phone number or address.
        </p>
        <Feedback error={error} success={success} />
        {loading && (
          <p className="profile-tool-empty" role="status">
            Loading contact preferences…
          </p>
        )}
        {!loading && !saved && (
          <button
            type="button"
            className="button outline profile-tool-fit"
            onClick={() => void reload()}
          >
            Retry preferences
          </button>
        )}
        {!loading && saved && (
          <>
            <p className="profile-tool-state" role="status">
              {saved.contactLabel
                ? "Fictional contact configured."
                : "No fictional contact configured."}
            </p>
            <form
              className="profile-tool-form"
              aria-label="Synthetic contact settings"
              onSubmit={submit}
            >
              <label>
                Fictional contact label
                <input
                  value={draft.contactLabel || ""}
                  onChange={(e) =>
                    setDraft({ ...draft, contactLabel: e.target.value || null })
                  }
                  autoComplete="off"
                  maxLength={53}
                  placeholder="Demo Contact Example"
                  disabled={busy}
                />
                <small>
                  Start with “Demo Contact ” and use a fictional ASCII label,
                  letters, digits, spaces or a hyphen.
                </small>
              </label>
              <label>
                Fictional relationship
                <select
                  aria-label="Fictional relationship"
                  value={draft.relationship || ""}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      relationship: (e.target.value ||
                        null) as Relationship | null,
                    })
                  }
                  disabled={busy}
                >
                  <option value="">Not configured</option>
                  <option value="family">Family</option>
                  <option value="friend">Friend</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label>
                Fictional contact email
                <input
                  type="email"
                  value={draft.contactEmail || ""}
                  onChange={(e) =>
                    setDraft({ ...draft, contactEmail: e.target.value || null })
                  }
                  autoComplete="off"
                  maxLength={59}
                  placeholder="demo_contact@demo.invalid"
                  disabled={busy}
                />
                <small>
                  Only a reserved .invalid address in the format
                  demo_example@demo.invalid is accepted.
                </small>
              </label>
              <label>
                Preferred demo contact method
                <select
                  aria-label="Preferred demo contact method"
                  value={draft.preferredContact}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      preferredContact: e.target.value as PreferredContact,
                    })
                  }
                  disabled={busy}
                >
                  <option value="in_app">In-app only</option>
                  <option value="email_placeholder">
                    Email placeholder (not sent)
                  </option>
                </select>
              </label>
              <div className="row-actions">
                <button
                  className="button primary"
                  disabled={busy || downloading}
                >
                  {busy ? "Saving…" : "Save contact preferences"}
                </button>
                <button
                  type="button"
                  className="button outline"
                  disabled={
                    busy ||
                    downloading ||
                    (!saved.contactLabel &&
                      !draft.contactLabel &&
                      !draft.contactEmail &&
                      !draft.relationship)
                  }
                  onClick={() =>
                    void persist(
                      {
                        contactLabel: null,
                        relationship: null,
                        contactEmail: null,
                        preferredContact: draft.preferredContact,
                      },
                      "Fictional contact cleared.",
                    )
                  }
                >
                  Clear fictional contact
                </button>
              </div>
            </form>
          </>
        )}
      </section>
      <section
        className="panel profile-tool-panel"
        aria-labelledby="profile-summary-title"
      >
        <span className="kicker">Private owner export</span>
        <h2 id="profile-summary-title">Synthetic account summary PDF</h2>
        <p>
          Download a redacted summary of your own educational account: interface
          preference, whether a fictional contact is configured, and actual
          administrative record counts. It contains no names, contact addresses,
          medical values or clinical identity. This is not a medical record or
          official ID.
        </p>
        <button
          className="button outline profile-tool-fit"
          type="button"
          disabled={busy || downloading}
          onClick={() => void exportSummary()}
        >
          {downloading ? "Downloading…" : "Download demo account summary PDF"}
        </button>
        <Feedback error={downloadError} success={downloadSuccess} />
        <small>Keep the downloaded summary private.</small>
      </section>
    </div>
  );
}
function privateShare(url: string) {
  try {
    const parsed = new URL(url);
    return (
      parsed.origin === window.location.origin &&
      parsed.pathname === "/passport/shared" &&
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      /^#[A-Za-z0-9_-]{43}$/.test(parsed.hash)
    );
  } catch {
    return false;
  }
}
export function DemoPassportPdf({
  shareUrl,
  expiresAt,
}: {
  shareUrl: string;
  expiresAt: string;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  const sequence = useRef(0);
  const expiry = Date.parse(expiresAt);
  const valid =
    privateShare(shareUrl) && Number.isFinite(expiry) && expiry > now;
  useEffect(() => {
    sequence.current++;
    setConfirmed(false);
    setSuccess("");
    setError("");
    setBusy(false);
    setNow(Date.now());
    return () => {
      sequence.current++;
    };
  }, [shareUrl, expiresAt]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const onHide = () => {
      sequence.current++;
      setConfirmed(false);
      setBusy(false);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", onHide);
    };
  }, []);
  async function exportPdf() {
    if (!confirmed || !privateShare(shareUrl) || expiry <= Date.now()) return;
    const run = ++sequence.current;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const [{ PDFDocument, StandardFonts, rgb }, { toDataURL }] =
        await Promise.all([import("pdf-lib"), import("qrcode")]);
      const image = await toDataURL(shareUrl, {
        width: 360,
        margin: 4,
        errorCorrectionLevel: "M",
      });
      const doc = await PDFDocument.create();
      doc.setTitle("MediSync private educational sharing card");
      doc.setCreator("MediSync educational demonstration");
      const page = doc.addPage([420, 560]);
      const font = await doc.embedFont(StandardFonts.Helvetica),
        bold = await doc.embedFont(StandardFonts.HelveticaBold);
      const mark = await doc.embedPng(image);
      const ink = rgb(0.058, 0.09, 0.16),
        teal = rgb(0.06, 0.46, 0.43);
      page.drawText("MediSync", {
        x: 30,
        y: 519,
        size: 24,
        font: bold,
        color: teal,
      });
      page.drawText("Private demo sharing card", {
        x: 30,
        y: 488,
        size: 17,
        font: bold,
        color: ink,
      });
      page.drawText("Educational demonstration only", {
        x: 30,
        y: 463,
        size: 11,
        font,
        color: ink,
      });
      page.drawImage(mark, { x: 85, y: 185, width: 250, height: 250 });
      page.drawText(
        "Expires (UTC): " +
          new Date(expiry).toISOString().slice(0, 19).replace("T", " "),
        { x: 30, y: 154, size: 10, font, color: ink },
      );
      for (const [i, line] of [
        "This QR contains an opaque, temporary bearer link.",
        "Anyone holding this file may scan the link until expiry",
        "or revocation. Keep it private. No identity, health",
        "records, or permission to receive medical care.",
      ].entries())
        page.drawText(line, {
          x: 30,
          y: 125 - i * 16,
          size: 10,
          font,
          color: ink,
        });
      const bytes = await doc.save();
      if (run !== sequence.current || expiry <= Date.now()) return;
      const blob = new Blob([new Uint8Array(bytes)], {
        type: "application/pdf",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "medisync-private-demo-sharing-card.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setConfirmed(false);
      setSuccess("Private demo sharing card download started.");
    } catch {
      if (run === sequence.current)
        setError("Could not create the private sharing PDF.");
    } finally {
      if (run === sequence.current) setBusy(false);
    }
  }
  return (
    <div
      className="profile-tools passport-pdf"
      role="group"
      aria-label="Private demo sharing PDF"
    >
      <h3>Download QR sharing card</h3>
      <p>
        The PDF contains a scannable bearer link, not patient data. Anyone
        holding the file can scan the link until expiry or revocation. Keep it
        private and revoke the share if the file is lost.
      </p>
      <Feedback error={error} success={success} />
      {!valid && (
        <p className="profile-tool-empty">
          This share is no longer available for download.
        </p>
      )}
      <label className="profile-tool-confirm">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          disabled={!valid || busy}
        />
        I understand the downloaded file contains a private, expiring bearer
        link.
      </label>
      <button
        className="button outline profile-tool-fit"
        type="button"
        disabled={!valid || busy || !confirmed}
        onClick={() => void exportPdf()}
      >
        {busy ? "Preparing PDF…" : "Download private QR sharing PDF"}
      </button>
      <small>
        Locally created PDF; expiry and revocation are enforced by the original
        shared link.
      </small>
    </div>
  );
}
