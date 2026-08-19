export function parseFormFixture(text: string): { num: number; title: string } | null {
  const m = text.match(/FORM\s*No\.?\s*(\d+)\s+([\s\S]{3,180}?)(?:\[?\s*See section|\(See section)/i);
  if (!m) return null;
  return { num: Number(m[1]), title: m[2].replace(/\s+/g, " ").trim() };
}
