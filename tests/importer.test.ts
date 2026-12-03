import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { compileBundle } from "../src/authoring/compiler";
import { importTrimeYaml } from "../src/authoring/importer";

const SOURCE = `
name: Imported Theme
author: Tester
config_version: "3.0"
preset_color_schemes:
  light:
    back_color: 0xFFF8F8F2
    text_color: 0xFF282A36
    key_back_color: 0xFFFFFFFF
  dark:
    back_color: 0xFF282A36
    text_color: 0xFFF8F8F2
    key_back_color: 0xFF44475A
preset_keyboards:
  default:
    name: Test Keyboard
    keys:
      - { click: a, width: 50, label: A }
      - { click: b, width: 50, label: B }
preset_keys:
  macro_hello:
    text: hello
    label: Hello
`;

describe("importTrimeYaml", () => {
  it("returns a v4 bundle with embedded presets", () => {
    const { project } = importTrimeYaml(SOURCE, "trime.yaml");
    expect(project.format).toBe("trime-theme-bundle");
    expect(project.schemaVersion).toBe(7);
    expect(project.theme.light.id).toContain("imported-card");
    expect(project.theme.dark.id).toContain("imported-card");
    expect(project.theme.light.builtin).toBe(false);
    expect(project.theme.dark.builtin).toBe(false);
    expect(project.layouts.map((layout) => layout.id)).toContain(project.defaultLayoutId);
    expect(project.macros.map((macro) => macro.id)).toContain("macro_hello");
  });

  it("compiles the imported bundle without built-in presets", () => {
    const { project } = importTrimeYaml(SOURCE, "trime.yaml");
    const yaml = compileBundle(project);
    expect(yaml).toContain("name: Imported Theme");
    expect(yaml).toContain("macro_hello");
    expect(yaml).toContain("preset_keyboards:");
  });

  it("maps Keyboard_default to the device-resolved main target", () => {
    const source = `
name: Main target
preset_keyboards:
  default:
    keys:
      - { click: Keyboard_default, width: 100, label: 返回 }
`;
    const { project } = importTrimeYaml(source, "main.yaml");
    const key = project.layouts[0]?.rows[0]?.keys[0];
    expect(key?.click).toEqual({ kind: "page", id: "main" });
  });

  it("imports width-only keys as placeholders", () => {
    const source = `
name: Spacer Theme
preset_keyboards:
  default:
    keys:
      - { click: a, width: 50, label: A }
      - { width: 50 }
`;
    const { project } = importTrimeYaml(source, "spacer.yaml");
    const layout = project.layouts.find((item) => item.id === project.defaultLayoutId);
    const slots = layout?.rows.flatMap((row) => row.keys) ?? [];
    expect(slots[1]).toEqual({ kind: "placeholder", width: 50 });
  });

  it("merges long_click and popup into one long_press, keeping popup", () => {
    const source = `
name: Long press Theme
preset_keyboards:
  default:
    keys:
      - { click: a, width: 100, label: A, long_click: b, popup: [x, y] }
`;
    const { project, warnings } = importTrimeYaml(source, "long-press.yaml");
    const key = project.layouts[0]?.rows[0]?.keys[0];
    expect(key?.long_press).toEqual({
      mode: "popup",
      items: [{ kind: "text", value: "x" }, { kind: "text", value: "y" }],
    });
    expect(key).not.toHaveProperty("long_click");
    expect(key).not.toHaveProperty("popup");
    expect(warnings.some((message) => message.includes("long_click 已丢弃"))).toBe(true);
  });

  it("maps popup macro and keycode tokens to actions and keeps plain text", () => {
    const source = `
name: Popup Macro Theme
preset_keys:
  my_macro:
    text: abc
preset_keyboards:
  default:
    keys:
      - { click: a, width: 100, popup: [my_macro, BackSpace, 你好] }
`;
    const { project } = importTrimeYaml(source, "popup-macro.yaml");
    const key = project.layouts[0]?.rows[0]?.keys[0];
    expect(key?.long_press).toEqual({
      mode: "popup",
      items: [
        { kind: "macro", id: "my_macro" },
        { kind: "token", value: "BackSpace", source: "keycode" },
        { kind: "text", value: "你好" },
      ],
    });
    const yaml = YAML.parse(compileBundle(project)) as {
      preset_keyboards: Record<string, { keys: Array<Record<string, unknown>> }>;
    };
    const compiled = yaml.preset_keyboards[project.defaultLayoutId!].keys[0];
    expect(compiled.popup).toEqual(["my_macro", "BackSpace", "你好"]);
  });
});
