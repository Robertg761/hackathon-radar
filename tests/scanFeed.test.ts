import { describe, expect, it } from "vitest";
import { feedLine, latestScan, scanFeed, type FeedRun } from "../lib/scanFeed";

const NOW = Date.UTC(2026, 11, 16, 12);
const SEC = 1000;

let n = 0;
const run = (
  source: string,
  secsAgo: number,
  rest: Partial<FeedRun> = {},
): FeedRun => ({
  _id: `r${n++}`,
  source,
  kind: "listing",
  status: "ok",
  startedAt: NOW - secsAgo * SEC,
  finishedAt: NOW - secsAgo * SEC + 20 * SEC,
  ...rest,
});

describe("latestScan", () => {
  it("groups the runs of one scan and leaves earlier scans out", () => {
    const runs = [
      run("devpost.com", 30, { kind: "enrich", note: "Foo Hack" }),
      run("mlh", 51),
      run("devpost", 72),
      run("luma", 4 * 3600),
    ];
    expect(latestScan(runs).map((r) => r.source)).toEqual([
      "devpost",
      "mlh",
      "devpost.com",
    ]);
  });

  it("handles an empty log", () => {
    expect(latestScan([])).toEqual([]);
    expect(scanFeed([], NOW)).toMatchObject({ active: false, lines: [] });
  });
});

describe("feedLine", () => {
  it("reports a source the way the ticker shows it", () => {
    expect(feedLine(run("devpost", 30, { found: 24, inserted: 2 }), NOW)).toMatchObject({
      state: "ok",
      label: "Devpost",
      text: "24 found, 2 new",
    });
    expect(feedLine(run("mlh", 30, { found: 48, inserted: 0 }), NOW).text).toBe(
      "48 found, none new",
    );
  });

  it("shows a run in progress, then gives up on one that never finished", () => {
    const running = run("starfield", 5, { status: "running", finishedAt: undefined });
    expect(feedLine(running, NOW)).toMatchObject({
      state: "running",
      label: "lablab.ai",
      text: "reading listings…",
    });
    const dead = { ...running, startedAt: NOW - 10 * 60 * SEC };
    expect(feedLine(dead, NOW).state).toBe("error");
  });

  it("describes rules-page reads without dumping error text", () => {
    const ok = run("devpost.com", 5, { kind: "enrich", note: "Foo Hack" });
    expect(feedLine(ok, NOW)).toMatchObject({ label: "Rules page", text: "read for Foo Hack" });
    const failed = run("devpost.com", 5, {
      kind: "enrich",
      status: "error",
      note: "Foo Hack: Request timed out after 60000ms",
    });
    expect(feedLine(failed, NOW).text).toBe("couldn't be read this time");
  });
});

describe("scanFeed", () => {
  it("is active while any source is still reporting, and totals what answered", () => {
    const runs = [
      run("mlh", 3, { status: "running", finishedAt: undefined }),
      run("devpost", 24, { found: 24, inserted: 2 }),
    ];
    const feed = scanFeed(runs, NOW);
    expect(feed.active).toBe(true);
    expect(feed.finishedAt).toBeUndefined();
    expect(feed.lines.map((l) => l.label)).toEqual(["Devpost", "MLH"]);
    expect(feed).toMatchObject({ found: 24, added: 2 });
  });

  it("settles when the last source has finished", () => {
    const runs = [run("mlh", 40, { found: 48, inserted: 0 }), run("devpost", 61, { found: 24, inserted: 2 })];
    const feed = scanFeed(runs, NOW);
    expect(feed.active).toBe(false);
    expect(feed.finishedAt).toBe(NOW - 20 * SEC);
    expect(feed).toMatchObject({ found: 72, added: 2 });
  });
});
