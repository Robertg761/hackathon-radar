/** A short, verbatim excerpt from the event page captured during enrichment. */
export type EligibilityEvidence = {
  text: string;
  url: string;
};

const MAX_EXCERPT_LENGTH = 400;

export function eligibilitySourceUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

const normalizeSpace = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * The extractor proposes a passage. Trust only matching source text, allowing
 * whitespace and Markdown line/list markers to differ. Require complete source
 * lines to avoid turning half a sentence into a different eligibility claim.
 */
export function verifyEligibilityExcerpt(
  candidate: unknown,
  markdown: string,
  sourceUrl?: string,
): EligibilityEvidence | undefined {
  const url = eligibilitySourceUrl(sourceUrl);
  if (!url || typeof candidate !== "string") return undefined;
  const proposed = normalizeSpace(candidate);
  if (proposed.length < 8 || proposed.length > MAX_EXCERPT_LENGTH) return undefined;

  const lines = markdown.split(/\r?\n/).map((line) => {
    // The marker belongs to Firecrawl's Markdown, not the displayed wording.
    return normalizeSpace(line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, ""));
  });
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i] || !proposed.startsWith(lines[i])) continue;
    const excerptLines = [lines[i]];
    let passage = lines[i];
    // Consecutive list items may be separated by blank lines in Markdown.
    for (let j = i + 1; passage.length < proposed.length && j < lines.length; j++) {
      if (!lines[j]) continue;
      excerptLines.push(lines[j]);
      passage += " " + lines[j];
      if (!proposed.startsWith(passage)) break;
    }
    if (passage === proposed) return { text: excerptLines.join("\n"), url };
  }
  return undefined;
}
