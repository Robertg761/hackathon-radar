// Calendar feed: liked and entered hackathons' deadlines as a subscribable
// .ics URL (Google Calendar, Apple Calendar, Outlook). Served by convex/http.ts.

import { v } from "convex/values";
import { internalQuery, mutation, query } from "./_generated/server";
import { checkVisitorId, visitorIdArg } from "./lib/visitor";

export const myFeed = query({
  args: { visitorId: visitorIdArg },
  handler: async (ctx, { visitorId }) => {
    checkVisitorId(visitorId);
    const feed = await ctx.db
      .query("calendarFeeds")
      .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
      .unique();
    return feed?.token ?? null;
  },
});

export const createFeed = mutation({
  args: { visitorId: visitorIdArg },
  handler: async (ctx, { visitorId }) => {
    checkVisitorId(visitorId);
    const existing = await ctx.db
      .query("calendarFeeds")
      .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
      .unique();
    if (existing) return existing.token;
    const token = crypto.randomUUID();
    await ctx.db.insert("calendarFeeds", { visitorId, token });
    return token;
  },
});

/** Liked and entered hackathons with an upcoming-or-recent deadline. */
export const feedItems = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const feed = await ctx.db
      .query("calendarFeeds")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (!feed) return null;
    const statuses = await ctx.db
      .query("visitorStatus")
      .withIndex("by_visitor", (q) => q.eq("visitorId", feed.visitorId))
      .take(500);
    const out = [];
    for (const s of statuses) {
      if (s.status !== "liked" && s.status !== "entered") continue;
      const h = await ctx.db.get(s.hackathonId);
      if (!h?.deadlineAt) continue;
      out.push({
        id: h._id,
        name: h.name,
        url: h.url,
        deadlineAt: h.deadlineAt,
        prizeSummary: h.prizeSummary,
        status: s.status,
      });
    }
    return out;
  },
});
