import { describe, expect, it } from "vitest";
import { extractCitedSections, validateCitations } from "../src/retrieval/citations.js";
import { detectSectionIntent, routeQuery } from "../src/retrieval/router.js";
import type { Hit } from "../src/retrieval/store.js";

const hit = (sec: string): Hit => ({
  id: sec,
  score: 1,
  chunk: {
    act: "BNSS",
    act_short: "BNSS",
    chapter: "I",
    chapter_title: "PRELIMINARY",
    section_number: sec,
    section_title: "Test",
    subsection: null,
    clause: null,
    text: "body",
    has_illustration: false,
    has_proviso: false,
    has_exception: false,
    has_explanation: false,
    page_start: 1,
    page_end: 1,
    chunk_id: `bnss-s${sec}-001`,
    source_uri: "x",
    ingested_at: "t",
    references: [],
    corpus: "statute",
  },
});

describe("citations", () => {
  it("strips invented sections", () => {
    const answer = "Murder is X [BNSS s.103] but also [BNSS s.999].";
    const { stripped } = validateCitations(answer, [hit("103")]);
    expect(stripped).toContain("[BNSS s.103]");
    expect(stripped).not.toContain("s.999");
  });

  it("extracts cites", () => {
    expect(extractCitedSections("See [BNSS s.35(3)]")).toEqual(["BNSS:35"]);
  });
});

describe("router", () => {
  it("detects section intent", () => {
    expect(detectSectionIntent("what is section 103 BNSS")?.section).toBe("103");
  });

  it("routes document questions", () => {
    expect(routeQuery("summarise this uploaded notice", true)).toBe("document");
    expect(routeQuery("what is inside the pdf", true)).toBe("document");
    expect(routeQuery("what is in the file", true)).toBe("document");
    expect(routeQuery("does this notice comply with section 35 BNSS?", true)).toBe("both");
    expect(routeQuery("what is inside the pdf", false)).toBe("statute");
  });
});
