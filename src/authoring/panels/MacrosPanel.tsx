import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { macroId } from "../actionModel";
import { macroToken } from "../compiler";
import { KEYCODES } from "../catalogs";
import type { MacroPreset, PresetLibraries, ProjectBundle } from "../types";
import { cloneMacro, DIRECT_KEY_BEHAVIORS, newMacro } from "../utils";

type Props = {
  project: ProjectBundle;
  libs: PresetLibraries;
  mutate: (fn: (draft: ProjectBundle) => void) => void;
  setMessage: (message: string) => void;
};

export function MacrosPanel({ project, libs, mutate, setMessage }: Props) {
  const [selectedId, setSelectedId] = useState(libs.macros[0]?.id ?? "");
  const macro = libs.macros.find((item) => item.id === selectedId) ?? libs.macros[0];
  const included = macro ? project.macros.some((item) => item.id === macro.id) : false;
  const outputKey = macro ? macro.token ?? macroId(macro.id) : "";

  const edit = (fn: (macro: MacroPreset) => void) => {
    if (!macro || macro.builtin) return;
    mutate((draft) => {
      const target = draft.macros.find((item) => item.id === macro.id);
      if (target) fn(target);
    });
  };

  const clearReferences = (draft: ProjectBundle, id: string) => {
    for (const layout of draft.layouts) {
      for (const row of layout.rows) for (const key of row.keys) {
        for (const behavior of DIRECT_KEY_BEHAVIORS) {
          const action = key[behavior];
          if (action?.kind === "macro" && action.id === id) delete key[behavior];
        }
        if (key.long_press?.mode === "action" && key.long_press.action.kind === "macro" && key.long_press.action.id === id) {
          delete key.long_press;
        }
        if (key.long_press?.mode === "popup") {
          const items = key.long_press.items.filter(
            (item) => !(item.kind === "macro" && item.id === id),
          );
          if (items.length > 0) key.long_press = { mode: "popup", items };
          else delete key.long_press;
        }
      }
    }
  };

  const toggleInclude = () => {
    if (!macro) return;
    mutate((draft) => {
      if (included) {
        draft.macros = draft.macros.filter((item) => item.id !== macro.id);
        clearReferences(draft, macro.id);
      } else {
        draft.macros = [...draft.macros.filter((item) => item.id !== macro.id), structuredClone(macro)];
      }
    });
  };

  const duplicate = () => {
    if (!macro) return;
    const clone = cloneMacro(macro, `${macro.name} 副本`);
    mutate((draft) => {
      draft.macros = [...draft.macros.filter((item) => item.id !== clone.id), clone];
    });
    setSelectedId(clone.id);
    setMessage(`已复制宏：${clone.name}`);
  };

  const create = () => {
    const created = newMacro(`新宏 ${project.macros.length + 1}`);
    mutate((draft) => {
      draft.macros = [...draft.macros, created];
    });
    setSelectedId(created.id);
    setMessage("已新建宏");
  };

  const remove = () => {
    if (!macro || macro.builtin) return;
    mutate((draft) => {
      draft.macros = draft.macros.filter((item) => item.id !== macro.id);
      clearReferences(draft, macro.id);
    });
    setSelectedId(libs.macros[0]?.id ?? "");
    setMessage("已删除宏");
  };

  return (
    <div className="grid h-full min-h-0 grid-cols-[260px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col border-r border-border">
        <div className="flex items-center gap-stack border-b border-border px-3 py-2">
          <span className="text-xs font-semibold">Macros</span>
          <Badge variant="muted">{libs.macros.length}</Badge>
          <Button size="sm" variant="outline" className="ml-auto h-control-sm" onClick={create}><Plus />New</Button>
        </div>
        <div className="min-h-0 flex-1 space-y-1 overflow-auto p-2">
          {libs.macros.map((item) => {
            const used = project.macros.some((macro) => macro.id === item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={`flex w-full items-center gap-1 rounded border px-2 py-1.5 text-left text-caption ${selectedId === item.id ? "border-primary bg-primary/10" : "border-transparent hover:bg-surface-hover active:bg-surface-active"}`}
                onClick={() => setSelectedId(item.id)}
              >
                <span className="min-w-0 flex-1 truncate" title={item.id}>{item.name}</span>
                {used ? <span className="size-1.5 rounded-full bg-success" title="included" /> : null}
                <Badge variant="muted">{item.builtin ? "builtin" : "custom"}</Badge>
              </button>
            );
          })}
        </div>
      </aside>

      <main className="min-h-0 overflow-auto p-section">
        {macro ? (
          <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-stack">
              <span className="text-sm font-semibold">{macro.name}</span>
              <Badge variant={macro.builtin ? "muted" : "success"}>{macro.builtin ? "builtin · read-only" : "custom"}</Badge>
              <code className="rounded bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">{macroToken(macro) || "∅"}</code>
              <div className="ml-auto flex items-center gap-1">
                <Button size="sm" variant={included ? "secondary" : "outline"} onClick={toggleInclude}>{included ? "Included" : "Include"}</Button>
                <Button size="sm" variant="outline" onClick={duplicate}><Copy />Duplicate</Button>
                <Button size="sm" variant="outline" className="text-destructive" disabled={macro.builtin || !included} onClick={remove}><Trash2 />Delete</Button>
              </div>
            </div>

            <section className="rounded-xl border border-border bg-card p-panel">
              <h3 className="mb-2 text-xs font-semibold">Macro meta</h3>
              <div className="grid grid-cols-2 gap-stack">
                <Field label="Name"><Input value={macro.name} disabled={macro.builtin} onChange={(event) => edit((draft) => { draft.name = event.target.value; })} /></Field>
                <Field label="ID"><Input value={macro.id} disabled title="ID 稳定，不在此处修改" /></Field>
              </div>
              <p className="mt-2 text-2xs text-muted-foreground">宏编译为 preset_keys.text；text 后接 <code>{"{Left}"}</code> 表示移动光标。内置宏只读，复制后可改。</p>
            </section>

            <section className="rounded-xl border border-border bg-card p-panel">
              <div className="mb-2 flex items-center gap-stack">
                <h3 className="text-xs font-semibold">Steps</h3>
                <span className="text-3xs text-muted-foreground">按顺序编译</span>
                <div className="ml-auto flex gap-1">
                  <Button size="sm" variant="outline" className="h-control-sm" disabled={macro.builtin} onClick={() => edit((draft) => { draft.steps.push({ type: "text", value: "" }); })}><Plus />Text</Button>
                  <Button size="sm" variant="outline" className="h-control-sm" disabled={macro.builtin} onClick={() => edit((draft) => { draft.steps.push({ type: "key", value: "Left" }); })}><Plus />Key</Button>
                </div>
              </div>
              <div className="space-y-1">
                {macro.steps.map((step, index, steps) => (
                  <div key={index} className="flex items-center gap-1 rounded border border-border bg-muted/20 px-2 py-1">
                    <span className="w-8 text-3xs text-muted-foreground">#{index + 1}</span>
                    <Select className="h-control-sm w-20" value={step.type} disabled={macro.builtin} onChange={(event) => edit((draft) => { draft.steps[index] = { type: event.target.value as "text" | "key", value: "" }; })}>
                      <option value="text">text</option>
                      <option value="key">key</option>
                    </Select>
                    {step.type === "key" ? (
                      <Select className="h-control-sm" value={step.value} disabled={macro.builtin} onChange={(event) => edit((draft) => { draft.steps[index] = { type: "key", value: event.target.value }; })}>
                        <option value="">Select keycode…</option>
                        {KEYCODES.map((group) => <optgroup key={group.id} label={group.label}>{group.items.map((item) => <option key={item} value={item}>{item}</option>)}</optgroup>)}
                      </Select>
                    ) : (
                      <Input className="h-control-sm" value={step.value} disabled={macro.builtin} placeholder="要上屏的文本" onChange={(event) => edit((draft) => { draft.steps[index] = { type: "text", value: event.target.value }; })} />
                    )}
                    <Button size="sm" variant="ghost" className="h-control-sm px-1" disabled={macro.builtin || index === 0} onClick={() => edit((draft) => {
                      [draft.steps[index - 1], draft.steps[index]] = [draft.steps[index], draft.steps[index - 1]];
                    })}><ArrowUp /></Button>
                    <Button size="sm" variant="ghost" className="h-control-sm px-1" disabled={macro.builtin || index === steps.length - 1} onClick={() => edit((draft) => {
                      [draft.steps[index + 1], draft.steps[index]] = [draft.steps[index], draft.steps[index + 1]];
                    })}><ArrowDown /></Button>
                    <Button size="sm" variant="ghost" className="h-control-sm px-1 text-destructive" disabled={macro.builtin} onClick={() => edit((draft) => { draft.steps.splice(index, 1); })}>×</Button>
                  </div>
                ))}
                {macro.steps.length === 0 ? <p className="text-2xs text-muted-foreground">没有步骤。</p> : null}
              </div>
            </section>

            <section className="rounded-xl border border-border bg-card p-panel">
              <h3 className="mb-2 text-xs font-semibold">Compiled preset key</h3>
              <pre className="overflow-auto rounded bg-muted/30 p-2 text-2xs">{`preset_keys:\n  ${outputKey}:\n    text: ${JSON.stringify(macroToken(macro))}`}</pre>
            </section>
          </div>
        ) : <p className="text-xs text-muted-foreground">没有宏。</p>}
      </main>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><Label>{label}</Label>{children}</div>;
}
