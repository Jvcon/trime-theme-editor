import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AuthoringApp } from "../src/authoring/AuthoringApp";
import { ImportDialog } from "../src/authoring/ImportDialog";
import { blankBundle, templateBundle } from "../src/authoring/compiler";
import { ActionField } from "../src/authoring/components/ActionField";
import { AdvancedDrawer } from "../src/authoring/components/AdvancedDrawer";
import { KeyboardPreview } from "../src/authoring/components/KeyboardPreview";
import { PreviewRail } from "../src/authoring/components/PreviewRail";
import { ProjectDrawer } from "../src/authoring/components/ProjectDrawer";
import { DevicesPanel } from "../src/authoring/panels/DevicesPanel";
import { ExportPanel } from "../src/authoring/panels/ExportPanel";
import { LayoutsPanel } from "../src/authoring/panels/LayoutsPanel";
import { ThemesPanel } from "../src/authoring/panels/ThemesPanel";
import { groupLayouts, isPlaceholder, libraries } from "../src/authoring/utils";

const noop = vi.fn();

describe("AuthoringApp", () => {
  it("renders the blank v4 bundle without touching IndexedDB", () => {
    const html = renderToStaticMarkup(<AuthoringApp />);
    expect(html).toContain("Trime Theme Editor");
    expect(html).toContain("项目信息");
    expect(html).toContain("色卡");
    expect(html).toContain("预览");
    for (const label of ["主题", "布局", "界面", "设备", "检查与导出"]) expect(html).toContain(label);
    expect(html).toContain("可选");
    expect(html).not.toContain("Basic");
  });

  it("renders the theme step with independent light and dark scheme pickers", () => {
    const project = templateBundle();
    const html = renderToStaticMarkup(
      <ThemesPanel
        project={project}
        libs={libraries(project)}
        mutate={noop}
        setMessage={noop}
      />,
    );
    expect(html).toContain("浅色方案");
    expect(html).toContain("深色方案");
    expect(html).toContain("Alucard");
    expect(html).toContain("Dracula");
    expect(html).not.toContain("内置");
    expect(html).toContain("修改任意颜色时会自动复制为自定义方案");
    expect(html).toContain("浅色 · Alucard");
    expect(html).toContain("深色 · Dracula");
    expect(html).toContain("切换后同步右侧预览");
  });

  it("keeps key styles in one panel and drops the card-level state section", () => {
    const project = templateBundle();
    const html = renderToStaticMarkup(
      <ThemesPanel
        project={project}
        libs={libraries(project)}
        mutate={noop}
        setMessage={noop}
      />,
    );
    expect(html).toContain("键样式");
    expect(html).toContain("收起仅引用，点编辑才修改");
    expect(html).toContain("关闭/禁用");
    expect(html).not.toContain("状态覆盖");
    expect(html).not.toContain("pressed / disabled");
  });

  it("edits placeholders as width-only slots", () => {
    const project = templateBundle();
    const layout = project.layouts[0];
    let position: { row: number; key: number } | undefined;
    layout.rows.forEach((row, rowIndex) => {
      row.keys.forEach((key, keyIndex) => {
        if (!position && isPlaceholder(key)) position = { row: rowIndex, key: keyIndex };
      });
    });
    if (!position) throw new Error("default layout has no placeholder");
    const render = (rightTab: string) => renderToStaticMarkup(
      <LayoutsPanel
        project={project}
        libs={libraries(project)}
        activeLayoutId={layout.id}
        setActiveLayoutId={noop}
        mutate={noop}
        editLayout={noop}
        setMessage={noop}
        selected={position}
        onSelectKey={noop}
        popup={null}
        onPopupKey={noop}
        rightTab={rightTab}
        setRightTab={noop}
        onMoveKey={noop}
      />,
    );
    const keyHtml = render("key");
    expect(keyHtml).toContain("只占宽度，不渲染按键");
    expect(keyHtml).not.toContain("Label symbol");
    const pageHtml = render("page");
    expect(pageHtml).toContain("Row editor");
    expect(pageHtml).toContain("Add placeholder");
    expect(pageHtml).toContain(">布局</button>");
    expect(pageHtml).toContain(">键</button>");
    expect(pageHtml).not.toContain(">行为</button>");
    expect(pageHtml).not.toContain(">样式</button>");
  });

  it("renders gesture popup candidates as a matrix", () => {
    const project = templateBundle();
    const layout = project.layouts[0];
    let position: { row: number; key: number } | undefined;
    layout.rows.forEach((row, rowIndex) => {
      row.keys.forEach((key, keyIndex) => {
        if (!position && key.long_press?.mode === "popup") position = { row: rowIndex, key: keyIndex };
      });
    });
    if (!position) throw new Error("default layout has no popup key");
    const html = renderToStaticMarkup(
      <KeyboardPreview
        project={project}
        libs={libraries(project)}
        layout={layout}
        metrics={project.metrics ?? {}}
        orientation="portrait"
        interactive
        popup={position}
        onSelect={noop}
        onPopup={noop}
        onClosePopup={noop}
      />,
    );
    expect(html).toContain("Popup candidates");
    expect(html).toContain("grid-template-columns");
    expect(html).toContain('data-popup-index="0"');
  });

  it("offers theme card colours for key colour overrides", () => {
    const project = templateBundle();
    const layout = project.layouts[0];
    const html = renderToStaticMarkup(
      <LayoutsPanel
        project={project}
        libs={libraries(project)}
        activeLayoutId={layout.id}
        setActiveLayoutId={noop}
        mutate={noop}
        editLayout={noop}
        setMessage={noop}
        selected={{ row: 0, key: 0 }}
        onSelectKey={noop}
        popup={null}
        onPopupKey={noop}
        rightTab="key"
        setRightTab={noop}
        onMoveKey={noop}
      />,
    );
    expect(html).toContain("Key color overrides");
    expect(html).toContain("surface · 0xFF44475A");
    expect(html).toContain("pressed.surface · 0xFFBD93F9");
    expect(html).toContain("宽度权重");
    expect(html).toContain("10 = 1 个标准键");
  });

  it("offers only project pages as Page action targets", () => {
    const project = templateBundle();
    const html = renderToStaticMarkup(
      <ActionField
        action={{ kind: "page", id: "number" }}
        libs={libraries(project)}
        pageTargets={groupLayouts(project)}
        onChange={noop}
      />,
    );
    expect(html).toContain("默认布局（按设备解析）");
    expect(html).toContain("数字");
    expect(html).not.toContain("18 键");
  });

  it("renders the empty layout group state without inventing a layout", () => {
    const project = blankBundle();
    const html = renderToStaticMarkup(
      <LayoutsPanel
        project={project}
        libs={libraries(project)}
        activeLayoutId=""
        setActiveLayoutId={noop}
        mutate={noop}
        editLayout={noop}
        setMessage={noop}
        selected={undefined}
        onSelectKey={noop}
        popup={null}
        onPopupKey={noop}
        rightTab="page"
        setRightTab={noop}
        onMoveKey={noop}
      />,
    );
    expect(html).toContain("还没有布局");
    expect(html).toContain("添加内置布局");
    expect(html).toContain("新建空白布局");
  });

  it("shows an unbound device when the project has no layouts", () => {
    const project = blankBundle();
    const html = renderToStaticMarkup(
      <DevicesPanel
        project={project}
        libs={libraries(project)}
        mutate={noop}
        setMessage={noop}
        onOpenLayouts={noop}
        onFocusDevice={noop}
      />,
    );
    expect(html).toContain("还没有布局");
    expect(html).toContain("未绑定布局");
  });

  it("offers a light/dark switch inside the preview rail", () => {
    const project = templateBundle();
    const html = renderToStaticMarkup(
      <PreviewRail
        project={project}
        libs={libraries(project)}
        deviceId={project.devices[0]?.id ?? "phone"}
        onDeviceId={noop}
        orientation="portrait"
        onOrientation={noop}
        onVariant={noop}
        onCollapse={noop}
      />,
    );
    expect(html).toContain("预览");
    expect(html).toContain("浅色");
    expect(html).toContain("深色");
  });

  it("labels user-edited schemes as custom without showing a built-in badge", () => {
    const project = templateBundle();
    project.theme.light = {
      ...structuredClone(project.theme.light),
      id: "custom-light",
      name: "My Light",
      builtin: false,
    };
    const html = renderToStaticMarkup(
      <ThemesPanel
        project={project}
        libs={libraries(project)}
        mutate={noop}
        setMessage={noop}
      />,
    );
    expect(html).toContain("自定义");
    expect(html).toContain("My Light");
    expect(html).not.toContain("内置");
  });

  it("renders the device step with layout binding and adaptation modes", () => {
    const project = templateBundle();
    const html = renderToStaticMarkup(
      <DevicesPanel
        project={project}
        libs={libraries(project)}
        mutate={noop}
        setMessage={noop}
        onOpenLayouts={noop}
        onFocusDevice={noop}
      />,
    );
    expect(html).toContain("设备适配");
    expect(html).toContain("编译布局");
    expect(html).toContain("横屏推荐");
  });

  it("renders the project drawer and the advanced drawer", () => {
    const project = templateBundle();
    const drawer = renderToStaticMarkup(
      <ProjectDrawer
        open
        onClose={noop}
        project={project}
        projects={[project]}
        snapshots={[]}
        onSave={noop}
        onNew={noop}
        onOpen={noop}
        onDelete={noop}
        onImportBundle={noop}
        onImportYaml={noop}
        onExportBundle={noop}
        onSnapshot={noop}
        onRestoreSnapshot={noop}
        onDeleteSnapshot={noop}
        onExportSnapshot={noop}
        onExportSnapshotBundle={noop}
        onImportSnapshotBundle={noop}
        onOpenMacros={noop}
        onOpenAdvanced={noop}
      />,
    );
    expect(drawer).toContain("项目列表");
    expect(drawer).toContain("快照");

    const advanced = renderToStaticMarkup(
      <AdvancedDrawer
        open
        onClose={noop}
        project={project}
        libs={libraries(project)}
        mutate={noop}
        setMessage={noop}
      />,
    );
    expect(advanced).toContain("输入法绑定");
    expect(advanced).toContain("概要");
  });

  it("renders schema validation and drift comparison in the Export panel", () => {
    const project = templateBundle();
    const html = renderToStaticMarkup(<ExportPanel project={project} snapshots={[]} setMessage={noop} mutate={noop} />);
    expect(html).toContain("检查与导出");
    expect(html).toContain("schema 3.3.13");
    expect(html).toContain("宽度：精确小数");
    expect(html).toContain("宽度：整数（合计 100）");
    expect(html).toContain("更多工具 · 与现有 trime.yaml 对比");
    expect(html).toContain("Manifest");
  });

  it("renders the import report categories", () => {
    const source = `
name: Test
preset_color_schemes:
  light: { back_color: 0xFF000000 }
preset_keyboards:
  default:
    keys:
      - { click: a, width: 100 }
`;
    const html = renderToStaticMarkup(
      <ImportDialog source={source} fileName="trime.yaml" onApply={noop} onCancel={noop} />,
    );
    expect(html).toContain("Import trime.yaml");
    expect(html).toContain("Mapped");
    expect(html).toContain("Apply import");
  });
});
