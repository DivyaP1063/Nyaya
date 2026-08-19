import { describe, expect, it } from "vitest";
import { formFilename, slugifyTitle } from "../src/forms/slug.js";

describe("slugifier", () => {
  it("handles punctuation and spaces", () => {
    expect(slugifyTitle("Bond and Bail-Bond for Attendance before Court")).toBe(
      "Bond-and-Bail-Bond-for-Attendance-before-Court",
    );
  });

  it("builds deterministic filenames", () => {
    expect(formFilename(12, "Bond and Bail-Bond for Attendance before Court")).toBe(
      "FORM-12_Bond-and-Bail-Bond-for-Attendance-before-Court.pdf",
    );
  });
});
