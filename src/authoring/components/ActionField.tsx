import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ACTION_KIND_LABELS, ACTION_KIND_ORDER, actionKindsFor, defaultAction, inferTokenSource, literalAction, tokenAction, toggleToken, TOKEN_SOURCE_LABELS, TOKEN_SOURCE_ORDER } from "../actionModel";
import { COMMANDS, KEYCODES, TOGGLES } from "../catalogs";
import type { ActionRef, LayoutPreset, PresetLibraries, TokenSource } from "../types";

type Props = {
  action: ActionRef | undefined;
  libs: PresetLibraries;
  /** Project pages reachable from a Page action. Catalog presets are not targets. */
  pageTargets: LayoutPreset[];
  /** preset_keys tokens available in this project. */
  presetTokens?: string[];
  onChange: (action: ActionRef | undefined) => void;
  /** Restrict the type list. Defaults to every action kind. */
  allowedKinds?: ActionRef["kind"][];
  /** Whether the "None" option is shown. Defaults to true. */
  allowNone?: boolean;
};

export function ActionField({ action, libs, pageTargets, presetTokens = [], onChange, allowedKinds, allowNone = true }: Props) {
  const presetListId = useId();
  const kind = action?.kind ?? "none";
  const allowed = allowedKinds ?? ACTION_KIND_ORDER;
  const kinds = action && !allowed.includes(action.kind) ? [...allowed, action.kind] : allowed;
  const orderedKinds = actionKindsFor(kinds);
  const token = action?.kind === "token" ? action : undefined;
  const source: TokenSource = token ? token.source ?? inferTokenSource(token.value) : "keycode";

  const setKind = (next: string) => {
    if (next === "none") return onChange(undefined);
    onChange(defaultAction(next as ActionRef["kind"], libs));
  };

  const setSource = (next: TokenSource) => {
    if (next === "keycode") return onChange(tokenAction(KEYCODES[0]?.items[0] ?? "", "keycode"));
    if (next === "preset") return onChange(tokenAction(presetTokens[0] ?? "", "preset"));
    if (next === "toggle") return onChange(tokenAction(toggleToken(TOGGLES[0]?.value ?? ""), "toggle"));
    return onChange(tokenAction(COMMANDS[0]?.token ?? "", "command"));
  };

  const keycodeValue = token?.value ?? "";
  const keycodeOptions = KEYCODES.some((group) => group.items.includes(keycodeValue)) ? KEYCODES : [
    { id: "current", label: "Current", items: [keycodeValue] },
    ...KEYCODES,
  ];
  const toggleValue = (token?.value ?? "").replace(/^toggle_/, "");
  const toggleOptions = TOGGLES.some((item) => item.value === toggleValue)
    ? TOGGLES
    : [{ value: toggleValue, label: token?.value || "Current" }, ...TOGGLES];
  const command = COMMANDS.find((item) => item.token === token?.value);
  const commandOptions = command || !token?.value
    ? COMMANDS
    : [{ label: token.value, token: token.value, command: token.value.replace(/^command_/, "") }, ...COMMANDS];

  return (
    <div className="space-y-1">
      <Select className="h-control-sm" value={kind} onChange={(event) => setKind(event.target.value)}>
        {allowNone ? <option value="none">None</option> : null}
        {!allowNone && !action ? <option value="none" disabled>Select type…</option> : null}
        {orderedKinds.map((item) => <option key={item} value={item}>{ACTION_KIND_LABELS[item]}</option>)}
      </Select>

      {action?.kind === "text" ? (
        <Input className="h-control-sm" value={action.value} onChange={(event) => onChange(literalAction(event.target.value))} placeholder="文本" />
      ) : null}

      {token ? (
        <div className="space-y-1">
          <Select className="h-control-sm" value={source} onChange={(event) => setSource(event.target.value as TokenSource)}>
            {TOKEN_SOURCE_ORDER.map((item) => <option key={item} value={item}>{TOKEN_SOURCE_LABELS[item]}</option>)}
          </Select>

          {source === "keycode" ? (
            <Select className="h-control-sm" value={keycodeValue} onChange={(event) => onChange(tokenAction(event.target.value, "keycode"))}>
              <option value="">Select keycode…</option>
              {keycodeOptions.map((group) => (
                <optgroup key={group.id} label={group.label}>
                  {group.items.map((item) => <option key={item} value={item}>{item}</option>)}
                </optgroup>
              ))}
            </Select>
          ) : null}

          {source === "preset" ? (
            <>
              <Input className="h-control-sm" list={presetListId} value={token.value} onChange={(event) => onChange(tokenAction(event.target.value, "preset"))} placeholder="preset_keys 名称" />
              <datalist id={presetListId}>
                {presetTokens.map((item) => <option key={item} value={item} />)}
              </datalist>
            </>
          ) : null}

          {source === "toggle" ? (
            <Select className="h-control-sm" value={toggleValue} onChange={(event) => onChange(tokenAction(toggleToken(event.target.value), "toggle"))}>
              {toggleOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </Select>
          ) : null}

          {source === "command" ? (
            <div className="space-y-1">
              <Select className="h-control-sm" value={token.value} onChange={(event) => onChange(tokenAction(event.target.value, "command"))}>
                <option value="">Select command…</option>
                {commandOptions.map((item) => <option key={item.token} value={item.token}>{item.label}</option>)}
              </Select>
              <Input className="h-control-sm" value={token.option ?? ""} onChange={(event) => onChange({ ...token, option: event.target.value })} placeholder="option（可选）" />
            </div>
          ) : null}
        </div>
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
    </div>
  );
}
