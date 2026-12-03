import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { blankBundle, compileBundle, templateBundle, stringifyTrime } from "../src/authoring/compiler";
import { normalizeBundle, reflowLayoutRows } from "../src/authoring/utils";

describe("compileBundle", () => {
  it("is deterministic for the same bundle", () => {
    const bundle = templateBundle();
    expect(compileBundle(bundle)).toBe(compileBundle(bundle));
  });

  it("is deterministic after a JSON round trip", () => {
    const bundle = templateBundle();
    const roundTripped = JSON.parse(JSON.stringify(bundle));
    expect(compileBundle(roundTripped)).toBe(compileBundle(bundle));
  });

  it("matches the committed golden output", async () => {
    const yaml = compileBundle(templateBundle());
    await expect(yaml).toMatchFileSnapshot("../fixtures/golden/default-26.yaml");
  });

  it("compiles only from the embedded theme", () => {
    const bundle = templateBundle();
    bundle.variant = "dark";
    bundle.theme.dark.tokens.primary = "#123456";
    expect(compileBundle(bundle)).toContain("0xFF123456");
  });

  it("compiles spacer slots as invisible width-only gaps", () => {
    const bundle = templateBundle();
    const layout = bundle.layouts[0];
    layout.rows[0] = {
      height: 52,
      keys: [
        { kind: "placeholder", width: 6.789 },
        { style: "default", width: 93.211, click: { kind: "text", value: "a" }, label: "A" },
      ],
    };
    const yaml = YAML.parse(compileBundle(bundle)) as {
      preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }>;
    };
    const spacer = yaml.preset_keyboards[layout.id].keys.find((key) => key.width === 6.789);
    expect(spacer).toEqual({ width: 6.789 });
  });

  it("normalizes relative row weights to 100%", () => {
    const bundle = templateBundle();
    const layout = bundle.layouts[0];
    layout.rows = [{
      height: 52,
      keys: [
        { style: "default", width: 10, click: { kind: "text", value: "a" }, label: "A" },
        { style: "default", width: 10, click: { kind: "text", value: "b" }, label: "B" },
      ],
    }];
    const yaml = YAML.parse(compileBundle(bundle)) as {
      preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }>;
    };
    expect(yaml.preset_keyboards[layout.id].keys.map((key) => key.width)).toEqual([50, 50]);
  });

  it("keeps exact equal widths and an optional integer export", () => {
    const bundle = templateBundle();
    const layout = bundle.layouts[0];
    layout.rows = [{
      height: 52,
      keys: "abcdefg".split("").map((value) => ({
        style: "default",
        width: 10,
        click: { kind: "text" as const, value },
        label: value.toUpperCase(),
      })),
    }];
    const exact = YAML.parse(compileBundle(bundle)) as {
      preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }>;
    };
    const exactWidths = exact.preset_keyboards[layout.id].keys.map((key) => Number(key.width));
    expect(exactWidths.reduce((sum, value) => sum + value, 0)).toBeCloseTo(100, 3);
    expect(Math.max(...exactWidths) - Math.min(...exactWidths)).toBeLessThan(0.01);

    bundle.exportWidthPrecision = "integer";
    const integer = YAML.parse(compileBundle(bundle)) as {
      preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }>;
    };
    const integerWidths = integer.preset_keyboards[layout.id].keys.map((key) => Number(key.width));
    expect(integerWidths.every(Number.isInteger)).toBe(true);
    expect(integerWidths.reduce((sum, value) => sum + value, 0)).toBe(100);
  });

  it("reflows by visual share and keeps integer weights", () => {
    const bundle = templateBundle();
    const layout = bundle.layouts[0];
    layout.rows = [{
      height: 52,
      keys: "abcdefg".split("").map((value) => ({
        style: "default",
        width: 10,
        click: { kind: "text" as const, value },
        label: value.toUpperCase(),
      })),
    }];
    reflowLayoutRows(layout);
    expect(layout.rows).toHaveLength(1);
    const widths = layout.rows[0].keys.map((key) => key.width);
    expect(widths.every(Number.isInteger)).toBe(true);
    expect(widths.reduce((sum, value) => sum + value, 0)).toBe(100);
  });

  it("normalizes legacy empty-click spacers into placeholders", () => {
    const bundle = templateBundle();
    (bundle as unknown as { schemaVersion: number }).schemaVersion = 6;
    const layout = bundle.layouts[0];
    layout.rows[0].keys.push({ style: "off", width: 6.789, click: { kind: "text", value: "" } });
    const normalized = normalizeBundle(bundle);
    const slot = normalized.layouts[0].rows[0].keys[normalized.layouts[0].rows[0].keys.length - 1];
    expect(slot).toEqual({ kind: "placeholder", width: 6.789 });
  });

  it("compiles an empty project without inventing a layout", () => {
    const yaml = YAML.parse(compileBundle(blankBundle())) as {
      preset_keyboards?: Record<string, unknown>;
      preset_keys?: Record<string, unknown>;
      style?: { keyboards?: string[] };
    };
    expect(yaml.preset_keyboards ?? {}).toEqual({});
    expect(yaml.preset_keys?.Keyboard_main).toBeUndefined();
    expect(yaml.style?.keyboards).toEqual([]);
  });

  it("keeps every embedded base in the ordered layout group", () => {
    const bundle = templateBundle();
    bundle.layouts.push({
      kind: "layout",
      id: "unused-builtin",
      name: "Unused built-in",
      version: 1,
      builtin: true,
      role: "number",
      rows: [],
    });
    const normalized = normalizeBundle(bundle);
    expect(normalized.layoutGroupIds).toEqual(["qwerty26", "number", "symbols", "unused-builtin"]);
    expect(normalized.defaultLayoutId).toBe("qwerty26");
    expect(normalized.layouts.map((layout) => layout.id)).toEqual(["qwerty26", "number", "symbols", "unused-builtin"]);

    const authored = normalizeBundle(templateBundle());
    authored.layouts.push({
      kind: "layout",
      id: "authored",
      name: "Authored",
      version: 1,
      builtin: false,
      role: "number",
      rows: [],
    });
    expect(normalizeBundle(authored).layoutGroupIds).toContain("authored");
  });

  it("remaps legacy page actions to the page cloned from that preset", () => {
    const bundle = templateBundle();
    const number = bundle.layouts.find((layout) => layout.id === "number");
    if (!number) throw new Error("missing number layout");
    const clone = { ...structuredClone(number), id: "custom-number-1700000000000", builtin: false };
    bundle.layouts = bundle.layouts.filter((layout) => layout.id !== "number");
    bundle.layouts.push(clone);
    bundle.layoutGroupIds = bundle.layoutGroupIds.map((id) => (id === "number" ? clone.id : id));

    const main = bundle.layouts.find((layout) => layout.id === "qwerty26");
    const key = main?.rows[0]?.keys[0];
    if (!key) throw new Error("missing qwerty26 key");
    key.click = { kind: "page", id: "number" };

    const normalized = normalizeBundle(bundle);
    const migrated = normalized.layouts.find((layout) => layout.sourcePresetId === "number");
    expect(migrated?.id).toMatch(/^[a-z][a-z0-9]{7}$/);
    expect(normalized.layouts.find((layout) => layout.id === "qwerty26")?.rows[0].keys[0].click)
      .toEqual({ kind: "page", id: migrated?.id });
  });

  it("keeps compiled output stable when migrating a v3 document", () => {
    const v4 = templateBundle();
    const v3 = structuredClone(v4) as unknown as Record<string, unknown>;
    v3.schemaVersion = 3;
    v3.mainLayoutId = v4.defaultLayoutId;
    v3.pageIds = v4.layoutGroupIds.filter((id) => id !== v4.defaultLayoutId);
    delete v3.defaultLayoutId;
    delete v3.layoutGroupIds;
    v3.devices = v4.devices.map((device) => {
      const copy = { ...device, mainLayoutId: device.layoutId } as Record<string, unknown>;
      delete copy.layoutId;
      return copy;
    });
    v3.layouts = v4.layouts.map((layout) => {
      const copy = { ...layout, pageRole: layout.role } as Record<string, unknown>;
      delete copy.role;
      return copy;
    });
    expect(compileBundle(v3 as never)).toBe(compileBundle(v4));
  });

  it("migrates v3 mainLayoutId/pageIds into the v4 layout group", () => {
    const legacy = structuredClone(templateBundle()) as unknown as Record<string, unknown>;
    legacy.schemaVersion = 3;
    legacy.mainLayoutId = "qwerty26";
    legacy.pageIds = ["number", "symbols"];
    legacy.devices = [{ id: "phone", kind: "phone", orientation: "portrait", mainLayoutId: "qwerty26" }];
    delete legacy.layoutGroupIds;
    delete legacy.defaultLayoutId;
    const migrated = normalizeBundle(legacy as never);
    expect(migrated.schemaVersion).toBe(7);
    expect(migrated.defaultLayoutId).toBe("qwerty26");
    expect(migrated.layoutGroupIds).toEqual(["qwerty26", "number", "symbols"]);
    expect(migrated.devices[0]?.layoutId).toBe("qwerty26");
    expect(migrated.devices[0]).not.toHaveProperty("mainLayoutId");
    expect(migrated).not.toHaveProperty("mainLayoutId");
    expect(migrated).not.toHaveProperty("pageIds");
  });

  it("migrates v4 long_click + popup to popup and never emits both", () => {
    const legacy = structuredClone(templateBundle()) as unknown as Record<string, unknown>;
    legacy.schemaVersion = 4;
    const layouts = legacy.layouts as Array<{ id: string; rows: Array<{ keys: Array<Record<string, unknown>> }> }>;
    const layout = layouts[0];
    const key = layout.rows[0].keys[0];
    key.long_click = "x";
    key.popup = ["a", "b"];

    const normalized = normalizeBundle(legacy as never);
    const migrated = normalized.layouts[0].rows[0].keys[0];
    expect(migrated.long_press).toEqual({
      mode: "popup",
      items: [{ kind: "text", value: "a" }, { kind: "text", value: "b" }],
    });
    expect(migrated).not.toHaveProperty("long_click");
    expect(migrated).not.toHaveProperty("popup");

    const yaml = YAML.parse(compileBundle(legacy as never)) as {
      preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }>;
    };
    const compiled = yaml.preset_keyboards[layout.id].keys[0];
    expect(compiled.popup).toEqual(["a", "b"]);
    expect(compiled).not.toHaveProperty("long_click");
  });

  it("never emits both long_click and popup, even from passthrough", () => {
    const bundle = templateBundle();
    const key = bundle.layouts[0].rows[0].keys[0];
    key.passthrough = { long_click: "stale", popup: ["stale"] };
    key.long_press = { mode: "popup", items: [{ kind: "text", value: "z" }] };
    const yaml = YAML.parse(compileBundle(bundle)) as {
      preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }>;
    };
    const compiled = yaml.preset_keyboards[bundle.layouts[0].id].keys[0];
    expect(compiled.popup).toEqual(["z"]);
    expect(compiled).not.toHaveProperty("long_click");
  });

  it("compiles an action-only long press without a popup field", () => {
    const bundle = templateBundle();
    bundle.layouts[0].rows[0].keys[0].long_press = { mode: "action", action: { kind: "text", value: "x" } };
    const yaml = YAML.parse(compileBundle(bundle)) as {
      preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }>;
    };
    const compiled = yaml.preset_keyboards[bundle.layouts[0].id].keys[0];
    expect(compiled.long_click).toBe("x");
    expect(compiled).not.toHaveProperty("popup");
  });

  it("compiles macro popup candidates to preset_keys tokens and embeds the macro", () => {
    const bundle = templateBundle();
    // pair-quote is not referenced by any key, so only the popup can pull it in.
    expect(bundle.macros.some((macro) => macro.id === "pair-quote")).toBe(false);
    const key = bundle.layouts[0].rows[0].keys[0];
    key.long_press = {
      mode: "popup",
      items: [
        { kind: "macro", id: "pair-quote" },
        { kind: "token", value: "BackSpace", source: "keycode" },
        { kind: "text", value: "你好" },
      ],
    };

    const normalized = normalizeBundle(bundle);
    expect(normalized.macros.some((macro) => macro.id === "pair-quote")).toBe(true);

    const yaml = YAML.parse(compileBundle(bundle)) as {
      preset_keys: Record<string, unknown>;
      preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }>;
    };
    expect(yaml.preset_keyboards[bundle.layouts[0].id].keys[0].popup).toEqual([
      "macro_pair_quote",
      "BackSpace",
      "你好",
    ]);
    expect(yaml.preset_keys.macro_pair_quote).toBeTruthy();
  });
});

describe("stringifyTrime", () => {
  it("sorts map keys independently of insertion order", () => {
    expect(stringifyTrime({ b: 1, a: 2 })).toBe(stringifyTrime({ a: 2, b: 1 }));
  });

  it("keeps array order", () => {
    expect(stringifyTrime({ keys: ["b", "a"] })).toContain("  - b\n  - a");
  });
});
