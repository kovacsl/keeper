/** Split narrative into page-sized chunks without changing its characters.
 *
 * `measure` returns the rendered width of one line in the active font. Pages
 * retain whitespace and explicit line breaks so they can be displayed with
 * `white-space: pre-wrap`; joining them reconstructs the source exactly.
 */
export function paginateText(
  text: string,
  maxLines: number,
  maxWidth: number,
  measure: (line: string) => number,
): string[] {
  if (!Number.isFinite(maxLines) || maxLines < 1 || !Number.isInteger(maxLines)) {
    throw new RangeError("maxLines must be a positive integer");
  }
  if (!Number.isFinite(maxWidth) || maxWidth <= 0) {
    throw new RangeError("maxWidth must be positive");
  }
  if (!text) return [""];

  // Code points ensure that a hard break inside a long word never bisects a
  // UTF-16 surrogate pair. Keep each line's characters contiguous in `text`.
  const chars = Array.from(text);
  const pages: string[] = [];
  let start = 0;
  let page = "";
  let lines = 0;
  while (start < chars.length) {
    let end = start;
    let lastBreak = -1;
    let line = "";
    while (end < chars.length) {
      const ch = chars[end];
      // Preserve Windows and Unix line endings as single logical breaks.
      if (ch === "\n" || ch === "\r") {
        end += ch === "\r" && chars[end + 1] === "\n" ? 2 : 1;
        break;
      }
      const candidate = line + ch;
      if (measure(candidate) > maxWidth && end > start) {
        if (lastBreak > start) end = lastBreak;
        break;
      }
      line = candidate;
      end++;
      if (/\s/u.test(ch)) lastBreak = end;
    }
    // One character may be wider than the page; still advance without loss.
    if (end === start) end++;
    page += chars.slice(start, end).join("");
    start = end;
    lines++;
    if (lines === maxLines) {
      pages.push(page);
      page = "";
      lines = 0;
    }
  }
  if (page) pages.push(page);
  return pages;
}

/** Group items without mutation; invalid page sizes safely fall back to one. */
export function paginateItems<T>(items: readonly T[], pageSize: number): T[][] {
  const size = Number.isFinite(pageSize) ? Math.max(1, Math.floor(pageSize)) : 1;
  const pages: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    pages.push(items.slice(start, start + size));
  }
  return pages;
}
