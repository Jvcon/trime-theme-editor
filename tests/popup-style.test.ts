import { describe, expect, it } from "vitest";
import { templateBundle } from "../src/authoring/compiler";
import { popupStyleColors } from "../src/authoring/utils";

describe("popup theme colours", () => {
  it("uses the compiled popup surface and default pressed key colours", () => {
    const project = templateBundle();
    const card = project.theme[project.variant] ?? project.theme.light;
    expect(popupStyleColors(card, project.keyStyles)).toEqual({
      background: card.tokens.surface,
      text: card.tokens.text,
      hilitedBackground: card.tokens.primary,
      hilitedText: card.tokens.onPrimary,
    });
  });

  it("follows the default style's pressed tokens", () => {
    const project = templateBundle();
    const card = project.theme[project.variant] ?? project.theme.light;
    project.keyStyles.default = {
      ...project.keyStyles.default,
      pressed: { background: "surfaceAlt", text: "textMuted" },
    };
    expect(popupStyleColors(card, project.keyStyles)).toMatchObject({
      hilitedBackground: card.tokens.surfaceAlt,
      hilitedText: card.tokens.textMuted,
    });
  });

  it("ignores the triggering key's style, as Trime does", () => {
    const project = templateBundle();
    const card = project.theme[project.variant] ?? project.theme.light;
    const before = popupStyleColors(card, project.keyStyles);
    project.keyStyles.modifier = {
      ...project.keyStyles.modifier,
      background: "primary",
      text: "onPrimary",
      pressed: { background: "accent", text: "onPrimary" },
    };
    expect(popupStyleColors(card, project.keyStyles)).toEqual(before);
  });
});
