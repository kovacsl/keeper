import { describe, expect, it } from "vitest";
import { paginateItems, paginateText } from "../src/mobile-pagination";

const width = (line: string) => Array.from(line).length;

describe("mobile narrative pagination", () => {
  it("wraps at words and preserves spaces and paragraph breaks", () => {
    const text = "The lamp is old.\n\nThe sea is dark.";
    const pages = paginateText(text, 2, 10, width);
    expect(pages).toEqual(["The lamp is old.\n", "\nThe sea ", "is dark."]);
    expect(pages.join("")).toBe(text);
  });

  it("breaks overlong words without dropping Unicode characters", () => {
    const text = "🌊🌊🌊🌊🌊 lighthousekeeper";
    const pages = paginateText(text, 1, 4, width);
    expect(pages.join("")).toBe(text);
    expect(pages).toContain("🌊🌊🌊🌊");
    expect(pages.every((page) => !/[\uD800-\uDBFF]$/.test(page))).toBe(true);
  });

  it("preserves blank lines and CRLF line endings", () => {
    const text = "First\r\n\r\nSecond\nthird";
    const pages = paginateText(text, 2, 20, width);
    expect(pages).toEqual(["First\r\n\r\n", "Second\nthird"]);
    expect(pages.join("")).toBe(text);
  });

  it("always progresses when a single glyph is wider than the viewport", () => {
    expect(paginateText("abc", 2, 1, () => 2)).toEqual(["ab", "c"]);
    expect(paginateText("", 2, 10, width)).toEqual([""]);
  });

  it("rejects unusable dimensions", () => {
    expect(() => paginateText("x", 0, 10, width)).toThrow(RangeError);
    expect(() => paginateText("x", 2, 0, width)).toThrow(RangeError);
  });
});


describe("mobile item pagination", () => {
  it("preserves the order and identity of every element", () => {
    const items = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }];
    const pages = paginateItems(items, 2);
    expect(pages.map((page) => page.length)).toEqual([2, 2, 1]);
    expect(pages.flat()).toEqual(items);
    expect(pages[0][0]).toBe(items[0]);
  });

  it("handles empty items and invalid page sizes without losing elements", () => {
    expect(paginateItems([], 0)).toEqual([]);
    for (const size of [0, -2, NaN, Infinity]) {
      expect(paginateItems([1, 2, 3], size)).toEqual([[1], [2], [3]]);
    }
    expect(paginateItems([1, 2, 3], 1.9)).toEqual([[1], [2], [3]]);
  });
});
