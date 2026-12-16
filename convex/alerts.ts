// Email alerts: visitors opt in with an address, and a daily cron emails each
// of them the new great fits (scored with their own preferences and taste).

import { v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { fitSummary } from "./lib/fit";
import { rankForVisitor } from "./lib/rank";
import { checkVisitorId, visitorIdArg } from "./lib/visitor";

const GREAT_FIT = 110;
const MAX_PER_EMAIL = 6;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

export const mine = query({
  args: { visitorId: visitorIdArg },
  handler: async (ctx, { visitorId }) => {
    checkVisitorId(visitorId);
    const sub = await ctx.db
      .query("alertSubscriptions")
      .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
      .unique();
    return {
      email: sub?.active ? sub.email : null,
      ready: Boolean(process.env.RESEND_API_KEY),
    };
  },
});

export const subscribe = mutation({
  args: { visitorId: visitorIdArg, email: v.string() },
  handler: async (ctx, { visitorId, email }) => {
    checkVisitorId(visitorId);
    const clean = email.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) throw new Error("That doesn't look like an email address.");
    const existing = await ctx.db
      .query("alertSubscriptions")
      .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
      .unique();
    // Start from now, so the first email only has matches found after signing up.
    const now = Date.now();
    let id: Id<"alertSubscriptions">;
    if (existing) {
      // A changed address gets a fresh welcome email.
      const welcomedAt = existing.email === clean ? existing.welcomedAt : undefined;
      await ctx.db.patch(existing._id, { email: clean, active: true, lastSentAt: now, welcomedAt });
      id = existing._id;
      if (welcomedAt) return;
    } else {
      id = await ctx.db.insert("alertSubscriptions", {
        visitorId,
        email: clean,
        token: crypto.randomUUID(),
        active: true,
        createdAt: now,
        lastSentAt: now,
      });
    }
    // Confirm right away with today's best fits, so it's clear alerts work.
    await ctx.scheduler.runAfter(0, internal.alertsSend.sendWelcome, { id });
  },
});

export const unsubscribe = mutation({
  args: { visitorId: visitorIdArg },
  handler: async (ctx, { visitorId }) => {
    checkVisitorId(visitorId);
    const sub = await ctx.db
      .query("alertSubscriptions")
      .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
      .unique();
    if (sub) await ctx.db.patch(sub._id, { active: false });
  },
});

/** One-click unsubscribe from the email link. */
export const unsubscribeByToken = internalMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const sub = await ctx.db
      .query("alertSubscriptions")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (!sub) return false;
    await ctx.db.patch(sub._id, { active: false });
    return true;
  },
});

type Sub = { visitorId: string };

/** A visitor's great fits (first seen after `since`), shaped for an email. */
async function greatFits(ctx: QueryCtx, visitorId: Sub["visitorId"], now: number, since: number) {
  const ranked = await rankForVisitor(ctx, visitorId, now);
  return ranked
    .filter(
      (h) =>
        h.firstSeenAt > since &&
        !h.myStatus &&
        h.score >= GREAT_FIT &&
        (h.deadlineAt === undefined || h.deadlineAt > now),
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_PER_EMAIL)
    .map((h) => {
      const fit = fitSummary(h.score, h.scoreReasons);
      return {
        name: h.name,
        url: h.url,
        prizeSummary: h.prizeSummary,
        deadlineAt: h.deadlineAt,
        verdict: [
          `${fit.label}${fit.pros.length ? `: ${fit.pros.join(", ")}.` : "."}`,
          fit.cons.length ? `But ${fit.cons.join(", ")}.` : "",
        ]
          .filter(Boolean)
          .join(" "),
      };
    });
}

/** Welcome email content: the subscriber's current great fits, any age. */
export const welcomeDigest = internalQuery({
  args: { id: v.id("alertSubscriptions") },
  handler: async (ctx, { id }) => {
    const sub = await ctx.db.get(id);
    if (!sub || !sub.active || sub.welcomedAt) return null;
    const matches = await greatFits(ctx, sub.visitorId, Date.now(), 0);
    return { id: sub._id, email: sub.email, token: sub.token, matches };
  },
});

/** Active subscribers who never got a welcome email (backfill for older signups). */
export const unwelcomed = internalQuery({
  args: {},
  handler: async (ctx) => {
    const subs = await ctx.db
      .query("alertSubscriptions")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(200);
    return subs.filter((s) => !s.welcomedAt && !s.lastError).map((s) => s._id);
  },
});

export const markWelcomed = internalMutation({
  args: { id: v.id("alertSubscriptions"), error: v.optional(v.string()) },
  handler: async (ctx, { id, error }) => {
    await ctx.db.patch(id, error ? { lastError: error } : { welcomedAt: Date.now(), lastError: undefined });
  },
});

/** Everyone due an email, with the new great fits found since their last one. */
export const pendingDigests = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const subs = await ctx.db
      .query("alertSubscriptions")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(200);
    const out = [];
    for (const sub of subs) {
      const since = sub.lastSentAt ?? sub.createdAt;
      const matches = await greatFits(ctx, sub.visitorId, now, since);
      if (matches.length) out.push({ id: sub._id, email: sub.email, token: sub.token, matches });
    }
    return out;
  },
});

export const markSent = internalMutation({
  args: { id: v.id("alertSubscriptions"), error: v.optional(v.string()) },
  handler: async (ctx, { id, error }) => {
    await ctx.db.patch(id, error ? { lastError: error } : { lastSentAt: Date.now(), lastError: undefined });
  },
});

/** Aggregate alert health for /status (no addresses). */
export const health = internalQuery({
  args: {},
  handler: async (ctx) => {
    const subs = await ctx.db
      .query("alertSubscriptions")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(500);
    const lastSent = Math.max(0, ...subs.map((s) => s.lastSentAt ?? 0));
    return {
      welcomed: subs.filter((s) => s.welcomedAt).length,
      resendReady: Boolean(process.env.RESEND_API_KEY),
      subscribers: subs.length,
      withErrors: subs.filter((s) => s.lastError).length,
      lastError: subs.find((s) => s.lastError)?.lastError ?? null,
      lastSentAt: lastSent ? new Date(lastSent).toISOString() : null,
    };
  },
});
