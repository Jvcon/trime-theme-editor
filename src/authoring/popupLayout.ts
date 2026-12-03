/**
 * Layout maths for Trime's gesture popup keyboard.
 *
 * Mirrors `PopupKeyboardUi` in osfans/trime: at most five columns, rows filled
 * around an initial focus column near the trigger key, and rows stored with
 * index 0 at the bottom (closest to the trigger key). Keeping this pure lets
 * the preview use the same matrix for rendering and pointer hit-testing.
 */

export type PopupBox = {
  left: number;
  width: number;
  height: number;
};

export type PopupOuterBounds = {
  left: number;
  right: number;
};

export type PopupGridOptions = {
  count: number;
  keyWidth: number;
  keyHeight: number;
  popupHeight: number;
  popupBottomMargin?: number;
  trigger: PopupBox;
  outer: PopupOuterBounds;
};

export type PopupGrid = {
  count: number;
  rows: number;
  columns: number;
  focusRow: number;
  focusColumn: number;
  columnOrder: number[];
  /** `null` cells are empty padding around the final row. Row 0 is the bottom. */
  keyOrders: Array<Array<number | null>>;
  keyWidth: number;
  keyHeight: number;
  /** Offset of the matrix top-left from the trigger's top-left. */
  offsetX: number;
  offsetY: number;
};

export type PopupPointerResult =
  | { type: "focus"; index: number }
  | { type: "keep" }
  | { type: "dismiss" };

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Center, then right, then left, skipping columns outside the available space. */
export function createColumnOrder(columns: number, initialFocus: number): number[] {
  const order = new Array<number>(columns).fill(-1);
  let next = 0;
  order[initialFocus] = next++;
  for (let i = 1; i < columns * 2; i += 1) {
    const sign = i % 2 === 0 ? -1 : 1;
    const delta = Math.round(i / 2);
    const column = initialFocus + sign * delta;
    if (column < 0 || column >= columns) continue;
    order[column] = next++;
  }
  return order;
}

export function initialFocusColumn(
  columns: number,
  keyWidth: number,
  outer: PopupOuterBounds,
  trigger: PopupBox,
): number {
  const leftSpace = trigger.left - outer.left;
  const rightSpace = outer.right - (trigger.left + trigger.width);
  let column = Math.floor((columns - 1) / 2);
  while (column > 0 && keyWidth * column > leftSpace) column -= 1;
  while (column < columns - 1 && keyWidth * (columns - column - 1) > rightSpace) column += 1;
  return clamp(column, 0, columns - 1);
}

export function buildPopupGrid(options: PopupGridOptions): PopupGrid {
  const { count, keyWidth, keyHeight, popupHeight, popupBottomMargin = 0, trigger, outer } = options;
  if (count <= 0) {
    return {
      count: 0,
      rows: 0,
      columns: 0,
      focusRow: 0,
      focusColumn: 0,
      columnOrder: [],
      keyOrders: [],
      keyWidth,
      keyHeight,
      offsetX: 0,
      offsetY: 0,
    };
  }

  const rows = Math.ceil(count / 5);
  const columns = Math.ceil(count / rows);
  const focusRow = 0;
  const focusColumn = initialFocusColumn(columns, keyWidth, outer, trigger);
  const columnOrder = createColumnOrder(columns, focusColumn);
  const keyOrders = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) => {
      const index = row * columns + columnOrder[column];
      return index < count ? index : null;
    }),
  );

  return {
    count,
    rows,
    columns,
    focusRow,
    focusColumn,
    columnOrder,
    keyOrders,
    keyWidth,
    keyHeight,
    // Same anchoring as Trime: the initial focus column is horizontally
    // centred on the trigger. Vertically, some themes place the popup partly
    // over the key; the preview keeps a small gap above the key so the matrix
    // stays readable while preserving a theme's higher placement.
    offsetX: (trigger.width - keyWidth) / 2 - keyWidth * focusColumn,
    offsetY: Math.min(
      trigger.height - popupHeight - popupBottomMargin - keyHeight * (rows - 1),
      -keyHeight * rows - 4,
    ),
  };
}

/**
 * Maps pointer coordinates relative to the matrix top-left to a candidate.
 * Empty cells keep the previous focus; moving two cells away dismisses, which
 * matches Trime's loose cancellation margin.
 */
export function resolvePopupPointer(
  x: number,
  y: number,
  grid: PopupGrid,
  tolerance = 2,
): PopupPointerResult {
  if (grid.rows === 0 || grid.columns === 0) return { type: "dismiss" };
  const outsideX = x < -tolerance * grid.keyWidth
    || x >= (grid.columns + tolerance) * grid.keyWidth;
  const outsideY = y < -tolerance * grid.keyHeight
    || y >= (grid.rows + tolerance) * grid.keyHeight;
  if (outsideX || outsideY) return { type: "dismiss" };

  const column = clamp(Math.floor(x / grid.keyWidth), 0, grid.columns - 1);
  const rowFromTop = clamp(Math.floor(y / grid.keyHeight), 0, grid.rows - 1);
  const rowFromBottom = grid.rows - 1 - rowFromTop;
  const index = grid.keyOrders[rowFromBottom][column];
  return index === null ? { type: "keep" } : { type: "focus", index };
}
