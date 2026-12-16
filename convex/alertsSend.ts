"use node";
// Alert emails: a welcome email on subscribe, then a daily digest (see convex/crons.ts).

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { resendConfigured, sendEmail } from "./integrations/resend";
import { reportError } from "./integrations/sentry";

const SITE = () => process.env.SITE_URL || "https://hackathon-radar-six.vercel.app";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Match = { name: string; url: string; prizeSummary?: string; deadlineAt?: number; verdict: string };

function render(opts: { heading: string; intro: string; matches: Match[]; token: string }) {
  const unsub = `${process.env.CONVEX_SITE_URL}/unsubscribe?token=${opts.token}`;
  const lines = opts.matches.map((m) => ({
    ...m,
    due: m.deadlineAt
      ? ` · closes ${new Date(m.deadlineAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`
      : "",
  }));
  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px">
<h2 style="margin:0 0 4px">${esc(opts.heading)}</h2>
<p style="color:#555;margin:0 0 16px">${esc(opts.intro)}</p>
${lines
  .map(
    (m) => `<div style="padding:12px 0;border-top:1px solid #eee">
<a href="${esc(m.url)}" style="font-weight:600;font-size:16px;color:#0a7a52">${esc(m.name)}</a>
<div style="color:#333;margin-top:4px">${esc(m.verdict)}</div>
<div style="color:#777;font-size:13px;margin-top:2px">${esc(m.prizeSummary ?? "No cash prize listed")}${esc(m.due)}</div>
</div>`,
  )
  .join("\n")}
<p style="margin-top:20px"><a href="${SITE()}">Open your radar</a></p>
<p style="color:#999;font-size:12px">You asked for these alerts on Hackathon Radar. <a href="${unsub}" style="color:#999">Unsubscribe</a>.</p>
</div>`;
  const text = [
    opts.heading,
    opts.intro,
    "",
    ...lines.map((m) => `- ${m.name}: ${m.verdict} ${m.prizeSummary ?? ""}${m.due}\n  ${m.url}`),
    "",
    `Open your radar: ${SITE()}`,
    `Unsubscribe: ${unsub}`,
  ].join("\n");
  return { html, text };
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

export const sendWelcome = internalAction({
  args: { id: v.id("alertSubscriptions") },
  handler: async (ctx, { id }) => {
    if (!resendConfigured()) return;
    const d = await ctx.runQuery(internal.alerts.welcomeDigest, { id });
    if (!d) return;
    const n = d.matches.length;
    const { html, text } = render({
      heading: "Hackathon Radar alerts are on",
      intro: n
        ? `You'll get an email when a new great fit shows up. Here ${n === 1 ? "is the 1 great fit" : `are the top ${n} great fits`} on your radar right now.`
        : "You'll get an email when a new great fit shows up. Nothing on your radar scores that high yet.",
      matches: d.matches,
      token: d.token,
    });
    try {
      await sendEmail({ to: d.email, subject: "Hackathon Radar alerts are on", html, text });
      await ctx.runMutation(internal.alerts.markWelcomed, { id });
    } catch (e) {
      await reportError(e, { area: "alerts", subscription: id });
      await ctx.runMutation(internal.alerts.markWelcomed, { id, error: errMsg(e) });
    }
  },
});

/** Sends the welcome email to anyone who subscribed before welcomes existed. Idempotent. */
export const welcomeBackfill = internalAction({
  args: {},
  handler: async (ctx): Promise<number> => {
    const ids: Id<"alertSubscriptions">[] = await ctx.runQuery(internal.alerts.unwelcomed, {});
    for (const id of ids) await ctx.runAction(internal.alertsSend.sendWelcome, { id });
    return ids.length;
  },
});

export const sendDigests = internalAction({
  args: {},
  handler: async (ctx) => {
    if (!resendConfigured()) return;
    const digests = await ctx.runQuery(internal.alerts.pendingDigests, {});
    for (const d of digests) {
      const n = d.matches.length;
      const { html, text } = render({
        heading: `${n} new great ${n === 1 ? "fit" : "fits"} on Hackathon Radar`,
        intro: "Ranked with your preferences and the taste you've taught it.",
        matches: d.matches,
        token: d.token,
      });
      try {
        await sendEmail({
          to: d.email,
          subject: `${n} new hackathon ${n === 1 ? "match" : "matches"}: ${d.matches[0].name}`,
          html,
          text,
        });
        await ctx.runMutation(internal.alerts.markSent, { id: d.id });
      } catch (e) {
        await reportError(e, { area: "alerts", subscription: d.id });
        await ctx.runMutation(internal.alerts.markSent, { id: d.id, error: errMsg(e) });
      }
    }
  },
});
