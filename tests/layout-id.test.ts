import { describe, expect, it } from "vitest";
import { templateBundle } from "../src/authoring/compiler";
import { cloneLayout, newLayout, normalizeBundle } from "../src/authoring/utils";

const SHORT_ID = /^[a-z][a-z0-9]{7}$/;

describe("layout ids", () => {
  it("allocates short random ids for new and duplicated layouts", () => {
    const taken = ["qwerty26", "layout-1"];
    const blank = newLayout("Blank", taken);
    expect(blank.id).toMatch(SHORT_ID);
    expect(taken).not.toContain(blank.id);

    const source = templateBundle().layouts[0];
    const clone = cloneLayout(source, "Copy", [...taken, blank.id]);
    expect(clone.id).toMatch(SHORT_ID);
    expect(clone.id).not.toBe(source.id);
    expect(clone.id).not.toBe(blank.id);

    const ids = new Set(Array.from({ length: 20 }, () => newLayout("Blank").id));
    expect(ids.size).toBe(20);
  });

  it("repairs legacy prefixed and counter-based ids", () => {
    const bundle = templateBundle();
    const source = bundle.layouts.find((layout) => layout.id === "qwerty26");
    if (!source) throw new Error("missing qwerty26");

    const main = structuredClone(source);
    main.id = "custom-qwerty26-1700000000000";
    main.name = "Custom main";
    main.sourcePresetId = "qwerty26";
    main.rows[0].keys[0].click = { kind: "page", id: "custom-number-1700000000002" };
    const variant = structuredClone(source);
    variant.id = "layout-1";
    variant.name = "Custom landscape";
    delete variant.sourcePresetId;
    main.landscapeId = variant.id;

    const page = structuredClone(source);
    page.id = "custom-number-1700000000002";
    page.name = "Custom page";
    page.rows[0].keys[0].click = { kind: "page", id: main.id };

    bundle.layouts = [main, page, variant];
    bundle.layoutGroupIds = [main.id, page.id];
    bundle.defaultLayoutId = main.id;
    bundle.devices = [{ id: "phone", kind: "phone", orientation: "portrait", layoutId: main.id }];
    bundle.schemaBindings = [{ schemaId: "luna_pinyin", layoutId: page.id }];

    const normalized = normalizeBundle(bundle);
    const [mainId, pageId, variantId] = normalized.layouts.map((layout) => layout.id);
    expect(mainId).toMatch(SHORT_ID);
    expect(pageId).toMatch(SHORT_ID);
    expect(variantId).toMatch(SHORT_ID);
    expect(new Set([mainId, pageId, variantId]).size).toBe(3);
    expect(normalized.layoutGroupIds).toEqual([mainId, pageId]);
    expect(normalized.defaultLayoutId).toBe(mainId);
    expect(normalized.layouts.find((layout) => layout.id === mainId)?.landscapeId).toBe(variantId);
    expect(normalized.layouts.find((layout) => layout.id === mainId)?.sourcePresetId).toBe("qwerty26");
    expect(normalized.layouts.find((layout) => layout.id === mainId)?.rows[0].keys[0].click)
      .toEqual({ kind: "page", id: pageId });
    expect(normalized.devices[0].layoutId).toBe(mainId);
    expect(normalized.schemaBindings[0].layoutId).toBe(pageId);

    const roundTripped = normalizeBundle(JSON.parse(JSON.stringify(normalized)));
    expect(roundTripped.layouts.map((layout) => layout.id)).toEqual([mainId, pageId, variantId]);
    expect(roundTripped.layoutGroupIds).toEqual([mainId, pageId]);
    expect(roundTripped.defaultLayoutId).toBe(mainId);
  });
});
