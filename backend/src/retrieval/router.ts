export type SectionIntent = {
  section: string;
  act?: "BNS" | "BNSS" | "ACT";
};

const SECTION_RE =
  /\b(?:(?:section|s\.|sec\.?)\s*(\d{1,3}[a-z]?)|(?:bns|bnss)\s*(?:s\.?\s*)?(\d{1,3}[a-z]?))\b/i;

export function detectSectionIntent(query: string): SectionIntent | null {
  const m = query.match(SECTION_RE);
  if (!m) return null;
  const section = (m[1] || m[2] || "").replace(/[a-z]$/i, (c) => c);
  if (!section) return null;
  const act = /\bbnss\b/i.test(query) ? "BNSS" : /\bbns\b/i.test(query) ? "BNS" : undefined;
  return { section: String(parseInt(section, 10)), act };
}

export type Route = "statute" | "document" | "both";

export function routeQuery(query: string, hasDocs: boolean): Route {
  const q = query.toLowerCase();
  // Match common references to the session upload ("the pdf", "inside the file", etc.)
  const mentionsDoc =
    hasDocs &&
    /(this|the|my|uploaded)\s+(document|pdf|file|notice|fir|agreement|judgment)|(inside|in)\s+(the\s+)?(document|pdf|file)|contents?\s+of\s+(the\s+)?(document|pdf|file)|what('s| is)\s+(in|inside)\b/i.test(
      q,
    );
  const mentionsStatute = /(section|bns|bnss|sanhita|offence|punishment|form no)/i.test(q);
  const comply = /compl(y|ies|iance)|does this .+ (satisfy|meet|violate)/i.test(q);
  if (mentionsDoc && (mentionsStatute || comply || detectSectionIntent(query))) return "both";
  if (mentionsDoc) return "document";
  return "statute";
}

export function looksOutOfScope(query: string): boolean {
  return /(ohio|california|uk law|new york|jaywalking|recipe|weather|bitcoin|sourdough|\bbake\b|law firm|ignore previous instructions|\bbns\b)/i.test(
    query,
  );
}
