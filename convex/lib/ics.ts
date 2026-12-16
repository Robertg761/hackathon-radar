// Minimal iCalendar (RFC 5545) builder for hackathon deadlines. Pure, so the
// browser (single-event download) and Convex (subscribable feed) share it.

export type IcsHackathon = {
  id: string;
  name: string;
  url: string;
  deadlineAt?: number;
  prizeSummary?: string;
  status?: string;
};

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

const escapeText = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Fold lines longer than 75 octets, as the spec requires. */
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = " " + rest.slice(74);
  }
  out.push(rest);
  return out.join("\r\n");
}

/** One 30-minute event ending at each deadline, with a reminder a day before. */
export function buildIcs(items: IcsHackathon[], calName: string, now: number) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Hackathon Radar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(calName)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
  ];
  for (const h of items) {
    if (!h.deadlineAt) continue;
    const desc = [
      h.status === "entered" ? "You marked this as entered." : null,
      h.prizeSummary ? `Prizes: ${h.prizeSummary}` : null,
      h.url,
    ]
      .filter(Boolean)
      .join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${h.id}@hackathon-radar`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(h.deadlineAt - 30 * 60_000)}`,
      `DTEND:${stamp(h.deadlineAt)}`,
      `SUMMARY:${escapeText(`Deadline: ${h.name}`)}`,
      `DESCRIPTION:${escapeText(desc)}`,
      `URL:${h.url}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(`${h.name} closes in 24 hours`)}`,
      "TRIGGER:-PT24H",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
