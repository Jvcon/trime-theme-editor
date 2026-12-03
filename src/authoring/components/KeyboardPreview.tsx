import { useEffect, useRef, useState } from "react";
import { isMacroAction } from "../actionModel";
import { buildPopupGrid, resolvePopupPointer, type PopupGrid } from "../popupLayout";
import type { KeySlot, LayoutPreset, Orientation, PresetLibraries, ProjectBundle, ProjectMetrics } from "../types";
import { actionLabel, defaultChrome, isPlaceholder, keyStyleColors, popupStyleColors, rowPercentages, tokenValue } from "../utils";

export type KeyPosition = { row: number; key: number };
export type DropPosition = { row: number; index: number };

type Props = {
  project: ProjectBundle;
  libs: PresetLibraries;
  layout: LayoutPreset;
  metrics: ProjectMetrics;
  orientation: Orientation;
  /** "device" keeps a phone-like width for portrait; "full" uses the container. */
  fit?: "device" | "full";
  /** Draw the candidate bar and toolbar around the keys. */
  chrome?: boolean;
  /** Enable selection, drag & drop, long press and popup. */
  interactive?: boolean;
  selected?: KeyPosition;
  onSelect?: (position: KeyPosition) => void;
  popup?: KeyPosition | null;
  onPopup?: (position: KeyPosition) => void;
  onMoveKey?: (from: KeyPosition, to: DropPosition) => void;
  onMessage?: (message: string) => void;
  onClosePopup?: () => void;
};

/**
 * The single keyboard renderer used by the persistent preview and the layout
 * editor. Read-only when `interactive` is false.
 */
export function KeyboardPreview({
  project, libs, layout, metrics, orientation, fit = "device",
  chrome = false, interactive = false,
  selected, onSelect, popup, onPopup, onMoveKey, onMessage, onClosePopup,
}: Props) {
  const [drag, setDrag] = useState<KeyPosition | null>(null);
  const [drop, setDrop] = useState<DropPosition | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const popupMatrixRef = useRef<HTMLDivElement | null>(null);
  const popupDismissed = useRef(false);
  const popupFocusRef = useRef(0);
  const [surfaceWidth, setSurfaceWidth] = useState(0);
  const [popupFocus, setPopupFocus] = useState(0);

  const card = project.theme[project.variant] ?? libs.themeCards[0];
  const color = (token: string, fallback: string) => {
    const value = tokenValue(card, token);
    return value && value !== "transparent" ? value : fallback;
  };
  const colors = {
    bg: color("bg", "#202124"),
    surface: color("surface", "#2d2f31"),
    surfaceAlt: color("surfaceAlt", "#3c4043"),
    border: color("border", "#5f6368"),
    text: color("text", "#e8eaed"),
    textMuted: color("textMuted", "#9aa0a6"),
    primary: color("primary", "#8ab4f8"),
    onPrimary: color("onPrimary", "#202124"),
  };
  const popupColors = popupStyleColors(card, project.keyStyles);
  const toolbar = (project.chrome ?? defaultChrome()).toolbar;
  const rowHeight = (row: LayoutPreset["rows"][number], key?: KeySlot) =>
    Math.max(24, row.height ?? key?.height ?? metrics.keyHeight ?? 48);

  const resetDrag = () => {
    setDrag(null);
    setDrop(null);
  };

  const moveTo = (from: KeyPosition, to: DropPosition) => {
    onMoveKey?.(from, to);
    resetDrag();
  };

  const popupKey = popup ? layout.rows[popup.row]?.keys[popup.key] : undefined;
  const popupRow = popup ? layout.rows[popup.row] : undefined;
  const popupEntries = popupKey?.long_press?.mode === "popup"
    ? popupKey.long_press.items.map((item, index) => {
      const label = actionLabel(item, libs);
      return {
        key: String(index),
        label,
        message: isMacroAction(item) ? `popup runs: ${label}` : `popup commits: ${label}`,
      };
    })
    : [];

  useEffect(() => {
    const element = surfaceRef.current;
    if (!element) return;
    const update = () => setSurfaceWidth(element.clientWidth);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    popupDismissed.current = false;
    popupFocusRef.current = 0;
    setPopupFocus(0);
  }, [popup?.row, popup?.key]);

  useEffect(() => {
    if (!popup) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClosePopup?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [popup, onClosePopup]);

  const popupKeyWidth = Math.max(24, metrics.popupWidth ?? 44);
  const popupKeyHeight = Math.max(24, metrics.popupKeyHeight ?? 48);
  const popupTextSize = Math.min(metrics.popupTextSize ?? 22, 24);
  let popupGrid: PopupGrid | undefined;
  let popupPosition = { left: 0, top: 0 };
  if (popup && popupRow && popupEntries.length > 0) {
    const percentages = rowPercentages(popupRow);
    const triggerWidthPercent = percentages[popup.key] ?? 100;
    const centerPercent = percentages.slice(0, popup.key).reduce((sum, value) => sum + value, 0)
      + triggerWidthPercent / 2;
    const contentWidth = Math.max(1, surfaceWidth > 8 ? surfaceWidth - 8 : 320);
    const triggerLeft = contentWidth * centerPercent / 100;
    const triggerWidth = contentWidth * triggerWidthPercent / 100;
    let triggerTop = 4;
    for (let index = 0; index < popup.row; index += 1) {
      triggerTop += rowHeight(layout.rows[index]) + 2;
    }
    popupGrid = buildPopupGrid({
      count: popupEntries.length,
      keyWidth: popupKeyWidth,
      keyHeight: popupKeyHeight,
      popupHeight: Math.max(28, metrics.popupHeight ?? 56),
      popupBottomMargin: Math.max(0, metrics.popupBottomMargin ?? 8),
      trigger: {
        left: triggerLeft,
        width: triggerWidth,
        height: rowHeight(popupRow, popupKey),
      },
      outer: { left: 0, right: contentWidth },
    });
    popupPosition = {
      left: 4 + triggerLeft + popupGrid.offsetX,
      top: triggerTop + popupGrid.offsetY,
    };
  }

  const commitPopup = (index: number) => {
    const entry = popupEntries[index];
    if (!entry) return;
    onMessage?.(entry.message);
    onClosePopup?.();
  };

  const focusPopup = (index: number) => {
    popupFocusRef.current = index;
    setPopupFocus(index);
  };

  const movePopupFocus = (clientX: number, clientY: number) => {
    const element = popupMatrixRef.current;
    if (!element || !popupGrid) return;
    const rect = element.getBoundingClientRect();
    const result = resolvePopupPointer(clientX - rect.left, clientY - rect.top, popupGrid);
    if (result.type === "dismiss") {
      popupDismissed.current = true;
      onClosePopup?.();
    } else if (result.type === "focus") {
      focusPopup(result.index);
    }
  };

  const commitPopupFocus = () => {
    if (popupDismissed.current) return;
    commitPopup(popupFocusRef.current);
  };

  return (
    <div className="mx-auto w-full" style={{ maxWidth: fit === "device" && orientation === "portrait" ? 360 : undefined }}>
      <div className="overflow-visible rounded-2xl border-2 p-2 shadow-preview" style={{ borderColor: colors.border, background: colors.bg }}>
        {chrome ? (
          <>
            <div className="mb-1 flex items-center gap-stack rounded px-2 py-1" style={{ background: colors.surfaceAlt, color: colors.text }}>
              <span className="text-3xs" style={{ color: colors.textMuted }}>候选</span>
              <span className="text-caption">你好</span>
              <span className="text-4xs" style={{ color: colors.textMuted }}>nǐ hǎo</span>
              <span className="ml-auto text-4xs" style={{ color: colors.textMuted }}>1/9</span>
            </div>

            <div className="mb-1 flex items-center gap-1 rounded px-1 py-1" style={{ background: colors.surfaceAlt }}>
              <span className="rounded border px-1.5 py-0.5 text-4xs" style={{ borderColor: colors.border, color: colors.text }}>⌄</span>
              <span className="rounded border px-1.5 py-0.5 text-4xs" style={{ borderColor: colors.border, color: colors.text }}>
                {toolbar.primaryButton.label ?? toolbar.primaryButton.action.split("_").pop() ?? "Sym"}
              </span>
              <span className="ml-auto flex gap-1">
                {toolbar.buttons.slice(0, 6).map((button, index) => (
                  <span key={`${button.action}-${index}`} className="rounded border px-1.5 py-0.5 text-4xs" style={{ borderColor: colors.border, color: colors.textMuted }}>
                    {(button.label ?? button.action.split("_").pop() ?? "·").slice(0, 6)}
                  </span>
                ))}
              </span>
            </div>
          </>
        ) : null}

        <div ref={surfaceRef} className="relative rounded-lg p-1" style={{ background: colors.surface }}>
          {layout.rows.length === 0 ? (
            <p className="p-2 text-2xs" style={{ color: colors.textMuted }}>这个布局还没有行。</p>
          ) : null}

          {layout.rows.map((row, rowIndex) => {
            const percentages = rowPercentages(row);
            return (
            <div
              key={rowIndex}
              className={`mb-0.5 flex gap-0.5 last:mb-0 ${
                interactive && drop?.row === rowIndex && drop.index >= row.keys.length ? "rounded ring-1 ring-primary" : ""
              }`}
              onDragOver={interactive ? (event) => {
                if (!drag) return;
                event.preventDefault();
                setDrop({ row: rowIndex, index: row.keys.length });
              } : undefined}
              onDrop={interactive ? (event) => {
                if (!drag) return;
                event.preventDefault();
                moveTo(drag, { row: rowIndex, index: row.keys.length });
              } : undefined}
            >
              {row.keys.map((key, keyIndex) => (
                <PreviewKey
                  key={keyIndex}
                  slot={key}
                  widthPercent={percentages[keyIndex] ?? 100}
                  height={rowHeight(row, key)}
                  colors={keyStyleColors(card, project.keyStyles, key.style)}
                  interactive={interactive}
                  selected={interactive && selected?.row === rowIndex && selected?.key === keyIndex}
                  dragging={drag?.row === rowIndex && drag.key === keyIndex}
                  dropBefore={Boolean(drag) && drop?.row === rowIndex && drop.index === keyIndex}
                  actionText={actionLabel(key.click, libs)}
                  onSelect={() => onSelect?.({ row: rowIndex, key: keyIndex })}
                  onPopup={() => onPopup?.({ row: rowIndex, key: keyIndex })}
                  popupActive={Boolean(popup && popup.row === rowIndex && popup.key === keyIndex)}
                  onPopupMove={popup && popup.row === rowIndex && popup.key === keyIndex
                    ? (event) => movePopupFocus(event.clientX, event.clientY)
                    : undefined}
                  onPopupUp={popup && popup.row === rowIndex && popup.key === keyIndex
                    ? () => commitPopupFocus()
                    : undefined}
                  onLongPress={() => {
                    if (key.long_press?.mode === "popup") onPopup?.({ row: rowIndex, key: keyIndex });
                    else if (key.long_press?.mode === "action") onMessage?.(`long click commits: ${actionLabel(key.long_press.action, libs)}`);
                  }}
                  onDragStart={() => setDrag({ row: rowIndex, key: keyIndex })}
                  onDragEnd={resetDrag}
                  onDragOver={(event) => {
                    if (!interactive) return;
                    event.preventDefault();
                    event.stopPropagation();
                    setDrop({ row: rowIndex, index: keyIndex });
                  }}
                  onDrop={(event) => {
                    if (!interactive) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (drag) moveTo(drag, { row: rowIndex, index: keyIndex });
                  }}
                />
              ))}
            </div>
            );
          })}

          {popupGrid && popupEntries.length > 0 ? (() => {
            const grid = popupGrid;
            return (
              <div
                ref={popupMatrixRef}
                className="pointer-events-auto absolute z-20 grid overflow-hidden rounded-lg shadow-overlay"
                style={{
                  left: popupPosition.left,
                  top: popupPosition.top,
                  gridTemplateColumns: `repeat(${grid.columns}, ${grid.keyWidth}px)`,
                  background: popupColors.background,
                }}
                role="listbox"
                aria-label="Popup candidates"
              >
                {[...grid.keyOrders].reverse().map((row, visualRow) =>
                  row.map((index, column) => {
                    if (index === null) {
                      return (
                        <span
                          key={`empty-${visualRow}-${column}`}
                          aria-hidden
                          style={{ width: grid.keyWidth, height: grid.keyHeight }}
                        />
                      );
                    }
                    const entry = popupEntries[index];
                    if (!entry) return null;
                    const focused = index === popupFocus;
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        data-popup-index={index}
                        className="flex items-center justify-center rounded-md"
                        style={{
                          width: grid.keyWidth,
                          height: grid.keyHeight,
                          fontSize: popupTextSize,
                          background: focused ? popupColors.hilitedBackground : popupColors.background,
                          color: focused ? popupColors.hilitedText : popupColors.text,
                        }}
                        onPointerEnter={() => focusPopup(index)}
                        onClick={() => commitPopup(index)}
                        role="option"
                        aria-selected={focused}
                      >
                        {entry.label}
                      </button>
                    );
                  }),
                )}
              </div>
            );
          })() : null}
        </div>
      </div>
    </div>
  );
}

function PreviewKey({
  slot, widthPercent, height, colors, interactive, selected, dragging, dropBefore, actionText,
  popupActive, onSelect, onPopup, onPopupMove, onPopupUp, onLongPress, onDragStart, onDragEnd, onDragOver, onDrop,
}: {
  slot: KeySlot;
  widthPercent: number;
  height: number;
  colors: { background: string; text: string; border: string; symbol: string };
  interactive: boolean;
  selected: boolean;
  dragging: boolean;
  dropBefore: boolean;
  actionText: string;
  popupActive?: boolean;
  onSelect: () => void;
  onPopup: () => void;
  onPopupMove?: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onPopupUp?: () => void;
  onLongPress: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOver: (event: React.DragEvent<HTMLButtonElement>) => void;
  onDrop: (event: React.DragEvent<HTMLButtonElement>) => void;
}) {
  const timer = useRef<number | undefined>(undefined);
  const fired = useRef(false);

  // Trime creates no Key for a placeholder: it only reserves width, so it is
  // never drawn or pressed. Legacy bundles used an empty text click + off style;
  // both forms are recognized here.
  const spacer = isPlaceholder(slot);

  if (spacer && !interactive) {
    return <span aria-hidden className="block min-w-0" style={{ width: `${widthPercent}%`, height }} />;
  }

  const start = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!interactive) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    fired.current = false;
    timer.current = window.setTimeout(() => {
      fired.current = true;
      onLongPress();
    }, 450);
  };
  const stop = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = undefined;
  };
  const release = () => {
    stop();
    if (!popupActive || !fired.current) return;
    onPopupUp?.();
    // Let the trailing click event see `fired`, then clear it even when the
    // pointer was released outside the trigger key.
    window.setTimeout(() => { fired.current = false; }, 0);
  };
  const move = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (popupActive && fired.current) onPopupMove?.(event);
  };

  return (
    <button
      type="button"
      draggable={interactive && !popupActive}
      tabIndex={interactive ? 0 : -1}
      aria-hidden={interactive ? undefined : true}
      className={`relative min-w-0 overflow-hidden rounded-md border px-1 text-caption ${selected ? "ring-2 ring-primary" : ""} ${dragging ? "opacity-40" : ""} ${dropBefore ? "border-l-2 border-primary" : ""} ${spacer ? "border-dashed opacity-60" : ""}`}
      style={{
        width: `${widthPercent}%`,
        height,
        background: spacer ? "transparent" : colors.background,
        color: spacer ? "transparent" : colors.text,
        borderColor: colors.border,
        touchAction: popupActive ? "none" : undefined,
      }}
      title={spacer ? "占位符：只占宽度，不渲染按键" : actionText}
      onPointerDown={interactive ? start : undefined}
      onPointerMove={interactive ? move : undefined}
      onPointerUp={interactive ? release : undefined}
      onPointerLeave={interactive ? stop : undefined}
      onClick={interactive ? () => { if (!fired.current) onSelect(); fired.current = false; } : undefined}
      onDoubleClick={interactive ? () => (slot.long_press?.mode === "popup" ? onPopup() : onSelect()) : undefined}
      onDragStart={interactive ? (event) => {
        stop();
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", `${slot.label ?? actionText}`);
        onDragStart();
      } : undefined}
      onDragEnd={interactive ? onDragEnd : undefined}
      onDragOver={interactive ? onDragOver : undefined}
      onDrop={interactive ? onDrop : undefined}
    >
      {spacer ? (
        <span className="block text-center text-4xs" style={{ color: colors.symbol }}>间隙</span>
      ) : (
        <>
          <span className="block whitespace-normal break-words leading-tight">{slot.label ?? actionText}</span>
          {slot.label_symbol ? <span className="absolute left-1 top-0 text-4xs" style={{ color: colors.symbol }}>{slot.label_symbol}</span> : null}
          {slot.hint ? <span className="absolute inset-x-1 bottom-0 truncate text-4xs" style={{ color: colors.symbol }}>{slot.hint}</span> : null}
          {slot.long_press?.mode === "popup" ? <span className="absolute right-1 top-0 text-4xs opacity-70">▾</span> : null}
          {slot.long_press?.mode === "action" ? <span className="absolute right-1 bottom-0 text-4xs opacity-60">↳</span> : null}
        </>
      )}
    </button>
  );
}
