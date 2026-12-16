"use node";
// Daily digest sender. Runs on a cron; see convex/crons.ts.

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { resendConfigured, sendEmail } from "./integrations/resend";
import { reportError } from "./integrations/sentry";

const SITE = () => process.env.SITE_URL || "https://hackathon-radar-six.vercel.app";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const sendDigests = internalAction({
  args: {},
  handler: async (ctx) => {
    if (!resendConfigured()) return;
    const digests = await ctx.runQuery(internal.alerts.pendingDigests, {});
    for (const d of digests) {
      const unsub = `${process.env.CONVEX_SITE_URL}/unsubscribe?token=${d.token}`;
      const lines = d.matches.map((m) => {
        const due = m.deadlineAt
          ? ` · closes ${new Date(m.deadlineAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
          : "";
        return { ...m, due };
      });
      const html = `<div style="font-family:system-ui,sans-serif;max-width:560px">
<h2 style="margin:0 0 4px">${d.matches.length} new great ${d.matches.length === 1 ? "fit" : "fits"} on Hackathon Radar</h2>
<p style="color:#555;margin:0 0 16px">Ranked with your preferences and the taste you've taught it.</p>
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
        `${d.matches.length} new great fits on Hackathon Radar`,
        "",
        ...lines.map((m) => `- ${m.name}: ${m.verdict} ${m.prizeSummary ?? ""}${m.due}\n  ${m.url}`),
        "",
        `Open your radar: ${SITE()}`,
        `Unsubscribe: ${unsub}`,
      ].join("\n");
      try {
        await sendEmail({
          to: d.email,
          subject: `${d.matches.length} new hackathon ${d.matches.length === 1 ? "match" : "matches"}: ${d.matches[0].name}`,
          html,
          text,
        });
        await ctx.runMutation(internal.alerts.markSent, { id: d.id });
      } catch (e) {
        await reportError(e, { area: "alerts", subscription: d.id });
        await ctx.runMutation(internal.alerts.markSent, {
          id: d.id,
          error: (e instanceof Error ? e.message : String(e)).slice(0, 300),
        });
      }
    }
  },
});
