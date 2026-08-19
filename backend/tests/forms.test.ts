import { describe, expect, it } from "vitest";
import { normalizeFormTitle, parseFormHeader } from "../src/forms/extract.js";

describe("forms parser", () => {
  it("scrapes title from a form page", () => {
    const page = `FORM  No. 2
SUMMONS  TO  AN  ACCUSED  PERSON
(See section 63)
To..............................................(name of accused)`;
    const parsed = parseFormHeader(page);
    expect(parsed?.num).toBe(2);
    expect(parsed?.title).toBe("SUMMONS TO AN ACCUSED PERSON");
  });

  it("joins gazette letter-spacing without hardcoding names", () => {
    expect(normalizeFormTitle("N OTICE FOR APPEARANCE BY THE POLICE")).toBe(
      "NOTICE FOR APPEARANCE BY THE POLICE",
    );
    expect(normalizeFormTitle("W ARRANT OF ARREST (")).toBe("WARRANT OF ARREST");
    expect(normalizeFormTitle("B OND AND BAIL-BOND AFTER ARREST UNDER A WARRANT")).toBe(
      "BOND AND BAIL-BOND AFTER ARREST UNDER A WARRANT",
    );
  });

  it("finds a form that starts after a gazette footer", () => {
    const page = `SEC. 1] THE GAZETTE OF INDIA EXTRAORDINARY 249
FORM No. 58
WARRANT OF IMPRISONMENT ON FORFEITURE OF BOND FOR GOOD BEHAVIOUR
(See section 491)`;
    const parsed = parseFormHeader(page);
    expect(parsed?.num).toBe(58);
    expect(parsed?.title).toMatch(/WARRANT OF IMPRISONMENT/i);
  });
});
