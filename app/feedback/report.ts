/**
 * Shared by the widget (browser) and /api/feedback (server): the categories,
 * the limits, request validation, and how a report is written as a GitHub
 * issue. Kept free of browser and server APIs so both sides can import it.
 */

export const FEEDBACK_CATEGORIES = [
  { id: "bug", label: "Bug", issueLabel: "bug", placeholder: "What happened? What did you expect instead?" },
  { id: "idea", label: "Idea", issueLabel: "idea", placeholder: "What would make practising better for you?" },
  { id: "arabic", label: "Arabic & content", issueLabel: "arabic-content", placeholder: "Which word, phrase or translation looks wrong, and what should it be?" },
  { id: "other", label: "Other", issueLabel: "other", placeholder: "Tell us anything." },
] as const;
export type FeedbackCategory = typeof FEEDBACK_CATEGORIES[number]["id"];

export const FEEDBACK_LIMITS = {
  // About one sentence: enough to say what happened.
  minDetails: 20,
  details: 5000,
  email: 200,
  attachments: 6,
  attachmentBytes: 2_500_000,
  // Vercel rejects request bodies over 4.5MB; stay under it.
  totalBytes: 4_000_000,
};

const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" } as const;
type ImageType = keyof typeof IMAGE_TYPES;
const ATTACHMENT_KINDS = ["screenshot", "upload"] as const;

export type FeedbackAttachment = {
  kind: typeof ATTACHMENT_KINDS[number];
  name: string;
  mime: ImageType;
  extension: string;
  base64: string;
  bytes: number;
  note?: string;
};

export type FeedbackReport = {
  category: FeedbackCategory;
  details: string;
  email: string;
  context: Record<string, string | number | boolean | string[]>;
  attachments: FeedbackAttachment[];
};

export type ParseResult = { ok: true; report: FeedbackReport; isSpam: boolean } | { ok: false; error: string };

// People take at least a few seconds to write a report; bots post instantly.
export const MIN_SECONDS_TO_WRITE = 3;
// Real reports rarely paste more than a couple of links; spam is mostly links.
const MAX_LINKS = 3;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export function parseFeedbackRequest(body: unknown): ParseResult {
  if (!body || typeof body !== "object") return { ok: false, error: "Invalid feedback." };
  const input = body as Record<string, unknown>;

  // The widget's hidden "website" field. People never see it; bots fill it.
  const filledTrap = text(input.website, 200).length > 0;
  // How long the panel was open before sending, measured in the browser.
  const secondsOpen = typeof input.secondsOpen === "number" ? input.secondsOpen : 0;
  const tooFast = secondsOpen < MIN_SECONDS_TO_WRITE;

  const category = FEEDBACK_CATEGORIES.find((item) => item.id === input.category)?.id;
  if (!category) return { ok: false, error: "Pick what your feedback is about." };

  const details = text(input.details, FEEDBACK_LIMITS.details);
  if (details.length < FEEDBACK_LIMITS.minDetails) return { ok: false, error: `Add a sentence about what happened (at least ${FEEDBACK_LIMITS.minDetails} characters).` };
  const tooManyLinks = (details.match(/https?:\/\//gi) ?? []).length > MAX_LINKS;
  const isSpam = filledTrap || tooFast || tooManyLinks;

  const email = text(input.email, FEEDBACK_LIMITS.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "That email address doesn’t look right." };

  const rawAttachments = Array.isArray(input.attachments) ? input.attachments : [];
  if (rawAttachments.length > FEEDBACK_LIMITS.attachments) return { ok: false, error: `Attach up to ${FEEDBACK_LIMITS.attachments} images.` };

  const attachments: FeedbackAttachment[] = [];
  let totalBytes = 0;
  for (const raw of rawAttachments) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const match = typeof item.dataUrl === "string" ? item.dataUrl.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/) : null;
    if (!match) return { ok: false, error: "Attachments must be images." };
    const mime = match[1] as ImageType;
    const base64 = match[2];
    const bytes = Math.floor((base64.length * 3) / 4);
    if (bytes > FEEDBACK_LIMITS.attachmentBytes) return { ok: false, error: "One of the images is too large." };
    totalBytes += bytes;
    const kind = ATTACHMENT_KINDS.find((value) => value === item.kind) ?? "upload";
    attachments.push({
      kind,
      name: text(item.name, 80) || "Image",
      mime,
      extension: IMAGE_TYPES[mime],
      base64,
      bytes,
      note: text(item.note, 300) || undefined,
    });
  }
  if (totalBytes > FEEDBACK_LIMITS.totalBytes) return { ok: false, error: "The images are too large together. Remove one and try again." };

  // Context is informational: keep strings, numbers and booleans, capped.
  const context: FeedbackReport["context"] = {};
  const rawContext = (input.context ?? {}) as Record<string, unknown>;
  for (const [key, value] of Object.entries(rawContext).slice(0, 20)) {
    const safeKey = key.replace(/[^a-zA-Z0-9]/g, "").slice(0, 40);
    if (!safeKey) continue;
    if (typeof value === "string") context[safeKey] = value.slice(0, 500);
    else if (typeof value === "number" || typeof value === "boolean") context[safeKey] = value;
    else if (Array.isArray(value)) context[safeKey] = value.filter((entry): entry is string => typeof entry === "string").slice(0, 5).map((entry) => entry.slice(0, 300));
  }

  return { ok: true, isSpam, report: { category, details, email, context, attachments } };
}

/** Stop @mentions in reports from pinging GitHub users. */
function neutralise(value: string) {
  return value.replace(/@/g, "@​");
}

function titleFor(report: FeedbackReport) {
  const label = FEEDBACK_CATEGORIES.find((item) => item.id === report.category)!.label;
  const firstLine = report.details.split(/\n/)[0].replace(/\s+/g, " ").trim();
  const summary = firstLine.length > 70 ? `${firstLine.slice(0, 67)}…` : firstLine;
  return `[${label}] ${neutralise(summary)}`;
}

const CONTEXT_LABELS: Record<string, string> = {
  screen: "Screen",
  page: "Page",
  dialog: "Open dialog",
  viewport: "Window",
  userAgent: "Browser",
  language: "Language",
  timezone: "Time zone",
  reducedMotion: "Reduce Motion",
  build: "Build",
};

export function issueFor(report: FeedbackReport, attachmentUrls: string[], build: string) {
  const category = FEEDBACK_CATEGORIES.find((item) => item.id === report.category)!;
  const quoted = neutralise(report.details).split("\n").map((line) => `> ${line}`).join("\n");
  const context: FeedbackReport["context"] = { ...report.context, build };
  const errors: string[] = Array.isArray(context.recentErrors) ? context.recentErrors : [];
  const rows = Object.entries(context)
    .filter(([key, value]) => key !== "recentErrors" && value !== "" && value !== undefined)
    .map(([key, value]) => `| ${CONTEXT_LABELS[key] ?? key} | ${String(value).replace(/\\/g, "\\\\").replace(/\|/g, "\\|")} |`);

  const media = report.attachments.map((attachment, index) => {
    const url = attachmentUrls[index];
    const caption = [attachment.name, attachment.note].filter(Boolean).map((part) => neutralise(part!)).join(" · ");
    return url ? `**${caption}**\n\n![${attachment.name}](${url})` : `**${caption}** (upload failed)`;
  });

  const body = [
    `**${category.label}** from ${report.email ? neutralise(report.email) : "an anonymous visitor"}`,
    "",
    quoted,
    "",
    ...(media.length ? ["### Attachments", "", ...media.flatMap((item) => [item, ""])] : []),
    "### Context",
    "",
    "| | |",
    "|---|---|",
    ...rows,
    ...(errors.length ? ["", "### Recent page errors", "", "```", ...errors, "```"] : []),
    "",
    "<sub>Sent from the Sahara feedback widget.</sub>",
  ].join("\n");

  return { title: titleFor(report), body, labels: ["feedback", category.issueLabel] };
}
