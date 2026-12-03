import { describe, expect, it } from "vitest";
import { buildPopupGrid, createColumnOrder, resolvePopupPointer } from "../src/authoring/popupLayout";

const base = {
  keyWidth: 44,
  keyHeight: 48,
  popupHeight: 56,
  popupBottomMargin: 8,
  trigger: { left: 200, width: 100, height: 52 },
  outer: { left: 0, right: 500 },
};

describe("popup grid layout", () => {
  it("uses Trime's max-five-column row packing", () => {
    const shape = (count: number) => {
      const grid = buildPopupGrid({ ...base, count });
      return [grid.rows, grid.columns];
    };

    expect(shape(1)).toEqual([1, 1]);
    expect(shape(3)).toEqual([1, 3]);
    expect(shape(5)).toEqual([1, 5]);
    expect(shape(6)).toEqual([2, 3]);
    expect(shape(9)).toEqual([2, 5]);
    expect(shape(11)).toEqual([3, 4]);
    expect(shape(15)).toEqual([3, 5]);
  });

  it("centres the focus column when the trigger has room on both sides", () => {
    const grid = buildPopupGrid({ ...base, count: 9 });
    expect(grid.focusColumn).toBe(2);
    expect(grid.columnOrder).toEqual([4, 2, 0, 1, 3]);
    expect(grid.keyOrders[0]).toEqual([4, 2, 0, 1, 3]);
    expect(grid.keyOrders[1]).toEqual([null, 7, 5, 6, 8]);
  });

  it("shifts the focus column near screen edges", () => {
    const left = buildPopupGrid({ ...base, count: 9, trigger: { left: 0, width: 100, height: 52 } });
    const right = buildPopupGrid({ ...base, count: 9, trigger: { left: 400, width: 100, height: 52 } });
    expect(left.focusColumn).toBe(0);
    expect(right.focusColumn).toBe(4);
  });

  it("positions the matrix above the trigger key", () => {
    const oneRow = buildPopupGrid({ ...base, count: 3 });
    const twoRows = buildPopupGrid({ ...base, count: 9 });
    expect(oneRow.offsetY + oneRow.rows * oneRow.keyHeight).toBeLessThan(0);
    expect(twoRows.offsetY + twoRows.rows * twoRows.keyHeight).toBeLessThan(0);
  });

  it("orders columns centre, right, then left", () => {
    expect(createColumnOrder(5, 2)).toEqual([4, 2, 0, 1, 3]);
    expect(createColumnOrder(4, 1)).toEqual([2, 0, 1, 3]);
  });
});

describe("popup pointer mapping", () => {
  const grid = buildPopupGrid({ ...base, count: 9 });

  it("maps the centred bottom cell to the default candidate", () => {
    expect(resolvePopupPointer(grid.keyWidth * 2 + 1, grid.keyHeight * 1.5, grid)).toEqual({
      type: "focus",
      index: 0,
    });
  });

  it("maps the row above to a higher candidate index", () => {
    expect(resolvePopupPointer(grid.keyWidth * 2 + 1, grid.keyHeight * 0.5, grid)).toEqual({
      type: "focus",
      index: 5,
    });
  });

  it("keeps focus over an empty padding cell", () => {
    expect(resolvePopupPointer(grid.keyWidth * 0.5, grid.keyHeight * 0.5, grid)).toEqual({ type: "keep" });
  });

  it("dismisses once the pointer moves two cells away", () => {
    expect(resolvePopupPointer(-3 * grid.keyWidth, grid.keyHeight, grid)).toEqual({ type: "dismiss" });
    expect(resolvePopupPointer(grid.keyWidth, -3 * grid.keyHeight, grid)).toEqual({ type: "dismiss" });
  });
});
