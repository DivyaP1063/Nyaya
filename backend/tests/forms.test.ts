import { describe, expect, it } from "vitest";
import { parseFormFixture } from "./formFixture.js";

describe("forms parser fixture", () => {
  it("scrapes title from a form page", () => {
    const page = `FORM  No. 2
SUMMONS  TO  AN  ACCUSED  PERSON
(See section 63)
To..............................................(name of accused)`;
    const parsed = parseFormFixture(page);
    expect(parsed?.num).toBe(2);
    expect(parsed?.title.toLowerCase()).toContain("summons");
    expect(parsed?.title.toLowerCase()).toContain("accused");
  });
});
