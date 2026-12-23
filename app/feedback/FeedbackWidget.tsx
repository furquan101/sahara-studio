"use client";

/**
 * Sahara's feedback and bug-report widget.
 *
 * A "Feedback" tab sits on the right edge of every page. It opens a panel
 * where people pick a category, describe what happened, and attach a
 * screenshot of the page or their own images, each of which can be marked
 * up and redacted. Reports go to
 * /api/feedback, which files them as issues in the private GitHub repo.
 */
import "./feedback.css";
import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent } from "react";
import { Bug, Camera, UploadSimple } from "@phosphor-icons/react";
import { Annotator } from "./Annotator";
import { FEEDBACK_CATEGORIES, FEEDBACK_LIMITS, type FeedbackCategory } from "./report";
import { FEEDBACK_ROOT_ATTR, canvasToDataUrl, captureViewport, fileToDataUrl, newCaptureId, type Capture } from "./capture";

const MAX_CAPTURES = FEEDBACK_LIMITS.attachments;
const MAX_DETAILS = FEEDBACK_LIMITS.details;
const MIN_DETAILS = FEEDBACK_LIMITS.minDetails;

type Mode = "closed" | "form" | "busy" | "sent";

// The last few script errors on the page, attached to bug reports.
const recentErrors: string[] = [];
function rememberError(message: string) {
  recentErrors.push(message.slice(0, 300));
  if (recentErrors.length > 5) recentErrors.shift();
}

function detectScreen() {
  if (document.querySelector(".voice-orb-shell")) return "Live practice";
  if (document.querySelector(".preparation-modal")) return "Scenario preview";
  if (document.querySelector(".recap-modal")) return "Session recap";
  if (document.querySelector(".video-studio-app, .studio-app")) return "Studio";
  if (document.querySelector(".sahra-access-page")) return "Landing page";
  return document.title;
}

function collectContext() {
  const dialog = document.querySelector<HTMLElement>(`[role="dialog"]:not([${FEEDBACK_ROOT_ATTR}] *)`);
  return {
    // Path only: query strings can carry sign-in codes.
    page: `${location.origin}${location.pathname}`,
    screen: detectScreen(),
    dialog: dialog?.getAttribute("aria-label") ?? dialog?.querySelector("h1, h2")?.textContent?.trim() ?? "",
    viewport: `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio || 1}x`,
    userAgent: navigator.userAgent,
    language: navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    recentErrors: [...recentErrors],
  };
}

const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

export function FeedbackWidget() {
  const [mode, setMode] = useState<Mode>("closed");
  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [details, setDetails] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot: people never see this field
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [annotating, setAnnotating] = useState<string | null>(null);
  const [status, setStatus] = useState<{ sending: boolean; error: string }>({ sending: false, error: "" });
  const [isDragging, setIsDragging] = useState(false);
  // When the panel opened, for the server's "too fast to be human" check.
  const openedAtRef = useRef(0);
  const detailsRef = useRef<HTMLTextAreaElement>(null);
  const tabRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onError = (event: ErrorEvent) => rememberError(event.message);
    const onRejection = (event: PromiseRejectionEvent) => rememberError(String(event.reason?.message ?? event.reason));
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  const close = useCallback(() => {
    setMode("closed");
    setAnnotating(null);
    requestAnimationFrame(() => tabRef.current?.focus());
  }, []);

  useEffect(() => {
    if (mode !== "form") return;
    if (!openedAtRef.current) openedAtRef.current = Date.now();
    requestAnimationFrame(() => detailsRef.current?.focus());
  }, [mode]);

  useEffect(() => {
    if (mode !== "form") return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !annotating) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, annotating, close]);

  const addCapture = (capture: Omit<Capture, "id">) => setCaptures((current) => [...current, { ...capture, id: newCaptureId() }].slice(0, MAX_CAPTURES));
  const canAddMore = captures.length < MAX_CAPTURES;

  const takeScreenshot = async () => {
    setMode("busy");
    try {
      await nextFrame();
      const canvas = await captureViewport();
      addCapture({ kind: "screenshot", name: "Screenshot", dataUrl: canvasToDataUrl(canvas), note: `${detectScreen()}, scrolled ${Math.round(window.scrollY)}px` });
    } catch {
      setStatus({ sending: false, error: "Couldn’t take a screenshot here. Try uploading one instead." });
    }
    setMode("form");
  };

  const addFiles = async (files: FileList | File[]) => {
    const images = [...files].filter((file) => file.type.startsWith("image/")).slice(0, MAX_CAPTURES - captures.length);
    if (!images.length && files.length) setStatus({ sending: false, error: "Only images can be attached." });
    for (const file of images) {
      try {
        addCapture({ kind: "upload", name: file.name || "Image", dataUrl: await fileToDataUrl(file) });
      } catch {
        setStatus({ sending: false, error: `Couldn’t read ${file.name}.` });
      }
    }
  };

  const onPaste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files].filter((file) => file.type.startsWith("image/"));
    if (files.length) {
      event.preventDefault();
      void addFiles(files);
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
    void addFiles(event.dataTransfer.files);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (details.trim().length < MIN_DETAILS) {
      setStatus({ sending: false, error: `Add a sentence about what happened (at least ${MIN_DETAILS} characters).` });
      detailsRef.current?.focus();
      return;
    }
    setStatus({ sending: true, error: "" });
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          details: details.trim(),
          email: email.trim(),
          website,
          secondsOpen: Math.round((Date.now() - openedAtRef.current) / 100) / 10,
          context: collectContext(),
          attachments: captures.map(({ kind, name, dataUrl, note }) => ({ kind, name, dataUrl, note })),
        }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Something went wrong. Please try again.");
      setStatus({ sending: false, error: "" });
      openedAtRef.current = 0;
      setMode("sent");
      setDetails("");
      setCaptures([]);
    } catch (error) {
      setStatus({ sending: false, error: error instanceof Error ? error.message : "Something went wrong. Please try again." });
    }
  };

  const activeCategory = FEEDBACK_CATEGORIES.find((item) => item.id === category)!;
  const remainingDetails = Math.max(0, MIN_DETAILS - details.trim().length);
  const annotatingCapture = captures.find((capture) => capture.id === annotating);
  const panelOpen = mode === "form" || mode === "sent";

  return <div {...{ [FEEDBACK_ROOT_ATTR]: "" }} className="sfb-root">
    {mode === "closed" && <button ref={tabRef} type="button" className="sfb-fab" onClick={() => setMode("form")} aria-haspopup="dialog" aria-label="Send feedback or report a bug" title="Send feedback or report a bug">
      <Bug size={22} weight="light" aria-hidden="true" />
    </button>}

    {panelOpen && <section className="sfb-panel" role="dialog" aria-modal="false" aria-labelledby="sfb-title" onPaste={onPaste}>
      <header className="sfb-header">
        <h2 id="sfb-title">{mode === "sent" ? "Thank you" : "Send feedback"}</h2>
        <button type="button" className="sfb-icon" onClick={close} aria-label="Close feedback">×</button>
      </header>

      {mode === "sent" ? <div className="sfb-sent">
        <span className="sfb-sent-mark" aria-hidden="true">✓</span>
        <p>We’ve got it. Every report is read, and it helps make Sahara better.</p>
        <div className="sfb-footer">
          <button type="button" className="sfb-ghost" onClick={close}>Close</button>
          <button type="button" className="sfb-primary" onClick={() => setMode("form")}>Send another</button>
        </div>
      </div> : <form className="sfb-form" onSubmit={submit} noValidate>
        <label className="sfb-field">
          <span>Category</span>
          <select value={category} onChange={(event) => setCategory(event.target.value as FeedbackCategory)}>
            {FEEDBACK_CATEGORIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>

        <label className="sfb-field">
          <span>Email</span>
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" />
        </label>

        <label className="sfb-field">
          <span>Details <em aria-hidden="true">*</em></span>
          <textarea ref={detailsRef} value={details} onChange={(event) => setDetails(event.target.value.slice(0, MAX_DETAILS))} placeholder={activeCategory.placeholder} rows={4} required aria-required="true" minLength={MIN_DETAILS} aria-describedby="sfb-details-count" />
          {/* Counts down to about one sentence, then gets out of the way. */}
          <small id="sfb-details-count" className="sfb-count" aria-live="polite">{remainingDetails > 0 ? `${remainingDetails} more character${remainingDetails === 1 ? "" : "s"}` : ""}</small>
        </label>

        <div className="sfb-field">
          <span>Show us <small>optional</small></span>
          <div className="sfb-capture-row">
            <button type="button" className="sfb-tile" onClick={takeScreenshot} disabled={!canAddMore}>
              <Camera size={22} aria-hidden="true" />
              <span><strong>Screenshot</strong><small>This page, as you see it</small></span>
            </button>
            <button type="button" className={`sfb-tile${isDragging ? " is-dragging" : ""}`} onClick={() => fileRef.current?.click()} onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }} onDragLeave={() => setIsDragging(false)} onDrop={onDrop} disabled={!canAddMore}>
              <UploadSimple size={22} aria-hidden="true" />
              <span><strong>Upload image</strong><small>Or drop or paste one</small></span>
            </button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(event) => { if (event.target.files) void addFiles(event.target.files); event.target.value = ""; }} />
          {captures.length > 0 && <ul className="sfb-captures" aria-label="Attachments">
            {captures.map((capture) => <li key={capture.id}>
              <button type="button" className="sfb-thumb" onClick={() => setAnnotating(capture.id)} aria-label={`Mark up ${capture.name}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL preview, not a remote image */}
                <img src={capture.dataUrl} alt="" />
                <span>{capture.name}</span>
              </button>
              <button type="button" className="sfb-remove" onClick={() => setCaptures((current) => current.filter((item) => item.id !== capture.id))} aria-label={`Remove ${capture.name}`}>×</button>
            </li>)}
          </ul>}
          {captures.length > 0 && <small className="sfb-hint">Tap an image to draw on it or hide private details.</small>}
        </div>


        <label className="sfb-honeypot" aria-hidden="true">
          Website<input tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
        </label>

        {status.error && <p className="sfb-error" role="alert">{status.error}</p>}

        <div className="sfb-submit">
          <button type="submit" className="sfb-primary sfb-send" disabled={status.sending} aria-busy={status.sending}>{status.sending ? "Sending…" : "Send feedback"}</button>
        </div>
      </form>}
    </section>}

    {mode === "busy" && <div className="sfb-busy" role="status" aria-live="polite"><span className="sfb-spinner" aria-hidden="true" />Capturing screenshot…</div>}

    {annotatingCapture && <Annotator
      src={annotatingCapture.dataUrl}
      onCancel={() => setAnnotating(null)}
      onSave={(dataUrl) => {
        setCaptures((current) => current.map((capture) => capture.id === annotatingCapture.id ? { ...capture, dataUrl } : capture));
        setAnnotating(null);
      }}
    />}
  </div>;
}
