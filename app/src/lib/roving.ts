// Arrow-key movement inside one composite widget (a list of languages), so it takes one Tab stop instead of one per row.
export function moveIndex(current: number, key: string, count: number, page = 5): number {
  if (count <= 0) return -1;
  const last = count - 1;
  const from = Math.min(Math.max(current, 0), last);
  switch (key) {
    case "ArrowDown": case "ArrowRight": return Math.min(last, from + 1);
    case "ArrowUp": case "ArrowLeft": return Math.max(0, from - 1);
    case "Home": return 0;
    case "End": return last;
    case "PageDown": return Math.min(last, from + page);
    case "PageUp": return Math.max(0, from - page);
    default: return from;
  }
}
