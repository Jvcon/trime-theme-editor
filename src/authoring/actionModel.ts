import { COMMANDS, KEYCODES, TOGGLES } from "./catalogs";
import type { ActionRef, PresetLibraries, ProjectBundle, TokenSource } from "./types";

/**
 * Action taxonomy is deliberately small: literal text, one Trime click token,
 * a macro reference, or a page reference. `source` on a token is authoring
 * metadata (which resolver the token belongs to), never part of compilation.
 */
export type ActionKind = ActionRef["kind"];

export type ActionPickerTab =
  | "characters"
  | "keycodes"
  | "presets"
  | "macros"
  | "pages"
  | "options";

export const ACTION_KIND_ORDER: ActionKind[] = ["text", "token", "macro", "page"];

export const ACTION_KIND_LABELS: Record<ActionKind, string> = {
  text: "Text",
  token: "Key / preset",
  macro: "Macro preset",
  page: "Page",
};

export const TOKEN_SOURCE_ORDER: TokenSource[] = ["keycode", "preset", "toggle", "command"];

export const TOKEN_SOURCE_LABELS: Record<TokenSource, string> = {
  keycode: "Keycode",
  preset: "Preset key",
  toggle: "Toggle",
  command: "Command",
};

const PICKER_ORDER: ActionPickerTab[] = ["characters", "keycodes", "presets", "macros", "pages", "options"];

const TABS_BY_KIND: Record<ActionKind, ActionPickerTab[]> = {
  text: ["characters"],
  token: ["keycodes", "presets", "options"],
  macro: ["macros"],
  page: ["pages"],
};

export const KEYCODE_SET = new Set(KEYCODES.flatMap((group) => group.items));

export function literalAction(value: string): ActionRef {
  return { kind: "text", value };
}

export function tokenAction(value: string, source?: TokenSource, option?: string): ActionRef {
  return {
    kind: "token",
    value,
    ...(source ? { source } : {}),
    ...(option !== undefined ? { option } : {}),
  };
}

export function macroAction(id: string): ActionRef {
  return { kind: "macro", id };
}

export function pageAction(id: string): ActionRef {
  return { kind: "page", id };
}

export function isMacroAction(action: ActionRef | undefined): action is Extract<ActionRef, { kind: "macro" }> {
  return action?.kind === "macro";
}

export function isTokenSource(value: unknown): value is TokenSource {
  return value === "keycode" || value === "preset" || value === "toggle" || value === "command";
}

/** Best-effort source for imported or legacy tokens. Display/validation only. */
export function inferTokenSource(value: string): TokenSource {
  if (value.startsWith("toggle_")) return "toggle";
  if (value.startsWith("command_")) return "command";
  if (value.startsWith("Keyboard_")) return "preset";
  if (KEYCODE_SET.has(value) || /^[A-Z][A-Za-z0-9_]+$/.test(value)) return "keycode";
  return "preset";
}

export function isKeycodeToken(value: string): boolean {
  return KEYCODE_SET.has(value) || /^[A-Z][A-Za-z0-9_]+$/.test(value);
}

export function sanitizeTokenFragment(value: string): string {
  return value.replace(/[^A-Za-z0-9_]/g, "_");
}

export function macroId(id: string): string {
  return id.startsWith("macro_") ? id : `macro_${sanitizeTokenFragment(id)}`;
}

export function pageToken(id: string): string {
  return `Keyboard_${sanitizeTokenFragment(id)}`;
}

export function liquidPresetToken(tabId: string): string {
  return `liquid_keyboard_${sanitizeTokenFragment(tabId)}`;
}

export type CompileContext = {
  macroTokenOf: (id: string) => string;
  pageTokenOf: (id: string) => string;
};

/** The single action -> click token mapping used by the compiler. */
export function compileAction(action: ActionRef | undefined, ctx: CompileContext): string | undefined {
  if (!action) return undefined;
  switch (action.kind) {
    case "text": return action.value;
    case "token": return action.value;
    case "macro": return ctx.macroTokenOf(action.id);
    case "page": return ctx.pageTokenOf(action.id);
  }
}

export function actionLabel(action: ActionRef | undefined, libs?: PresetLibraries): string {
  if (!action) return "—";
  switch (action.kind) {
    case "text": return action.value || "∅";
    case "token": {
      const value = action.value;
      if (value.startsWith("toggle_")) return `Toggle ${value.slice("toggle_".length)}`;
      if (value.startsWith("command_")) return `Command ${value.slice("command_".length)}`;
      const source = action.source ?? inferTokenSource(value);
      return source === "keycode" || source === "preset" ? value : `${TOKEN_SOURCE_LABELS[source]} ${value}`;
    }
    case "macro": return libs?.macros.find((item) => item.id === action.id)?.name ?? action.id;
    case "page": return action.id === "main"
      ? "默认布局（按设备解析）"
      : libs?.layouts.find((item) => item.id === action.id)?.name ?? `Page ${action.id}`;
  }
}

/**
 * Compact, human-readable text for a key's `label_symbol`.
 *
 * `label_symbol` is a small badge in the corner of the key, so commands and
 * toggles use their catalog names instead of their internal tokens. The value
 * still reflects the chosen action, which lets a swipe gesture be recognisable
 * without opening the key editor.
 */
export function actionSymbolLabel(action: ActionRef | undefined, libs?: PresetLibraries): string {
  if (!action) return "";
  switch (action.kind) {
    case "text": return action.value;
    case "token": {
      const value = action.value;
      if (value.startsWith("toggle_")) {
        const toggle = value.slice("toggle_".length);
        return TOGGLES.find((item) => item.value === toggle)?.label ?? toggle;
      }
      if (value.startsWith("command_")) {
        return COMMANDS.find((item) => item.token === value)?.label
          ?? value.slice("command_".length);
      }
      return value;
    }
    case "macro": return libs?.macros.find((item) => item.id === action.id)?.name ?? action.id;
    case "page": return action.id === "main"
      ? "默认"
      : libs?.layouts.find((item) => item.id === action.id)?.name ?? action.id;
  }
}

/**
 * Main key label for a click action. Keyboard labels are uppercase so a
 * selected `a` is drawn as `A`; symbols and non-Latin text are unchanged by
 * `toUpperCase`.
 */
export function actionKeyLabel(action: ActionRef | undefined, libs?: PresetLibraries): string {
  return actionSymbolLabel(action, libs).toUpperCase();
}

export function defaultAction(kind: ActionKind, libs: PresetLibraries): ActionRef | undefined {
  switch (kind) {
    case "text": return literalAction("");
    case "token": return tokenAction(KEYCODES[0]?.items[0] ?? "", "keycode");
    case "macro": return macroAction(libs.macros[0]?.id ?? "");
    case "page": return pageAction("main");
  }
}

export function tabsForKinds(kinds: ActionKind[]): ActionPickerTab[] {
  const allowed = new Set<ActionPickerTab>();
  for (const kind of kinds) for (const tab of TABS_BY_KIND[kind]) allowed.add(tab);
  return PICKER_ORDER.filter((tab) => allowed.has(tab));
}

export function actionKindsFor(allowed?: ActionKind[]): ActionKind[] {
  const kinds = allowed ?? ACTION_KIND_ORDER;
  return ACTION_KIND_ORDER.filter((kind) => kinds.includes(kind));
}

export type TokenRegistry = {
  keycodes: Set<string>;
  /** Tokens resolvable through preset_keys: macros, pages, liquid keys, custom presets. */
  presets: Set<string>;
  macroTokens: Map<string, string>;
  pageTokens: Map<string, string>;
  /** Every token a click can resolve, including keycodes and presets. */
  tokens: Set<string>;
};

export function buildTokenRegistry(bundle: ProjectBundle): TokenRegistry {
  const keycodes = new Set(KEYCODE_SET);
  const macroTokens = new Map<string, string>();
  for (const macro of bundle.macros ?? []) macroTokens.set(macro.id, macro.token ?? macroId(macro.id));
  const pageTokens = new Map<string, string>();
  for (const layout of bundle.layouts ?? []) pageTokens.set(layout.id, pageToken(layout.id));
  const presets = new Set<string>([
    "Keyboard_main",
    "Keyboard_default",
    "liquid_keyboard_exit",
    "liquid_keyboard_clipboard",
    "space1",
    "Return1",
    ...Object.keys(bundle.customPresetKeys ?? {}),
    ...macroTokens.values(),
    ...pageTokens.values(),
  ]);
  for (const tab of bundle.chrome?.liquid.tabs ?? []) presets.add(liquidPresetToken(tab.id));
  const tokens = new Set<string>([...keycodes, ...presets]);
  return { keycodes, presets, macroTokens, pageTokens, tokens };
}

const LEGACY_COMMAND_DEFINITIONS: Record<string, Record<string, unknown>> = {
  command_clipboard: { label: "Clipboard", send: "FUNCTION", command: "liquid_keyboard", option: "clipboard" },
};

/**
 * A command action is only a token. The compiler emits the matching
 * preset_keys definition, so `option` is no longer silently dropped.
 */
export function commandDefinitionForToken(token: string, option?: string): Record<string, unknown> | undefined {
  const catalog = COMMANDS.find((item) => item.token === token);
  if (catalog) {
    const effectiveOption = catalog.option ?? option;
    return {
      label: catalog.label,
      send: "FUNCTION",
      command: catalog.command,
      ...(effectiveOption !== undefined ? { option: effectiveOption } : {}),
    };
  }
  const legacy = LEGACY_COMMAND_DEFINITIONS[token];
  if (legacy) return { ...legacy };
  if (!token.startsWith("command_")) return undefined;
  const command = token.slice("command_".length);
  if (!command) return undefined;
  return {
    label: command,
    send: "FUNCTION",
    command,
    ...(option !== undefined ? { option } : {}),
  };
}

export function toggleToken(value: string): string {
  return `toggle_${value}`;
}
