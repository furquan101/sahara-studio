import { fileFeedbackIssue, getGitHubFeedbackConfig } from "../../feedback/github";
import { parseFeedbackRequest } from "../../feedback/report";

export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

// A light guard against someone hammering the form: 5 reports per 10 minutes
// per address. It lives in memory, so it resets when the function restarts;
// that's enough to blunt accidents and casual abuse.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const recent = new Map<string, number[]>();

// The same text from the same address within the window counts once.
const seenReports = new Map<string, number>();
function isDuplicate(key: string) {
  const now = Date.now();
  for (const [seen, time] of seenReports) if (now - time > WINDOW_MS) seenReports.delete(seen);
  if (seenReports.has(key)) return true;
  seenReports.set(key, now);
  return false;
}

function isRateLimited(key: string) {
  const now = Date.now();
  const hits = (recent.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  hits.push(now);
  recent.set(key, hits);
  if (recent.size > 5000) recent.clear();
  return hits.length > MAX_PER_WINDOW;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid feedback." }, 400);
  }

  const parsed = parseFeedbackRequest(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  // Spam (the hidden field, sent too fast, or mostly links) and repeats get a
  // normal-looking reply and nothing else, so bots learn nothing.
  if (parsed.isSpam) return json({ ok: true });

  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (isDuplicate(`${address}:${parsed.report.category}:${parsed.report.details.toLowerCase()}`)) return json({ ok: true });
  if (isRateLimited(address)) return json({ error: "Thanks! You’ve sent a lot of reports. Please try again in a few minutes." }, 429);

  const config = await getGitHubFeedbackConfig();
  if (!config) {
    // Without a token, local development logs the report so the widget can
    // still be tried end to end. Deployed sites need the token.
    if (process.env.NODE_ENV === "development") {
      const { attachments, ...rest } = parsed.report;
      console.info("[feedback] (dev, not sent to GitHub)", JSON.stringify({ ...rest, attachments: attachments.map(({ kind, name, bytes, note }) => ({ kind, name, bytes, note })) }, null, 2));
      return json({ ok: true, dev: true });
    }
    return json({ error: "Feedback isn’t set up yet. Please try again later." }, 503);
  }

  try {
    const build = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "local";
    const { number } = await fileFeedbackIssue(config, parsed.report, build);
    return json({ ok: true, number });
  } catch (error) {
    console.error("[feedback] GitHub filing failed", error);
    return json({ error: "We couldn’t send that just now. Please try again in a moment." }, 502);
  }
}
