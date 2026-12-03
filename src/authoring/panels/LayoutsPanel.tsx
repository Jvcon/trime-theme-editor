import { useEffect, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ACTION_KIND_ORDER, actionKeyLabel, actionSymbolLabel, literalAction, tabsForKinds, type ActionKind } from "../actionModel";
import { ActionField } from "../components/ActionField";
import { KeyboardPreview, type DropPosition, type KeyPosition } from "../components/KeyboardPreview";
import { BEHAVIORS, Selector } from "../components/Selector";
import { LAYOUT_RULES } from "../devicePresets";
import { devicesUsingLayout, impactLabel } from "../impact";
import type { ActionRef, KeySlot, LayoutPreset, Orientation, PresetLibraries, ProjectBundle } from "../types";
import { actionLabel, addLandscapeVariant, cloneLayout, embedLayout, firstLayoutId, fitLayoutRows, fitRowWidths, groupLayouts, isPlaceholder, keyActions, newLayout, pruneBundleLayouts, reflowLayoutRows, removeLandscapeVariant, tokenValue } from "../utils";

type Props = {
  project: ProjectBundle;
  libs: PresetLibraries;
  activeLayoutId: string;
  setActiveLayoutId: (id: string) => void;
  mutate: (fn: (draft: ProjectBundle) => void) => void;
  editLayout: (id: string, fn: (layout: LayoutPreset) => void) => void;
  setMessage: (message: string) => void;
  onPreviewOrientation?: (orientation: Orientation) => void;
  selected?: KeyPosition;
  onSelectKey: (position: KeyPosition | undefined) => void;
  popup?: KeyPosition | null;
  onPopupKey: (position: KeyPosition | null) => void;
  rightTab: string;
  setRightTab: (tab: string) => void;
  onMoveKey: (from: KeyPosition, to: DropPosition) => void;
};

type Behavior = (typeof BEHAVIORS)[number][0];

const KEY_COLOR_FIELDS = [
  ["key_back_color", "Key back"],
  ["key_text_color", "Key text"],
  ["key_symbol_color", "Key symbol"],
  ["key_border_color", "Key border"],
  ["hilited_key_back_color", "Pressed back"],
  ["hilited_key_text_color", "Pressed text"],
  ["hilited_key_symbol_color", "Pressed symbol"],
  ["hilited_key_border_color", "Pressed border"],
] as const;

const targetOf = (slot: KeySlot | undefined, behavior: Behavior): ActionRef | undefined => {
  if (!slot) return undefined;
  if (behavior === "long_click") return slot.long_press?.mode === "action" ? slot.long_press.action : undefined;
  return slot[behavior];
};

/** Long-press popup candidates resolve through the same Trime token space as clicks. */
const POPUP_KINDS: ActionKind[] = ACTION_KIND_ORDER;

/** Theme cards store CSS hex; Trime writes colours as 0xAARRGGBB. */
function toTrimeColor(value: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return `0xFF${value.slice(1).toUpperCase()}`;
  if (/^#[0-9a-fA-F]{8}$/.test(value)) return `0x${value.slice(1).toUpperCase()}`;
  return value;
}

function colorSwatch(value: string, resolveToken: (token: string) => string): string {
  if (!value) return "transparent";
  const argb = /^0x([0-9a-fA-F]{2})([0-9a-fA-F]{6})$/.exec(value);
  if (argb) return argb[1].toUpperCase() === "FF" ? `#${argb[2]}` : `#${argb[2]}${argb[1]}`;
  if (/^#[0-9a-fA-F]{6,8}$/.test(value)) return value;
  return resolveToken(value);
}

export function LayoutsPanel({
  project, libs, activeLayoutId, setActiveLayoutId, mutate, editLayout, setMessage, onPreviewOrientation,
  selected, onSelectKey, popup, onPopupKey, rightTab, setRightTab, onMoveKey,
}: Props) {
  const group = groupLayouts(project);
  const variantIds = new Set(
    project.layouts.map((item) => item.landscapeId).filter((value): value is string => Boolean(value)),
  );
  const activeLayout = project.layouts.find((item) => item.id === activeLayoutId);
  const activeIsVariant = Boolean(activeLayout && variantIds.has(activeLayout.id));
  const activeBase = activeIsVariant
    ? project.layouts.find((item) => item.landscapeId === activeLayoutId)
    : activeLayout;
  const layout = activeLayout ?? group[0];
  const [targetBehavior, setTargetBehavior] = useState<Behavior>("click");
  const [newPopup, setNewPopup] = useState("");

  const choose = (id: string) => {
    setActiveLayoutId(id);
    onSelectKey(undefined);
    onPopupKey(null);
  };

  const addLayout = (id: string) => {
    if (!id) return;
    const next = libs.layouts.find((item) => item.id === id);
    if (!next) return;
    let createdId = id;
    let extraPages = 0;
    mutate((draft) => {
      const before = new Set(draft.layoutGroupIds);
      const embedded = embedLayout(draft, next);
      createdId = embedded.id;
      extraPages = Math.max(0, draft.layoutGroupIds.filter((layoutId) => !before.has(layoutId)).length - 1);
      if (!draft.defaultLayoutId) draft.defaultLayoutId = embedded.id;
      pruneBundleLayouts(draft);
    });
    choose(createdId);
    setMessage(extraPages > 0
      ? `已添加布局：${next.name}，并补齐 ${extraPages} 个被预设跳转引用的页面`
      : `已添加布局：${next.name}`);
  };

  const createBlank = () => {
    let createdId = "";
    mutate((draft) => {
      const blank = newLayout("新布局", draft.layouts.map((item) => item.id));
      draft.layouts.push(blank);
      draft.layoutGroupIds.push(blank.id);
      if (!draft.defaultLayoutId) draft.defaultLayoutId = blank.id;
      pruneBundleLayouts(draft);
      createdId = blank.id;
    });
    choose(createdId);
    setMessage("已新建空白布局");
  };

  useEffect(() => {
    onPreviewOrientation?.(activeIsVariant ? "landscape" : "portrait");
  }, [activeIsVariant, onPreviewOrientation]);

  const selectedKey = selected && layout ? layout.rows[selected.row]?.keys[selected.key] : undefined;
  const [longMode, setLongMode] = useState<"action" | "popup">("action");
  const [activePopupRow, setActivePopupRow] = useState<number | null>(null);
  useEffect(() => {
    const popup = selectedKey?.long_press?.mode === "popup" ? selectedKey.long_press.items : [];
    setLongMode(selectedKey?.long_press?.mode ?? "action");
    setActivePopupRow(popup.length > 0 ? 0 : null);
    setNewPopup("");
    // Only follow selection changes: clearing the last popup item should not
    // jump the editor back to action mode.
  }, [selected?.row, selected?.key]);

  if (!layout) {
    const available = libs.layouts.filter(
      (item) => !project.layouts.some((existing) => existing.id === item.id) && !variantIds.has(item.id),
    );
    return (
      <div className="grid h-full place-items-center overflow-auto p-panel">
        <div className="w-full max-w-xl rounded-xl border border-border bg-card p-section text-center">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-primary/10 text-primary"><Plus className="size-5" /></div>
          <h2 className="text-sm font-semibold">还没有布局</h2>
          <p className="mx-auto mt-1 max-w-md text-2xs text-muted-foreground">
            布局组是这套主题会编译出的键盘。先添加一个内置布局，或从空白布局开始；默认布局可以晚点再决定。
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Select className="h-control w-44" value="" onChange={(event) => addLayout(event.target.value)}>
              <option value="">添加内置布局…</option>
              {available.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.role ?? "letters"}{item.author ? ` · ${item.author}` : ""}</option>)}
            </Select>
            <Button size="sm" variant="outline" onClick={createBlank}><Plus />新建空白布局</Button>
          </div>
        </div>
      </div>
    );
  }

  const selectedPlaceholder = Boolean(selectedKey && isPlaceholder(selectedKey));
  const keyCount = layout.rows.reduce((sum, row) => sum + row.keys.filter((key) => !isPlaceholder(key)).length, 0);
  const gapCount = layout.rows.reduce((sum, row) => sum + row.keys.filter((key) => isPlaceholder(key)).length, 0);
  const colorOverrideCount = !selectedPlaceholder && selectedKey
    ? KEY_COLOR_FIELDS.filter(([field]) => Boolean(selectedKey[field])).length
    : 0;
  const groupIds = new Set(group.map((item) => item.id));
  const inheritingDevices = project.devices.filter((device) => !device.layoutId).length;
  const isDefault = project.defaultLayoutId === layout.id;
  const baseForChip = activeBase ?? layout;
  const landscapeVariant = baseForChip.landscapeId
    ? project.layouts.find((item) => item.id === baseForChip.landscapeId)
    : undefined;
  const usage = devicesUsingLayout(project, layout.id);
  const availableLayouts = libs.layouts.filter(
    (item) => !project.layouts.some((existing) => existing.id === item.id) && !variantIds.has(item.id),
  );
  const themeCard = project.theme[project.variant] ?? libs.themeCards[0];
  const colorOptions = themeCard
    ? [
      ...Object.keys(themeCard.tokens).map((token) => ({ token, value: toTrimeColor(tokenValue(themeCard, token)) })),
      ...Object.keys(themeCard.states.pressed ?? {}).map((token) => ({ token: `pressed.${token}`, value: toTrimeColor(tokenValue(themeCard, `pressed.${token}`)) })),
    ]
    : [];

  const updateKey = (fn: (key: KeySlot) => void) => {
    if (!selected) return;
    editLayout(layout.id, (draft) => {
      const key = draft.rows[selected.row]?.keys[selected.key];
      if (key) fn(key);
    });
  };

  const setBehavior = (behavior: Behavior, action: ActionRef | undefined) => {
    if (selectedKey && isPlaceholder(selectedKey)) {
      setMessage("占位符只占宽度，不能绑定行为；请添加普通键");
      return;
    }
    updateKey((key) => {
      if (behavior === "long_click") {
        // Setting a long-press action replaces any popup candidate list.
        if (action) key.long_press = { mode: "action", action };
        else delete key.long_press;
        return;
      }
      if (behavior === "click") {
        const previousLabel = key.click ? actionKeyLabel(key.click, libs) : "";
        if (!action) {
          delete key.click;
          // Only remove the automatic label; a user-edited label stays.
          if (previousLabel && key.label === previousLabel) delete key.label;
          return;
        }
        key.click = action;
        const label = actionKeyLabel(action, libs);
        if (label) key.label = label;
        else if (previousLabel && key.label === previousLabel) delete key.label;
        return;
      }
      if (behavior === "swipe_down") {
        const previousSymbol = key.swipe_down ? actionSymbolLabel(key.swipe_down, libs) : "";
        if (!action) {
          delete key.swipe_down;
          // Only remove the automatic badge; a user-edited symbol label stays.
          if (previousSymbol && key.label_symbol === previousSymbol) delete key.label_symbol;
          return;
        }
        key.swipe_down = action;
        const symbol = actionSymbolLabel(action, libs);
        if (symbol) key.label_symbol = symbol;
        else if (previousSymbol && key.label_symbol === previousSymbol) delete key.label_symbol;
        return;
      }
      if (action) key[behavior] = action;
      else delete key[behavior];
    });
  };

  /** Re-apply the click label after a manual `label` edit. */
  const syncClickLabel = () => {
    if (!selectedKey?.click) return;
    const label = actionKeyLabel(selectedKey.click, libs);
    if (!label) return setMessage("当前 Click 动作没有可填入 Label 的文本");
    updateKey((key) => { key.label = label; });
    setMessage(`已把 Click 动作「${label}」填入 Label`);
  };

  /** Re-apply the swipe-down badge after a manual `label_symbol` edit. */
  const syncSwipeDownSymbol = () => {
    if (!selectedKey?.swipe_down) return;
    const symbol = actionSymbolLabel(selectedKey.swipe_down, libs);
    if (!symbol) return setMessage("当前 Swipe ↓ 动作没有可填入 Label symbol 的文本");
    updateKey((key) => { key.label_symbol = symbol; });
    setMessage(`已把 Swipe ↓ 动作「${symbol}」填入 Label symbol`);
  };

  const selectedPopupItems: ActionRef[] = selectedKey?.long_press?.mode === "popup" ? selectedKey.long_press.items : [];
  const activePopupItem = activePopupRow === null ? undefined : selectedPopupItems[activePopupRow];
  const popupTabs = tabsForKinds(POPUP_KINDS);
  const presetTokens = Object.keys(project.customPresetKeys ?? {}).sort();

  /** Popup edits switch the key into popup mode, replacing any long-press action. */
  const editPopup = (fn: (items: ActionRef[]) => ActionRef[]) => {
    updateKey((key) => {
      const current = key.long_press?.mode === "popup" ? key.long_press.items : [];
      const items = fn([...current]);
      if (items.length > 0) key.long_press = { mode: "popup", items };
      else delete key.long_press;
    });
  };

  const setPopupItem = (index: number, item: ActionRef) => {
    editPopup((items) => items.map((current, i) => (i === index ? item : current)));
  };

  const addPopupItem = () => {
    const index = selectedPopupItems.length;
    editPopup((items) => [...items, literalAction("")]);
    setActivePopupRow(index);
  };

  const addPopupText = (value: string) => {
    if (!value) return;
    const index = selectedPopupItems.length;
    editPopup((items) => [...items, literalAction(value)]);
    setActivePopupRow(index);
  };

  const removePopupItem = (index: number) => {
    editPopup((items) => items.filter((_, i) => i !== index));
    setActivePopupRow((target) => {
      if (target === null) return null;
      const nextLength = selectedPopupItems.length - 1;
      if (nextLength <= 0) return null;
      if (target === index) return Math.min(index, nextLength - 1);
      return target > index ? target - 1 : target;
    });
  };

  const movePopupItem = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= selectedPopupItems.length) return;
    editPopup((items) => {
      const next = [...items];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setActivePopupRow((current) => {
      if (current === index) return target;
      if (current === target) return index;
      return current;
    });
  };

  const addKey = () => {
    const rowIndex = selected?.row ?? layout.rows.length - 1;
    editLayout(layout.id, (draft) => {
      const row = draft.rows[rowIndex] ?? draft.rows[draft.rows.length - 1];
      if (!row) return;
      row.keys.push({ style: "default", width: 10, click: literalAction("a"), label: "A" });
    });
    setMessage("已新增键（点击后设置字符/宽度）");
  };

  /** Placeholders are a separate slot type: width only, no key fields. */
  const addPlaceholder = () => {
    if (layout.rows.length === 0) return setMessage("先新增一行再添加占位符");
    const rowIndex = selected?.row ?? layout.rows.length - 1;
    let nextIndex = 0;
    editLayout(layout.id, (draft) => {
      const row = draft.rows[rowIndex] ?? draft.rows[draft.rows.length - 1];
      if (!row) return;
      nextIndex = selected && selected.row === rowIndex ? selected.key + 1 : row.keys.length;
      row.keys.splice(nextIndex, 0, { kind: "placeholder", width: 5 });
    });
    onSelectKey({ row: rowIndex, key: nextIndex });
    setMessage("已新增占位符（只占宽度，不渲染按键）");
  };

  const addRow = () => {
    editLayout(layout.id, (draft) => {
      draft.rows.push({ height: 52, keys: [{ style: "default", width: 10, click: literalAction("a"), label: "A" }] });
    });
    setMessage("已新增行");
  };

  const duplicateKey = () => {
    if (!selected) return;
    editLayout(layout.id, (draft) => {
      const row = draft.rows[selected.row];
      if (!row) return;
      row.keys.splice(selected.key + 1, 0, structuredClone(row.keys[selected.key]));
    });
    onSelectKey({ row: selected.row, key: selected.key + 1 });
  };

  const moveKey = (direction: -1 | 1) => {
    if (!selected) return;
    editLayout(layout.id, (draft) => {
      const row = draft.rows[selected.row];
      const next = selected.key + direction;
      if (!row || next < 0 || next >= row.keys.length) return;
      [row.keys[selected.key], row.keys[next]] = [row.keys[next], row.keys[selected.key]];
    });
    onSelectKey({ row: selected.row, key: selected.key + direction });
  };

  const moveKeyToRow = (direction: -1 | 1) => {
    if (!selected) return;
    const target = selected.row + direction;
    if (target < 0 || target >= layout.rows.length) return;
    editLayout(layout.id, (draft) => {
      const source = draft.rows[selected.row];
      const destination = draft.rows[target];
      if (!source || !destination || !source.keys[selected.key]) return;
      const [moved] = source.keys.splice(selected.key, 1);
      destination.keys.splice(Math.min(selected.key, destination.keys.length), 0, moved);
    });
    onSelectKey({ row: target, key: Math.min(selected.key, layout.rows[target]?.keys.length ?? 0) });
    setMessage("已移动到相邻行；需要时用 Fit/Reflow 校准行宽");
  };

  const deleteKey = () => {
    if (!selected) return;
    editLayout(layout.id, (draft) => {
      draft.rows[selected.row]?.keys.splice(selected.key, 1);
    });
    onSelectKey(undefined);
  };

  const moveRow = (rowIndex: number, direction: -1 | 1) => {
    const next = rowIndex + direction;
    if (next < 0 || next >= layout.rows.length) return;
    editLayout(layout.id, (draft) => {
      [draft.rows[rowIndex], draft.rows[next]] = [draft.rows[next], draft.rows[rowIndex]];
    });
    onSelectKey(undefined);
  };

  const deleteRow = (rowIndex: number) => {
    if (layout.rows.length <= 1) return setMessage("至少保留一行");
    editLayout(layout.id, (draft) => {
      draft.rows.splice(rowIndex, 1);
    });
    onSelectKey(undefined);
  };

  const fitRow = (rowIndex: number) => {
    editLayout(layout.id, (draft) => {
      const row = draft.rows[rowIndex];
      if (row) fitRowWidths(row);
    });
    setMessage("已把该行权重规整为整数");
  };

  const fitAllRows = () => {
    editLayout(layout.id, (draft) => fitLayoutRows(draft));
    setMessage("已把每行权重规整为整数");
  };

  const reflowRows = () => {
    editLayout(layout.id, (draft) => reflowLayoutRows(draft));
    onSelectKey(undefined);
    setMessage("已按视觉宽度重新分行");
  };

  const distributeRow = (rowIndex: number) => {
    editLayout(layout.id, (draft) => {
      const row = draft.rows[rowIndex];
      if (!row || row.keys.length === 0) return;
      row.keys.forEach((key) => { key.width = 10; });
    });
    setMessage("已均分该行（每键 1 个标准键）");
  };

  const setAsDefault = (id: string) => {
    if (!groupIds.has(id)) return;
    mutate((draft) => { draft.defaultLayoutId = id; });
    setMessage("已设为默认布局");
  };

  const clearDefault = () => {
    mutate((draft) => { delete draft.defaultLayoutId; });
    setMessage("已取消默认布局；请确保每台设备都单独绑定了布局");
  };

  const duplicateLayout = () => {
    let created: LayoutPreset | undefined;
    mutate((draft) => {
      const source = draft.layouts.find((item) => item.id === layout.id) ?? layout;
      const clone = cloneLayout(source, `${source.name} 副本`, draft.layouts.map((item) => item.id));
      created = clone;
      draft.layouts.push(clone);
      draft.layoutGroupIds.push(clone.id);
      if (!draft.defaultLayoutId) draft.defaultLayoutId = clone.id;
      pruneBundleLayouts(draft);
    });
    choose(created?.id ?? "");
    setMessage(`已复制布局：${created?.name ?? layout.name}`);
  };

  const createLandscapeVariant = () => {
    const base = baseForChip;
    let createdId = "";
    mutate((draft) => {
      createdId = addLandscapeVariant(draft, base) ?? "";
    });
    if (createdId) choose(createdId);
    setMessage("已创建横屏变体（默认克隆竖屏结构，可再用「精简派生」去一行）");
  };

  const simplifyLandscapeVariant = () => {
    if (!activeIsVariant) return;
    editLayout(layout.id, (draft) => {
      if (draft.rows.length > LAYOUT_RULES.simplifyAboveRows) draft.rows.splice(-1, 1);
      fitLayoutRows(draft);
    });
    setMessage("已去掉最后一行并校准行宽");
  };

  const deleteLandscapeVariant = () => {
    if (!activeIsVariant) return;
    let ownerId = "";
    mutate((draft) => {
      ownerId = removeLandscapeVariant(draft, layout.id) ?? "";
    });
    choose(ownerId || firstLayoutId(project));
    setMessage("已删除横屏变体；横屏设备会回退到竖屏结构");
  };

  const deleteLayout = () => {
    if (activeIsVariant) {
      deleteLandscapeVariant();
      return;
    }
    const variantId = layout.landscapeId;
    const affected = project.devices.filter((device) => device.layoutId === layout.id).length;
    const schemaCount = project.schemaBindings.filter((binding) => binding.layoutId === layout.id).length;
    const pageCount = pageActionCount(project, layout.id);
    const details = [
      variantId ? "及其横屏变体" : "",
      project.defaultLayoutId === layout.id ? "默认布局标记会被清除" : "",
      project.defaultLayoutId === layout.id && inheritingDevices > 0 ? `${inheritingDevices} 台继承设备将失去默认布局` : "",
      affected ? `${affected} 台设备的绑定会被清除` : "",
      schemaCount ? `${schemaCount} 个 schema 绑定会被删除` : "",
      pageCount ? `${pageCount} 个 Page 跳转会被清除` : "",
    ].filter(Boolean).join("；");
    if (!window.confirm(`删除「${layout.name}」${details ? `？${details}。` : "？"}`)) return;
    const remaining = group.filter((item) => item.id !== layout.id);
    mutate((draft) => {
      draft.layouts = draft.layouts.filter((item) => item.id !== layout.id && item.id !== variantId);
      draft.layoutGroupIds = draft.layoutGroupIds.filter((id) => id !== layout.id);
      if (draft.defaultLayoutId === layout.id) delete draft.defaultLayoutId;
      for (const device of draft.devices) {
        if (device.layoutId === layout.id) delete device.layoutId;
      }
      draft.schemaBindings = draft.schemaBindings.filter((binding) => binding.layoutId !== layout.id);
      clearPageActions(draft, layout.id);
      if (variantId) clearPageActions(draft, variantId);
      pruneBundleLayouts(draft);
    });
    choose(remaining[0]?.id ?? "");
    setMessage("已删除布局");
  };

  const positionActions = selected ? (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <Button size="sm" variant="outline" onClick={() => moveKey(-1)} disabled={!selected || selected.key === 0}><ArrowLeft />Left</Button>
      <Button size="sm" variant="outline" onClick={() => moveKey(1)} disabled={!selected || selected.key >= layout.rows[selected.row].keys.length - 1}><ArrowRight />Right</Button>
      <Button size="sm" variant="outline" onClick={() => moveKeyToRow(-1)} disabled={!selected || selected.row === 0}><ArrowUp />Row</Button>
      <Button size="sm" variant="outline" onClick={() => moveKeyToRow(1)} disabled={!selected || selected.row >= layout.rows.length - 1}><ArrowDown />Row</Button>
      <Button size="sm" variant="outline" onClick={duplicateKey}><Copy />Duplicate</Button>
      <Button size="sm" variant="destructive" onClick={deleteKey}><Trash2 />Delete</Button>
    </div>
  ) : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-stack border-b border-border px-panel py-2">
        <span className="text-2xs uppercase tracking-wider text-muted-foreground">布局组</span>
        <div className="flex flex-wrap items-center gap-1">
          {group.map((item) => {
            const active = baseForChip.id === item.id;
            const itemIsDefault = project.defaultLayoutId === item.id;
            return (
              <span key={item.id} className={`inline-flex items-center rounded border text-2xs ${active ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>
                <button type="button" className="px-1.5 py-0.5" onClick={() => choose(item.id)} title={item.id}>
                  {itemIsDefault ? "★ " : ""}{item.name}
                </button>
                <span className="border-l border-border px-1 text-4xs">{item.role ?? "letters"}</span>
              </span>
            );
          })}
        </div>
        {availableLayouts.length > 0 ? (
          <Select className="h-control-xs w-32 text-2xs" value="" onChange={(event) => addLayout(event.target.value)}>
            <option value="">+ 添加布局</option>
            {availableLayouts.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.role ?? "letters"}{item.author ? ` · ${item.author}` : ""}</option>)}
          </Select>
        ) : null}
        <Button size="sm" variant="ghost" className="h-control-xs px-1 text-2xs" onClick={createBlank}><Plus className="size-3" />Blank</Button>
        <div className="flex items-center gap-0.5 rounded-md border border-border bg-muted/20 p-0.5">
          <button
            type="button"
            aria-pressed={!activeIsVariant}
            className={`rounded-sm px-2 py-0.5 text-2xs transition-colors ${!activeIsVariant ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-surface-hover active:bg-surface-active hover:text-foreground"}`}
            onClick={() => choose(baseForChip.id)}
          >竖屏</button>
          <button
            type="button"
            aria-pressed={activeIsVariant}
            className={`rounded-sm px-2 py-0.5 text-2xs transition-colors ${activeIsVariant ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-surface-hover active:bg-surface-active hover:text-foreground"}`}
            onClick={() => (landscapeVariant ? choose(landscapeVariant.id) : createLandscapeVariant())}
          >{landscapeVariant ? "横屏" : "横屏 · 未创建"}</button>
        </div>
        {activeIsVariant ? (
          <>
            <Button size="sm" variant="ghost" className="h-control-sm text-2xs" onClick={simplifyLandscapeVariant}>精简派生</Button>
            <Button size="sm" variant="ghost" className="h-control-sm text-2xs text-destructive" onClick={deleteLandscapeVariant}>删除变体</Button>
          </>
        ) : null}
        <div className="ml-auto flex items-center gap-1">
          <Badge variant={activeIsVariant || isDefault ? "success" : "muted"}>
            {activeIsVariant ? "横屏变体" : isDefault ? "默认布局" : "布局"}
          </Badge>
          <Badge variant="muted">{keyCount} keys</Badge>
          {gapCount > 0 ? <Badge variant="muted">{gapCount} gaps</Badge> : null}
          <Badge variant="muted">{layout.rows.length} rows</Badge>
          {layout.sourcePresetId
            ? <Badge variant="muted">preset: {layout.sourcePresetId}</Badge>
            : layout.builtin ? <Badge variant="muted">builtin</Badge> : <Badge variant="success">custom</Badge>}
          {layout.author ? <Badge variant="muted">by {layout.author}</Badge> : null}
          {!activeIsVariant ? (
            isDefault
              ? <Button size="sm" variant="ghost" className="h-control-sm text-2xs" onClick={clearDefault}>取消默认</Button>
              : <Button size="sm" variant="outline" className="h-control-sm" onClick={() => setAsDefault(baseForChip.id)}>设为默认</Button>
          ) : null}
          <Button size="sm" variant="outline" className="h-control-sm" onClick={duplicateLayout}><Copy />Duplicate</Button>
          <Button size="sm" variant="outline" className="h-control-sm text-destructive" onClick={deleteLayout}><Trash2 />Delete</Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-stack border-b border-border bg-muted/20 px-panel py-1 text-2xs text-muted-foreground">
        {activeIsVariant ? (
          <>
            <span>横屏变体：仅横屏设备使用</span>
            <span>· 编辑不会影响竖屏结构</span>
          </>
        ) : (
          <>
            <span className={usage.length ? "text-warning" : ""}>{impactLabel(usage)}</span>
            <span>· {isDefault ? "默认布局：未单独绑定布局的设备使用它" : usage.length ? "页面：也被部分设备直接绑定" : "页面：由运行时切换，不直接绑定设备"}</span>
            {landscapeVariant ? <span>· 竖屏改动不会自动同步横屏变体</span> : <span>· 未创建横屏变体时，横屏设备沿用此结构</span>}
          </>
        )}
      </div>

      {!project.defaultLayoutId ? (
        <div className={`flex flex-wrap items-center gap-2 border-b px-panel py-1 text-2xs ${inheritingDevices > 0 ? "border-warning/20 bg-warning/5 text-warning" : "border-border bg-muted/20 text-muted-foreground"}`}>
          <span>
            {inheritingDevices > 0
              ? `未设置默认布局：${inheritingDevices} 台未单独绑定布局的设备将无法编译。`
              : "未设置默认布局；所有设备都已单独绑定，可以正常编译。"}
          </span>
          <button type="button" className="underline underline-offset-2" onClick={() => setAsDefault(baseForChip.id)}>把「{baseForChip.name}」设为默认</button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-auto p-panel">
        <div className="flex flex-col gap-3">
          <section className="rounded-xl border border-border bg-card p-gutter lg:hidden">
            <div className="mb-2 flex items-center gap-stack">
              <span className="text-xs font-medium">键盘编辑</span>
              <Badge variant="muted">{layout.name}</Badge>
              <span className="ml-auto text-3xs text-muted-foreground">点击选键 · 拖拽移动 · 长按动作/popup</span>
            </div>
            <KeyboardPreview
              project={project}
              libs={libs}
              layout={layout}
              metrics={project.metrics ?? {}}
              orientation={activeIsVariant ? "landscape" : "portrait"}
              fit="full"
              interactive
              selected={selected}
              onSelect={onSelectKey}
              popup={popup}
              onPopup={onPopupKey}
              onMoveKey={onMoveKey}
              onMessage={setMessage}
              onClosePopup={() => onPopupKey(null)}
            />
          </section>

          <section className="rounded-xl border border-border bg-card p-gutter">
          <Tabs value={rightTab} onValueChange={setRightTab}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <TabsList>
                <TabsTrigger value="page">布局</TabsTrigger>
                <TabsTrigger value="key">键</TabsTrigger>
              </TabsList>
              {rightTab === "key" ? positionActions : null}
            </div>

            <div className="mt-2">
              <TabsContent value="page" className="mt-0 space-y-2">
                <Field label="Layout name"><Input value={layout.name} onChange={(event) => editLayout(layout.id, (draft) => { draft.name = event.target.value; })} /></Field>
                <Field label="Role">
                  <Select value={layout.role ?? "letters"} onChange={(event) => editLayout(layout.id, (draft) => { draft.role = event.target.value as LayoutPreset["role"]; })}>
                    <option value="letters">letters</option>
                    <option value="number">number</option>
                    <option value="symbols">symbols</option>
                  </Select>
                </Field>

                <div className="space-y-2 border-t border-border pt-2">
                  <div className="flex flex-wrap items-center gap-stack">
                    <span className="text-xs font-medium">Row editor</span>
                    <Button size="sm" variant="ghost" className="ml-auto h-control-sm text-2xs" onClick={fitAllRows}>整数化</Button>
                    <Button size="sm" variant="ghost" className="h-control-sm text-2xs" onClick={reflowRows}>Reflow</Button>
                    <Button size="sm" variant="outline" className="h-control-sm" onClick={addRow}><Plus />Add row</Button>
                    <Button size="sm" variant="outline" className="h-control-sm" onClick={addKey}><Plus />Add key</Button>
                    <Button size="sm" variant="outline" className="h-control-sm" onClick={addPlaceholder}><Plus />Add placeholder</Button>
                  </div>
                  <div className="space-y-1">
                    {layout.rows.map((row, rowIndex) => (
                      <div key={rowIndex} className="flex items-center gap-stack rounded border border-border bg-muted/20 px-2 py-1 text-2xs">
                        <span className="w-14">Row {rowIndex + 1}</span>
                        {(() => {
                          const keys = row.keys.filter((key) => !isPlaceholder(key)).length;
                          const gaps = row.keys.length - keys;
                          return <span className="w-24 text-muted-foreground">{keys} keys{gaps ? ` · ${gaps} gap${gaps === 1 ? "" : "s"}` : ""}</span>;
                        })()}
                        {(() => {
                          const sum = row.keys.reduce((total, key) => total + Math.max(0, key.width || 0), 0);
                          const shown = Number.isInteger(sum) ? String(sum) : sum.toFixed(1);
                          return <span className="w-20 text-muted-foreground" title="行内相对权重；渲染时按行归一化为 100%">{shown} 权重</span>;
                        })()}
                        <span className="text-muted-foreground">height</span>
                        <Input className="h-control-xs w-14" type="number" value={row.height ?? 0} onChange={(event) => editLayout(layout.id, (draft) => { draft.rows[rowIndex].height = Number(event.target.value); })} />
                        <Button size="sm" variant="ghost" className="h-control-xs px-1" onClick={() => moveRow(rowIndex, -1)} disabled={rowIndex === 0}><ArrowUp /></Button>
                        <Button size="sm" variant="ghost" className="h-control-xs px-1" onClick={() => moveRow(rowIndex, 1)} disabled={rowIndex === layout.rows.length - 1}><ArrowDown /></Button>
                        <Button size="sm" variant="ghost" className="h-control-xs px-1 text-3xs" onClick={() => fitRow(rowIndex)}>取整</Button>
                        <Button size="sm" variant="ghost" className="h-control-xs px-1 text-3xs" onClick={() => distributeRow(rowIndex)}>均分</Button>
                        <Button size="sm" variant="ghost" className="ml-auto h-control-xs px-1 text-destructive" onClick={() => deleteRow(rowIndex)}><Trash2 /></Button>
                      </div>
                    ))}
                  </div>
                </div>

                <p className="text-2xs text-muted-foreground">
                  布局组由默认布局 + 其他布局组成；编译时每个布局成为一个 preset_keyboard。Role 只是分类提示，不决定默认布局。
                </p>
                <div className="rounded border border-border bg-muted/20 p-2 text-2xs text-muted-foreground">
                  <div>id: <code>{layout.id}</code></div>
                  <div>default: {isDefault ? "yes" : "no"} · rows: {layout.rows.length} · keys: {keyCount} · gaps: {gapCount}</div>
                </div>
              </TabsContent>

              <TabsContent value="key" className="mt-0 space-y-2">
                {selectedKey && selected ? (
                  selectedPlaceholder ? (
                    <>
                      <div className="flex flex-wrap items-center gap-stack">
                        <Badge variant="muted">placeholder</Badge>
                        <span className="text-2xs text-muted-foreground">Row {selected.row + 1} · Key {selected.key + 1}</span>
                        <span className="text-2xs text-muted-foreground">只占宽度，不渲染按键</span>
                      </div>
                      <Field label="Width %"><Input type="number" value={selectedKey.width} onChange={(event) => updateKey((key) => { key.width = Number(event.target.value); })} /></Field>
                      <p className="text-3xs text-muted-foreground">占位符不能设置 label、行为、样式或颜色；如果需要一个可点击的空白键，请添加普通键并选用 off 样式。</p>
                    </>
                  ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-stack">
                      <Badge variant="success">Row {selected.row + 1} · Key {selected.key + 1}</Badge>
                      <span className="text-3xs text-muted-foreground">从键内容、样式到行为依次编辑</span>
                    </div>
                    <div className="grid grid-cols-1 gap-stack sm:grid-cols-3">
                      <Field label="Label"><Input value={selectedKey.label ?? ""} onChange={(event) => updateKey((key) => { key.label = event.target.value; })} /></Field>
                      <Field label="Label symbol"><Input value={selectedKey.label_symbol ?? ""} onChange={(event) => updateKey((key) => { key.label_symbol = event.target.value; })} /></Field>
                      <Field label="Hint"><Input value={selectedKey.hint ?? ""} onChange={(event) => updateKey((key) => { key.hint = event.target.value; })} /></Field>
                    </div>

                    <div className="space-y-2 border-t border-border pt-2">
                      <div className="flex flex-wrap items-center gap-stack">
                        <Label>样式与尺寸</Label>
                        <span className="text-3xs text-muted-foreground">style type 决定基础外观；键级颜色覆盖优先级更高</span>
                      </div>
                      <div className="grid grid-cols-1 gap-stack sm:grid-cols-2">
                        <Field label="Style type">
                          <Select value={selectedKey.style ?? ""} onChange={(event) => updateKey((key) => { key.style = event.target.value; })}>
                            {Object.keys(project.keyStyles).map((id) => <option key={id} value={id}>{id}</option>)}
                          </Select>
                        </Field>
                        <Field label="宽度权重">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-control-sm w-7 px-0 text-3xs"
                                onClick={() => updateKey((key) => { key.width = Math.max(0.1, (key.width || 10) - 1); })}
                              >−</Button>
                              <Input
                                className="h-control-sm text-center"
                                type="number"
                                min={0.1}
                                step={1}
                                value={selectedKey.width}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  if (!value) return;
                                  updateKey((key) => { key.width = Math.max(0.1, Number(value)); });
                                }}
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-control-sm w-7 px-0 text-3xs"
                                onClick={() => updateKey((key) => { key.width = Math.round((key.width || 10) + 1); })}
                              >+</Button>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {([["0.5×", 5], ["1×", 10], ["1.5×", 15], ["2×", 20], ["3×", 30]] as const).map(([label, weight]) => (
                                <button
                                  key={label}
                                  type="button"
                                  aria-pressed={selectedKey.width === weight}
                                  className={`rounded-control border px-1.5 py-0.5 text-3xs transition-colors ${selectedKey.width === weight ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:bg-surface-hover active:bg-surface-active hover:text-foreground"}`}
                                  onClick={() => updateKey((key) => { key.width = weight; })}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                            <p className="text-3xs text-muted-foreground">10 = 1 个标准键；渲染时按行自动归一化。</p>
                          </div>
                        </Field>
                      </div>

                      <details className="rounded border border-border bg-muted/10 p-2">
                        <summary className="cursor-pointer text-2xs font-medium">Key color overrides{colorOverrideCount > 0 ? ` · ${colorOverrideCount}` : ""}</summary>
                        <p className="mt-1 text-3xs text-muted-foreground">来自导入的键级颜色覆盖，优先级高于 style type；留空则继承 style。</p>
                        <div className="mt-2 grid grid-cols-2 gap-stack">
                          {KEY_COLOR_FIELDS.map(([field, label]) => {
                            const current = selectedKey[field] ?? "";
                            const normalized = toTrimeColor(current);
                            const matched = colorOptions.find((option) => option.value.toLowerCase() === normalized.toLowerCase());
                            const selectValue = current ? (matched?.value ?? current) : "";
                            const swatch = colorSwatch(current, (token) => tokenValue(themeCard, token));
                            return (
                              <Field key={field} label={label}>
                                <div className="flex items-center gap-1">
                                  <Select
                                    className="h-control-sm"
                                    value={selectValue}
                                    onChange={(event) => updateKey((key) => {
                                      const value = event.target.value;
                                      if (value) key[field] = value;
                                      else delete key[field];
                                    })}
                                  >
                                    <option value="">inherit</option>
                                    {current && !matched ? <option value={current}>当前 · {current}</option> : null}
                                    {colorOptions.map((option) => (
                                      <option key={option.token} value={option.value}>{option.token} · {option.value}</option>
                                    ))}
                                  </Select>
                                  <span
                                    className="h-control-sm w-5 shrink-0 rounded border border-border"
                                    style={{ background: current ? swatch : "transparent" }}
                                    title={current || "继承 style"}
                                  />
                                  {current ? (
                                    <Button size="sm" variant="ghost" className="h-control-sm px-1 text-destructive" onClick={() => updateKey((key) => { delete key[field]; })}>×</Button>
                                  ) : null}
                                </div>
                              </Field>
                            );
                          })}
                        </div>
                      </details>
                    </div>

                    <div className="space-y-2 border-t border-border pt-2">
                      <div className="flex flex-wrap items-center gap-stack">
                        <Label>行为</Label>
                        <span className="text-3xs text-muted-foreground">选择目标行为，再编辑或插入内容。长按可切换单一动作或 popup 候选。</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {BEHAVIORS.map(([behavior, label]) => {
                          const action = targetOf(selectedKey, behavior);
                          const present = behavior === "long_click" ? Boolean(selectedKey?.long_press) : Boolean(action);
                          const active = targetBehavior === behavior;
                          const title = behavior === "long_click" && selectedKey?.long_press?.mode === "popup"
                            ? `popup: ${selectedKey.long_press.items.join(" / ")}`
                            : actionLabel(action, libs);
                          return (
                            <span
                              key={behavior}
                              className={`inline-flex items-center overflow-hidden rounded-control border text-3xs transition-colors ${active ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}
                            >
                              <button
                                type="button"
                                aria-pressed={active}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 transition-colors ${active ? "" : "hover:bg-surface-hover active:bg-surface-active hover:text-foreground"}`}
                                title={title}
                                onClick={() => setTargetBehavior(behavior)}
                              >
                                {label}
                                <span className={`size-1.5 rounded-full ${present ? "bg-success" : "bg-border"}`} />
                              </button>
                              {present ? (
                                <button
                                  type="button"
                                  aria-label={`Clear ${label}`}
                                  title={`Clear ${label}`}
                                  className="border-l border-border/60 px-1 py-0.5 text-4xs text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                                  onClick={() => setBehavior(behavior, undefined)}
                                >
                                  Clear
                                </button>
                              ) : null}
                            </span>
                          );
                        })}
                      </div>

                      {targetBehavior === "click" ? (
                        <div className="flex flex-wrap items-center gap-1 rounded border border-border bg-muted/20 px-2 py-1 text-3xs text-muted-foreground">
                          <span>配置 Click 动作时，会自动把动作（UPCASE）写入 Label；手动改过可重新填入。</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="ml-auto h-control-xs px-1 text-3xs"
                            disabled={!selectedKey?.click}
                            onClick={syncClickLabel}
                          >
                            重新填入
                          </Button>
                        </div>
                      ) : null}

                      {targetBehavior === "swipe_down" ? (
                        <div className="flex flex-wrap items-center gap-1 rounded border border-border bg-muted/20 px-2 py-1 text-3xs text-muted-foreground">
                          <span>配置 Swipe ↓ 动作时，会自动把动作写入 Label symbol，作为键上的符号提示；手动改过可重新填入。</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="ml-auto h-control-xs px-1 text-3xs"
                            disabled={!selectedKey?.swipe_down}
                            onClick={syncSwipeDownSymbol}
                          >
                            重新填入
                          </Button>
                        </div>
                      ) : null}

                      {targetBehavior === "long_click" ? (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-3xs text-muted-foreground">长按模式</span>
                            {([["action", "单一动作"], ["popup", "候选 popup"]] as const).map(([mode, label]) => (
                              <button
                                key={mode}
                                type="button"
                                aria-pressed={longMode === mode}
                                className={`rounded-control border px-1.5 py-0.5 text-3xs transition-colors ${longMode === mode ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:bg-surface-hover active:bg-surface-active hover:text-foreground"}`}
                                onClick={() => setLongMode(mode)}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <p className="text-3xs text-muted-foreground">
                            {longMode === "popup"
                              ? "每行复用单动作编辑器；popup 候选和 click 使用同一套动作类型。"
                              : "选择一个动作；与 popup 候选互斥，写入动作会替换候选列表。"}
                          </p>
                        </div>
                      ) : null}

                      {targetBehavior === "long_click" && longMode === "popup" ? (
                        <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]">
                          <div className="space-y-2">
                            {selectedPopupItems.length > 0 ? (
                              <div className="space-y-2">
                                {selectedPopupItems.map((item, index, items) => (
                                  <div
                                    key={index}
                                    onClick={() => setActivePopupRow(index)}
                                    className={`space-y-2 rounded border p-2 transition-colors ${activePopupRow === index ? "border-primary/40 bg-primary/5" : "border-border bg-muted/10"}`}
                                  >
                                    <div className="flex items-center gap-1">
                                      <span className="text-2xs font-medium">#{index + 1}</span>
                                      <Badge variant="muted">{actionLabel(item, libs)}</Badge>
                                      <span className="ml-auto" />
                                      <Button size="sm" variant="ghost" className="h-control-xs px-1" disabled={index === 0} onClick={(event) => { event.stopPropagation(); movePopupItem(index, -1); }}><ArrowUp /></Button>
                                      <Button size="sm" variant="ghost" className="h-control-xs px-1" disabled={index === items.length - 1} onClick={(event) => { event.stopPropagation(); movePopupItem(index, 1); }}><ArrowDown /></Button>
                                      <Button size="sm" variant="ghost" className="h-control-xs px-1 text-destructive" onClick={(event) => { event.stopPropagation(); removePopupItem(index); }}>×</Button>
                                    </div>
                                    <ActionField
                                      action={item}
                                      libs={libs}
                                      pageTargets={group}
                                      presetTokens={presetTokens}
                                      allowedKinds={POPUP_KINDS}
                                      allowNone={false}
                                      onChange={(action) => {
                                        if (!action) removePopupItem(index);
                                        else setPopupItem(index, action);
                                      }}
                                    />
                                  </div>
                                ))}
                              </div>
                            ) : <p className="text-2xs text-muted-foreground">没有 popup 候选。</p>}
                            <div className="flex flex-wrap gap-1">
                              <Input className="min-w-32 flex-1" value={newPopup} placeholder="新增文本候选（可粘贴多项）" onChange={(event) => setNewPopup(event.target.value)} onKeyDown={(event) => {
                                if (event.key !== "Enter" || !newPopup) return;
                                addPopupText(newPopup);
                                setNewPopup("");
                              }} />
                              <Button size="sm" variant="outline" className="h-control" disabled={!newPopup} onClick={() => {
                                addPopupText(newPopup);
                                setNewPopup("");
                              }}>+ 文本</Button>
                              <Button size="sm" variant="outline" className="h-control" onClick={addPopupItem}>+ 候选</Button>
                            </div>
                            <Button size="sm" variant="outline" className="h-control-sm w-full" onClick={() => {
                              const values = newPopup.split(/[\n,，、\s]+/).filter(Boolean);
                              if (!values.length) return;
                              const index = selectedPopupItems.length;
                              editPopup((current) => [...current, ...values.map((value) => literalAction(value))]);
                              setActivePopupRow(index);
                              setNewPopup("");
                            }}>Bulk add pasted text</Button>
                          </div>

                          <div>
                            {activePopupRow !== null && activePopupItem && popupTabs.length > 0 ? (
                              <Selector
                                libs={libs}
                                pageTargets={group}
                                presetTokens={presetTokens}
                                targetBehavior={`popup #${activePopupRow + 1} · ${actionLabel(activePopupItem, libs)}`}
                                visibleTabs={popupTabs}
                                onAssign={(action) => setPopupItem(activePopupRow, action)}
                              />
                            ) : (
                              <p className="rounded-xl border border-border bg-card p-gutter text-2xs text-muted-foreground">
                                {activePopupItem ? "这个候选类型没有快速选择项，请在左侧直接编辑。" : "先添加或选择一个候选。"}
                              </p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]">
                          <div className="rounded border border-primary/40 bg-primary/5 p-2">
                            <ActionField action={targetOf(selectedKey, targetBehavior)} libs={libs} pageTargets={group} presetTokens={presetTokens} onChange={(action) => setBehavior(targetBehavior, action)} />
                          </div>
                          <Selector
                            libs={libs}
                            pageTargets={group}
                            presetTokens={presetTokens}
                            targetBehavior={targetBehavior}
                            onAssign={(action) => {
                              if (!selected) return setMessage("先在预览或行编辑器中点击一个键");
                              setBehavior(targetBehavior, action);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </>
                  )
                ) : <p className="text-xs text-muted-foreground">在预览或行编辑器中点击一个键。</p>}
              </TabsContent>

            </div>
          </Tabs>
          </section>
        </div>
      </div>
    </div>
  );
}

function pageActionCount(project: ProjectBundle, layoutId: string): number {
  let count = 0;
  for (const layout of project.layouts) {
    for (const row of layout.rows) {
      for (const key of row.keys) {
        count += keyActions(key).filter((action) => action.kind === "page" && action.id === layoutId).length;
      }
    }
  }
  return count;
}

function clearPageActions(draft: ProjectBundle, layoutId: string): void {
  for (const layout of draft.layouts) {
    for (const row of layout.rows) {
      for (const key of row.keys) {
        for (const behavior of ["click", "double_click", "swipe_up", "swipe_down", "swipe_left", "swipe_right"] as const) {
          const action = key[behavior];
          if (action?.kind === "page" && action.id === layoutId) delete key[behavior];
        }
        if (key.long_press?.mode === "action" && key.long_press.action.kind === "page" && key.long_press.action.id === layoutId) {
          delete key.long_press;
        }
        if (key.long_press?.mode === "popup") {
          const items = key.long_press.items.filter(
            (item) => !(item.kind === "page" && item.id === layoutId),
          );
          if (items.length > 0) key.long_press = { mode: "popup", items };
          else delete key.long_press;
        }
      }
    }
  }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><Label>{label}</Label>{children}</div>;
}
