import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { KEYCODES, COMMANDS, TOGGLES } from "../catalogs";
import type { ActionRef, LayoutPreset, PresetLibraries } from "../types";

const KIND_ORDER: ActionRef["kind"][] = ["char", "text", "key", "macro", "page", "toggle", "command", "preset"];

const KIND_LABELS: Record<ActionRef["kind"], string> = {
  char: "Character",
  text: "Text / macro text",
  key: "Keycode",
  macro: "Macro preset",
  page: "Page",
  toggle: "Toggle",
  command: "Command",
  preset: "Preset key",
};

type Props = {
  action: ActionRef | undefined;
  libs: PresetLibraries;
  /** Project pages reachable from a Page action. Catalog presets are not targets. */
  pageTargets: LayoutPreset[];
  onChange: (action: ActionRef | undefined) => void;
  /** Restrict the type list. Defaults to every action kind. */
  allowedKinds?: ActionRef["kind"][];
  /** Whether the "None" option is shown. Defaults to true. */
  allowNone?: boolean;
};

export function ActionField({ action, libs, pageTargets, onChange, allowedKinds, allowNone = true }: Props) {
  const kind = action?.kind ?? "none";
  const allowed = allowedKinds ?? KIND_ORDER;
  const kinds = action && !allowed.includes(action.kind) ? [...allowed, action.kind] : allowed;
  const orderedKinds = KIND_ORDER.filter((item) => kinds.includes(item));

  const setKind = (next: string) => {
    if (next === "none") return onChange(undefined);
    if (next === "macro") return onChange({ kind: "macro", id: libs.macros[0]?.id ?? "" });
    if (next === "page") return onChange({ kind: "page", id: "main" });
    if (next === "toggle") return onChange({ kind: "toggle", value: TOGGLES[0].value });
    if (next === "command") return onChange({ kind: "command", value: COMMANDS[0].value, option: COMMANDS[0].option });
    if (next === "preset") return onChange({ kind: "preset", value: "" });
    return onChange({ kind: next as "char" | "text" | "key", value: "" });
  };

  return (
    <div className="space-y-1">
      <Select className="h-control-sm" value={kind} onChange={(event) => setKind(event.target.value)}>
        {allowNone ? <option value="none">None</option> : null}
        {!allowNone && !action ? <option value="none" disabled>Select type…</option> : null}
        {orderedKinds.map((item) => <option key={item} value={item}>{KIND_LABELS[item]}</option>)}
      </Select>

      {action?.kind === "key" ? (
        <Select className="h-control-sm" value={action.value} onChange={(event) => onChange({ kind: "key", value: event.target.value })}>
          <option value="">Select keycode…</option>
          {KEYCODES.map((group) => (
            <optgroup key={group.id} label={group.label}>
              {group.items.map((item) => <option key={item} value={item}>{item}</option>)}
            </optgroup>
          ))}
        </Select>
      ) : null}

      {action?.kind === "macro" ? (
        <Select className="h-control-sm" value={action.id} onChange={(event) => onChange({ kind: "macro", id: event.target.value })}>
          {libs.macros.map((item) => <option key={item.id} value={item.id}>{item.name}{item.builtin ? "" : " · custom"}</option>)}
        </Select>
      ) : null}

      {action?.kind === "page" ? (
        <Select className="h-control-sm" value={action.id} onChange={(event) => onChange({ kind: "page", id: event.target.value })}>
          <option value="main">默认布局（按设备解析）</option>
          {pageTargets.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}
          {action.id !== "main" && !pageTargets.some((item) => item.id === action.id) ? (
            <option value={action.id}>{action.id} · 未加入布局组</option>
          ) : null}
        </Select>
      ) : null}

      {action?.kind === "toggle" ? (
        <Select className="h-control-sm" value={action.value} onChange={(event) => onChange({ kind: "toggle", value: event.target.value })}>
          {TOGGLES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </Select>
      ) : null}

      {action?.kind === "command" ? (
        <div className="space-y-1">
          <Select className="h-control-sm" value={action.value} onChange={(event) => {
            const command = COMMANDS.find((item) => item.value === event.target.value);
            onChange({ kind: "command", value: event.target.value, option: command?.option });
          }}>
            {COMMANDS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </Select>
          {action.option !== undefined ? <Input className="h-control-sm" value={action.option} onChange={(event) => onChange({ ...action, option: event.target.value })} placeholder="option" /> : null}
        </div>
      ) : null}

      {action?.kind === "preset" ? (
        <Input className="h-control-sm" value={action.value} onChange={(event) => onChange({ kind: "preset", value: event.target.value })} placeholder="preset_keys 名称" />
      ) : null}

      {action && ["char", "text"].includes(action.kind) ? (
        <Input className="h-control-sm" value={"value" in action ? action.value : ""} onChange={(event) => onChange({ ...action, value: event.target.value } as ActionRef)} placeholder={action.kind === "char" ? "单个字符" : "文本"} />
      ) : null}
    </div>
  );
}
