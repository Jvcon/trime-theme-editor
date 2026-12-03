import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { ACTION_KIND_ORDER, actionKeyLabel, actionSymbolLabel, buildTokenRegistry, inferTokenSource, macroId, tabsForKinds } from "../src/authoring/actionModel";
import { compileBundle, templateBundle } from "../src/authoring/compiler";
import { migrateAction, normalizeBundle, libraries } from "../src/authoring/utils";
import type { ActionRef } from "../src/authoring/types";

describe("action model migration", () => {
  it("maps every v6 kind to the v7 model", () => {
    expect(migrateAction({ kind: "char", value: "a" })).toEqual({ kind: "text", value: "a" });
    expect(migrateAction({ kind: "text", value: "你好" })).toEqual({ kind: "text", value: "你好" });
    expect(migrateAction({ kind: "key", value: "BackSpace" })).toEqual({ kind: "token", value: "BackSpace", source: "keycode" });
    expect(migrateAction({ kind: "preset", value: "my_preset" })).toEqual({ kind: "token", value: "my_preset", source: "preset" });
    expect(migrateAction({ kind: "toggle", value: "ascii_mode" })).toEqual({ kind: "token", value: "toggle_ascii_mode", source: "toggle" });
    expect(migrateAction({ kind: "command", value: "theme" })).toEqual({ kind: "token", value: "command_theme", source: "command" });
    expect(migrateAction({ kind: "macro", id: "m" })).toEqual({ kind: "macro", id: "m" });
    expect(migrateAction({ kind: "page", id: "p" })).toEqual({ kind: "page", id: "p" });
  });

  it("is idempotent for v7 actions", () => {
    const action: ActionRef = { kind: "token", value: "BackSpace", source: "keycode" };
    expect(migrateAction(action)).toEqual(action);
  });

  it("turns an empty legacy click into a placeholder on the first pass", () => {
    const source = templateBundle();
    const legacy = structuredClone(source) as unknown as Record<string, unknown>;
    legacy.schemaVersion = 6;
    const layout = (legacy.layouts as Array<{ rows: Array<{ keys: Array<Record<string, unknown>> }> }>)[0];
    layout.rows[0].keys[0] = { style: "off", width: 9, click: { kind: "char", value: "" } };
    const normalized = normalizeBundle(legacy as never);
    expect(normalized.layouts[0].rows[0].keys[0]).toEqual({ kind: "placeholder", width: 9 });
    expect(normalizeBundle(normalized)).toEqual(normalized);
  });

  it("keeps an explicitly empty v7 text action as a key instead of a spacer", () => {
    const bundle = templateBundle();
    const layout = bundle.layouts[0];
    layout.rows[0].keys[0].click = { kind: "text", value: "" };
    const normalized = normalizeBundle(bundle);
    expect(normalized.layouts[0].rows[0].keys[0].click).toEqual({ kind: "text", value: "" });
    expect(normalized.layouts[0].rows[0].keys[0].kind).toBeUndefined();
  });

  it("collapses old kinds across every key gesture and popup candidate", () => {
    const source = templateBundle();
    const legacy = structuredClone(source) as unknown as Record<string, unknown>;
    legacy.schemaVersion = 6;
    const layout = (legacy.layouts as Array<{ rows: Array<{ keys: Array<Record<string, unknown>> }> }>)[0];
    const key = layout.rows[0].keys[0];
    key.click = { kind: "char", value: "a" };
    key.double_click = { kind: "key", value: "BackSpace" };
    key.swipe_up = { kind: "toggle", value: "ascii_mode" };
    key.long_press = {
      mode: "popup",
      items: [{ kind: "key", value: "BackSpace" }, { kind: "text", value: "你好" }],
    };

    const normalized = normalizeBundle(legacy as never);
    expect(normalized.schemaVersion).toBe(7);
    const migrated = normalized.layouts[0].rows[0].keys[0];
    expect(migrated.click).toEqual({ kind: "text", value: "a" });
    expect(migrated.double_click).toEqual({ kind: "token", value: "BackSpace", source: "keycode" });
    expect(migrated.swipe_up).toEqual({ kind: "token", value: "toggle_ascii_mode", source: "toggle" });
    expect(migrated.long_press).toEqual({
      mode: "popup",
      items: [
        { kind: "token", value: "BackSpace", source: "keycode" },
        { kind: "text", value: "你好" },
      ],
    });
    if (migrated.long_press?.mode !== "popup") throw new Error("expected popup");
    expect(normalizeBundle(normalized)).toEqual(normalized);
  });

  it("keeps keycode, preset, toggle, and command tokens in one click space", () => {
    expect(inferTokenSource("BackSpace")).toBe("keycode");
    expect(inferTokenSource("my_preset")).toBe("preset");
    expect(inferTokenSource("toggle_ascii_mode")).toBe("toggle");
    expect(inferTokenSource("command_theme")).toBe("command");
  });

  it("exposes one tab set per modern kind", () => {
    expect(ACTION_KIND_ORDER).toEqual(["text", "token", "macro", "page"]);
    expect(tabsForKinds(["text", "macro"])).toEqual(["characters", "macros"]);
    expect(tabsForKinds(["token"])).toEqual(["keycodes", "presets", "options"]);
  });
});

describe("swipe-down symbol label", () => {
  it("derives a compact badge from each action kind", () => {
    const bundle = templateBundle();
    const libs = libraries(bundle);

    expect(actionSymbolLabel({ kind: "text", value: "，" }, libs)).toBe("，");
    expect(actionSymbolLabel({ kind: "token", value: "Down", source: "keycode" }, libs)).toBe("Down");
    expect(actionSymbolLabel({ kind: "token", value: "toggle_ascii_mode", source: "toggle" }, libs)).toBe("ASCII mode");
    expect(actionSymbolLabel({ kind: "token", value: "command_theme", source: "command" }, libs)).toBe("Theme switcher");
    expect(actionSymbolLabel({ kind: "macro", id: libs.macros[0].id }, libs)).toBe(libs.macros[0].name);
    expect(actionSymbolLabel({ kind: "page", id: libs.layouts[0].id }, libs)).toBe(libs.layouts[0].name);
    expect(actionSymbolLabel({ kind: "page", id: "main" }, libs)).toBe("默认");
    expect(actionSymbolLabel(undefined, libs)).toBe("");
  });

  it("uppercases click labels while leaving symbols and non-Latin text alone", () => {
    const libs = libraries(templateBundle());

    expect(actionKeyLabel({ kind: "text", value: "a" }, libs)).toBe("A");
    expect(actionKeyLabel({ kind: "text", value: "abc" }, libs)).toBe("ABC");
    expect(actionKeyLabel({ kind: "text", value: "，" }, libs)).toBe("，");
    expect(actionKeyLabel({ kind: "text", value: "你" }, libs)).toBe("你");
    expect(actionKeyLabel({ kind: "token", value: "BackSpace", source: "keycode" }, libs)).toBe("BACKSPACE");
    expect(actionKeyLabel(undefined, libs)).toBe("");
  });
});

describe("v7 command actions", () => {
  it("emits a preset_keys definition instead of dropping option", () => {
    const bundle = templateBundle();
    const layout = bundle.layouts[0];
    layout.rows[0].keys[0].click = { kind: "token", value: "command_theme", source: "command" };
    const yaml = YAML.parse(compileBundle(bundle)) as {
      preset_keys: Record<string, unknown>;
      preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }>;
    };
    expect(yaml.preset_keyboards[layout.id].keys[0].click).toBe("command_theme");
    expect(yaml.preset_keys.command_theme).toEqual({ label: "Theme switcher", send: "FUNCTION", command: "theme" });
  });

  it("preserves a legacy command option", () => {
    const bundle = templateBundle();
    const layout = bundle.layouts[0];
    layout.rows[0].keys[0].click = { kind: "token", value: "command_clipboard", source: "command", option: "clipboard" };
    const yaml = YAML.parse(compileBundle(bundle)) as { preset_keys: Record<string, unknown> };
    expect(yaml.preset_keys.command_clipboard).toEqual({
      label: "Clipboard",
      send: "FUNCTION",
      command: "liquid_keyboard",
      option: "clipboard",
    });
  });

  it("resolves imported macro tokens through the same registry as the compiler", () => {
    const bundle = templateBundle();
    bundle.macros.push({
      kind: "macro",
      id: "imported",
      name: "Imported",
      version: 1,
      builtin: false,
      steps: [{ type: "text", value: "ok" }],
      token: "custom_token",
    });
    const registry = buildTokenRegistry(bundle);
    expect(registry.macroTokens.get("imported")).toBe("custom_token");
    expect(registry.presets.has("custom_token")).toBe(true);
    expect(macroId("imported")).toBe("macro_imported");
  });

  it("compiles keycode and preset references to the same token", () => {
    const bundle = templateBundle();
    const layout = bundle.layouts[0];
    layout.rows[0].keys[0].click = { kind: "token", value: "BackSpace", source: "keycode" };
    const first = YAML.parse(compileBundle(bundle)) as { preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }> };
    layout.rows[0].keys[0].click = { kind: "token", value: "BackSpace", source: "preset" };
    const second = YAML.parse(compileBundle(bundle)) as { preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }> };
    expect(first.preset_keyboards[layout.id].keys[0].click).toBe("BackSpace");
    expect(second.preset_keyboards[layout.id].keys[0].click).toBe("BackSpace");
  });
});
