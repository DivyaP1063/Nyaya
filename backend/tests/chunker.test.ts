import { describe, expect, it } from "vitest";
import { detectAct, extractReferences, parseStatutePages, stripGazetteChrome } from "../src/ingestion/chunker.js";

describe("chunker", () => {
  it("detects BNSS from gazette title page", () => {
    const a = detectAct("THE BHARATIYA NAGARIK SURAKSHA SANHITA, 2023 NO. 46 OF 2023");
    expect(a.act_short).toBe("BNSS");
  });

  it("does not split a short section", () => {
    const pages = [
      `CHAPTER I\nPRELIMINARY\n1. (1) This Act may be called the Bharatiya Nagarik Suraksha Sanhita, 2023.\n(2) It shall come into force on such date.\nShort title, extent and commencement.\n2. (1) In this Sanhita, unless the context otherwise requires,—\n(a) "audio-video electronic means" shall include use of any communication device.\nDefinitions.`,
    ];
    const chunks = parseStatutePages(pages, "test.pdf", 4000);
    const s1 = chunks.filter((c) => c.section_number === "1");
    expect(s1.length).toBe(1);
    expect(s1[0].has_proviso).toBe(false);
  });

  it("keeps provisos attached to the parent section", () => {
    const pages = [
      `\n9. (1) In every district there shall be courts.\nProvided that the State Government may establish Special Courts.\nCourts of Judicial Magistrates.`,
    ];
    const chunks = parseStatutePages(pages, "test.pdf");
    expect(chunks.some((c) => c.has_proviso && c.text.includes("Provided that"))).toBe(true);
  });

  it("extracts cross-references", () => {
    expect(extractReferences("as provided in section 64, section 65 or section 66")).toContain("s.64");
  });

  it("does not treat form pages as extra sections", () => {
    const pages = Array.from({ length: 192 }, (_, i) =>
      i === 189 ? "THE SECOND SCHEDULE\nFORM No. 1\nNOTICE" : `\n${i + 1}. (1) Section body on page.`,
    );
    pages[0] = "THE BHARATIYA NAGARIK SURAKSHA SANHITA, 2023\n1. (1) Short title.";
    const chunks = parseStatutePages(pages, "test.pdf", 4000);
    expect(chunks.every((c) => c.page_end < 190)).toBe(true);
  });

  it("attaches delayed marginal titles to earlier sections", () => {
    const pages = [
      `THE BHARATIYA NAGARIK SURAKSHA SANHITA, 2023
66. Where the person summoned cannot be found, the summons may be served on an adult member of his family.
67. If service cannot be effected as before provided, the officer shall affix a duplicate.
72. (1) Every warrant of arrest issued by a Court under this Sanhita shall be in writing.
Service when
persons
summoned
cannot be
found.
Procedure
when service
cannot be
effected as
before
provided.`,
    ];
    const chunks = parseStatutePages(pages, "test.pdf", 8000);
    const s66 = chunks.find((c) => c.section_number === "66");
    expect(s66?.section_title?.toLowerCase()).toMatch(/service when|summoned/);
  });
});
