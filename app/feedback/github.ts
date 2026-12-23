/**
 * Files a feedback report as a GitHub issue in the private repo.
 *
 * GitHub's API can't attach images to an issue directly, so each image is
 * committed to a dedicated `feedback-attachments` branch and linked from the
 * issue. That keeps report files off `main` (and out of Vercel builds; see
 * vercel.json). Links use the `?raw=true` blob form, which renders inline for
 * anyone with access to the private repo.
 */
import { issueFor, type FeedbackReport } from "./report";
import { getRuntimeConfig } from "../runtime-config";

const API = "https://api.github.com";
const ATTACHMENT_BRANCH = "feedback-attachments";

export type GitHubFeedbackConfig = { token: string; repo: string };

export async function getGitHubFeedbackConfig(): Promise<GitHubFeedbackConfig | null> {
  const config = await getRuntimeConfig();
  const token = config.GITHUB_FEEDBACK_TOKEN;
  const repo = config.GITHUB_FEEDBACK_REPO;
  return token && repo && /^[\w.-]+\/[\w.-]+$/.test(repo) ? { token, repo } : null;
}

async function github(config: GitHubFeedbackConfig, path: string, init: RequestInit = {}) {
  return fetch(`${API}/repos/${config.repo}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${config.token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

/** Create the attachments branch from the default branch the first time. */
async function ensureAttachmentBranch(config: GitHubFeedbackConfig) {
  const existing = await github(config, `/git/ref/heads/${ATTACHMENT_BRANCH}`);
  if (existing.ok) return;
  const repo = await github(config, "");
  if (!repo.ok) throw new Error(`GitHub repo lookup failed (${repo.status})`);
  const { default_branch: defaultBranch } = await repo.json() as { default_branch: string };
  const base = await github(config, `/git/ref/heads/${defaultBranch}`);
  if (!base.ok) throw new Error(`GitHub branch lookup failed (${base.status})`);
  const { object } = await base.json() as { object: { sha: string } };
  const created = await github(config, "/git/refs", { method: "POST", body: JSON.stringify({ ref: `refs/heads/${ATTACHMENT_BRANCH}`, sha: object.sha }) });
  // 422 means another report created it at the same moment, which is fine.
  if (!created.ok && created.status !== 422) throw new Error(`GitHub branch create failed (${created.status})`);
}

async function uploadAttachments(config: GitHubFeedbackConfig, report: FeedbackReport, reportId: string) {
  if (!report.attachments.length) return [];
  await ensureAttachmentBranch(config);
  const day = new Date().toISOString().slice(0, 10);
  const urls: string[] = [];
  for (const [index, attachment] of report.attachments.entries()) {
    const path = `feedback/${day}/${reportId}-${index + 1}-${attachment.kind}.${attachment.extension}`;
    const response = await github(config, `/contents/${path}`, {
      method: "PUT",
      body: JSON.stringify({ message: `Feedback attachment ${reportId}`, content: attachment.base64, branch: ATTACHMENT_BRANCH }),
    });
    urls.push(response.ok ? `https://github.com/${config.repo}/blob/${ATTACHMENT_BRANCH}/${path}?raw=true` : "");
  }
  return urls;
}

export async function fileFeedbackIssue(config: GitHubFeedbackConfig, report: FeedbackReport, build: string) {
  const reportId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const urls = await uploadAttachments(config, report, reportId);
  const issue = issueFor(report, urls, build);

  let response = await github(config, "/issues", { method: "POST", body: JSON.stringify(issue) });
  // If a label can't be applied, file the issue without labels rather than lose it.
  if (response.status === 422) {
    response = await github(config, "/issues", { method: "POST", body: JSON.stringify({ title: issue.title, body: issue.body }) });
  }
  if (!response.ok) throw new Error(`GitHub issue create failed (${response.status})`);
  const { number } = await response.json() as { number: number };
  return { number };
}
