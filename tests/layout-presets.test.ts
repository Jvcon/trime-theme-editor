import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { blankBundle, compileBundle } from "../src/authoring/compiler";
import { BUILTIN_PRESETS } from "../src/authoring/presets";
import { embedLayout, normalizeBundle, rowWeightTotal } from "../src/authoring/utils";
import { validateProject } from "../src/authoring/validation";

const PRESET_ID = "qwerty26-jacques";

describe("Jacques 26-key layout preset", () => {
  const preset = BUILTIN_PRESETS.layouts.find((layout) => layout.id === PRESET_ID);

  if (!preset) throw new Error("missing qwerty26-jacques preset");

  it("is attributed and keeps every row at 100%", () => {
    expect(preset).toMatchObject({
      name: "26 键 · Jacques",
      author: "Jacques",
      role: "letters",
      builtin: true,
    });
    expect(preset.rows).toHaveLength(4);
    for (const row of preset.rows) expect(rowWeightTotal(row)).toBeCloseTo(100, 3);
  });

  it("matches the configured bottom row and popup symbols", () => {
    const bottom = preset.rows[3];
    expect(bottom.keys.map((slot) => slot.label)).toEqual(["?123", ",", "中/英", "", "。", "↵"]);
    expect(bottom.keys.map((slot) => slot.width)).toEqual([11.765, 11.765, 11.765, 35.293, 11.765, 17.647]);
    expect(bottom.keys[0].click).toEqual({ kind: "page", id: "symbols" });
    expect(bottom.keys[1].click).toEqual({ kind: "text", value: "，" });
    expect(bottom.keys[1].long_press).toEqual({
      mode: "popup",
      items: ["，", "、", "；", "："].map((value) => ({ kind: "text", value })),
    });
    expect(bottom.keys[4].click).toEqual({ kind: "text", value: "。" });
    expect(bottom.keys[4].long_press).toEqual({
      mode: "popup",
      items: ["。", "！", "？", "…", "&", "……", "$", "——"].map((value) => ({ kind: "text", value })),
    });
    expect(bottom.keys[5].click).toEqual({ kind: "token", value: "Return", source: "keycode" });
  });

  it("keeps the bracket macros from the letter rows", () => {
    const first = preset.rows[0].keys;
    const second = preset.rows[1].keys;
    expect(first.find((slot) => slot.click?.kind === "text" && slot.click.value === "o")).toMatchObject({
      label_symbol: "()",
      long_press: { mode: "action", action: { kind: "macro", id: "pair-paren" } },
    });
    expect(second.find((slot) => slot.click?.kind === "text" && slot.click.value === "h")).toMatchObject({
      label_symbol: "[]",
      long_press: { mode: "action", action: { kind: "macro", id: "pair-bracket" } },
    });
    expect(second.find((slot) => slot.click?.kind === "text" && slot.click.value === "j")).toMatchObject({
      label_symbol: "{}",
      long_press: { mode: "action", action: { kind: "macro", id: "pair-brace" } },
    });
  });

  it("embeds its symbols page, macros, and compiles the layout", () => {
    const bundle = blankBundle();
    const embedded = embedLayout(bundle, preset);
    bundle.defaultLayoutId = embedded.id;

    expect(bundle.layouts.some((layout) => layout.sourcePresetId === "symbols")).toBe(true);
    expect(bundle.macros.map((macro) => macro.id)).toEqual(
      expect.arrayContaining(["pair-paren", "pair-bracket", "pair-brace"]),
    );
    expect(validateProject(bundle).filter((issue) => issue.message.includes("不存在的宏"))).toEqual([]);

    const yaml = YAML.parse(compileBundle(bundle, bundle.devices[0].id));
    const keyboard = yaml.preset_keyboards[embedded.id];
    expect(keyboard.name).toBe("26 键 · Jacques");
    expect(keyboard.keys.some((key: { label?: string }) => key.label === "?123")).toBe(true);
    expect(keyboard.keys.some((key: { label?: string }) => key.label === "↵")).toBe(true);
  });

  it("repairs missing built-in macro dependencies while normalizing old data", () => {
    const bundle = blankBundle();
    const embedded = embedLayout(bundle, preset);
    bundle.defaultLayoutId = embedded.id;
    bundle.macros = bundle.macros.filter((macro) => macro.id !== "pair-paren");

    const normalized = normalizeBundle(bundle);
    expect(normalized.macros.some((macro) => macro.id === "pair-paren")).toBe(true);
    expect(validateProject(normalized).filter((issue) => issue.message.includes("不存在的宏"))).toEqual([]);
  });
});
