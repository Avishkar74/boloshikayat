import type { StructuredComplaint } from "./complaint.ts";

// Karnataka iPGRS description rules (verified on the live form, 29 Nov 2026; TRD Appendix A):
// 25 to 250 words, at most 2000 characters, and only English or Kannada letters, digits, spaces,
// commas and periods.

export const IPGRS_DESCRIPTION = { minWords: 25, maxWords: 250, maxChars: 2000 } as const;

const DISALLOWED = /[^A-Za-z0-9ಀ-೿ ,.]/g;
const words = (s: string) => s.split(" ").filter((w) => /[A-Za-z0-9ಀ-೿]/.test(w));

function clean(text: string): string {
  return text
    .replace(/[!?;:]+/g, ".") // sentence breaks the portal does not allow become periods
    .replace(/[\r\n\t]+/g, ". ")
    .replace(DISALLOWED, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.])/g, "$1") // no space before punctuation
    .replace(/([,.])(?=[^\s,.])/g, "$1 ") // one space after it
    .replace(/,+\./g, ".")
    .replace(/\.(\s*\.)+/g, ".")
    .replace(/,(\s*,)+/g, ",")
    .replace(/^[\s,.]+/, "")
    .trim();
}

const sentence = (s: string) => {
  const c = clean(s);
  return c && !c.endsWith(".") ? `${c}.` : c;
};

const CATEGORY_WORDS: Record<StructuredComplaint["category"], string> = {
  pothole: "a damaged road with a pothole",
  garbage: "uncollected garbage",
  streetlight: "a streetlight that is not working",
  drainage: "a blocked or overflowing drain",
  sewage: "a sewage problem",
  water_supply: "a water supply problem",
  illegal_dumping: "illegal dumping of waste",
  other: "a civic problem",
};

// Always returns a description the portal accepts. Short text is extended with plain sentences built from
// the complaint's own fields (never invented facts); long text is cut at a word boundary.
export function formatIpgrsDescription(c: Pick<StructuredComplaint, "description" | "summary" | "category" | "locationText" | "severity">): string {
  let text = sentence(c.description) || sentence(c.summary);
  const additions = [
    c.locationText && `The problem is at ${c.locationText}`,
    `This complaint is about ${CATEGORY_WORDS[c.category]}, and its urgency is ${c.severity}`,
    "I request the concerned department to inspect the location and fix the problem at the earliest",
    "Please keep me informed about the action taken on this complaint",
  ].filter(Boolean) as string[];
  for (const add of additions) {
    if (words(text).length >= IPGRS_DESCRIPTION.minWords) break;
    text = `${text} ${sentence(add)}`.trim();
  }

  const all = text.split(" ");
  if (words(text).length > IPGRS_DESCRIPTION.maxWords) text = all.slice(0, IPGRS_DESCRIPTION.maxWords).join(" ");
  if (text.length > IPGRS_DESCRIPTION.maxChars) text = text.slice(0, IPGRS_DESCRIPTION.maxChars).replace(/\s+\S*$/, "");
  text = text.replace(/[\s,]+$/, "");
  return text.endsWith(".") || text.length >= IPGRS_DESCRIPTION.maxChars ? text : `${text}.`;
}

export function isValidIpgrsDescription(text: string): boolean {
  const n = words(text).length;
  return !/[^A-Za-z0-9ಀ-೿ ,.]/.test(text)
    && n >= IPGRS_DESCRIPTION.minWords && n <= IPGRS_DESCRIPTION.maxWords && text.length <= IPGRS_DESCRIPTION.maxChars;
}

// Address field (verified, 29 Nov 2026): at most 200 characters of Kannada or English letters, digits, spaces
// and - # , . ( ) : & / '. Phone geocoders start addresses with a Plus Code ("XJ6Q+9FX, ..."), which fails it.
export const IPGRS_ADDRESS_MAX = 200;
const PLUS_CODE = /\b[2-9CFGHJMPQRVWX]{4,8}\+[2-9CFGHJMPQRVWX]{2,3}\b,?\s*/gi;
const ADDRESS_DISALLOWED = /[^A-Za-z0-9ಀ-೿‌‍\s\-#,.():&/']/g;

export function formatIpgrsAddress(address: string): string {
  const cleaned = address
    .replace(PLUS_CODE, "")
    .replace(ADDRESS_DISALLOWED, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+,/g, ",")
    .replace(/^[\s,.\-]+|[\s,\-]+$/g, "");
  if (cleaned.length <= IPGRS_ADDRESS_MAX) return cleaned;
  return cleaned.slice(0, IPGRS_ADDRESS_MAX).replace(/[\s,]+[^\s,]*$/, "");
}

export function isValidIpgrsAddress(address: string): boolean {
  return address.length > 0 && address.length <= IPGRS_ADDRESS_MAX
    && /^[A-Za-z0-9ಀ-೿‌‍\s\-#,.():&/']+$/.test(address);
}
