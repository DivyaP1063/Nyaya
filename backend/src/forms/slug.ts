export function slugifyTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[’'`]/g, "")
    .replace(/&/g, "and")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 80) || "untitled";
}

export function formFilename(num: number, title: string): string {
  return `FORM-${num}_${slugifyTitle(title)}.pdf`;
}
