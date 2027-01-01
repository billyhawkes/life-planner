import { Schema } from "effect";
import type { ReferenceRequest } from "./reference";
import { Select } from "effect/ui/kit";
import { DateInput } from "@krak-stack/registry/date-input/html";
import { TimeInput } from "@krak-stack/registry/time-input/html";
import { Button } from "@/components/effectcn/button";
import { SelectIcon, SelectItem, SelectItemIndicator, SelectItemText, SelectLabel, SelectPopup, SelectPositioner, SelectTrigger, SelectValue } from "@/components/effectcn/select";
import { Html } from "effect/ui/html";
import { type View } from "effect/ui";
import { Status } from "@/lib/status";
import { type Task } from "@/services/tasks/schema";
import type { TimelineData } from "@/services/timeline/schema";
import type { Editor } from "@/lib/editor";
import { StatusSelect } from "@/components/status-select";


export type FieldSpec = {
  name: string;
  title: string;
  type?: string;
  choices?: readonly (readonly [string, string])[];
  limit?: number;
};
export const field = (
  name: string,
  title: string,
  type = "text",
  limit?: number,
): FieldSpec => ({
  name,
  title,
  type,
  ...(limit === undefined ? {} : { limit }),
});
export const select = (
  name: string,
  title: string,
  choices: FieldSpec["choices"],
): FieldSpec => ({ name, title, ...(choices ? { choices } : {}) });

export type EditorFormProps<Msg> = {
  editor: Editor & { kind: Exclude<Editor["kind"], "note"> };
  scope?: string;
  projectPage?: boolean;
  nameActions?: View.Content<Msg> | undefined;
  projects: typeof TimelineData.Type.projects;
  tasks: readonly Task[];
  timeZone: string;
  busy: boolean;
  error: string;
  projectSettingsOpen: boolean;
  toggleProjectSettings: (open: boolean) => Msg;
  openMenu: string | null;
  menuOpened: (key: string) => Msg;
  menuClosed: (key: string) => Msg;
  changeField: (name: string, value: string) => Msg;
  requestReference?: (request: ReferenceRequest) => Msg;
  allowTaskCreation?: boolean;
  submit: (fields: Record<string, string>) => Msg;
  requestDelete: Msg | undefined;
  saveFeedback?: View.Content<Msg> | undefined;
};

export type EditorFieldProps<Msg> = Pick<EditorFormProps<Msg>,
  "editor" | "scope" | "projects" | "timeZone" | "busy" | "openMenu" | "menuOpened" | "menuClosed" | "changeField"
>;

export const editorSelect = <Msg>(
  h: Html.H<Msg>,
  props: EditorFieldProps<Msg>,
  { name, title, choices }: FieldSpec,
  choiceIcon?: (value: string) => View.Content<Msg> | undefined,
  badge = false,
) => {
  const items = (choices ?? []).map(([value, label]) => ({ value, label }));
  const menuKey = `${props.scope ?? "editor"}-${name}`;
  const selected = items.find(({ value }) => value === props.editor.fields[name])?.value ??
    items[0]?.value ?? null;
  return Select(h, {
    key: name,
    props: {
      name,
      items,
      value: selected,
      open: props.openMenu === menuKey,
      disabled: props.busy || items.length === 0,
      placeholder: "No options",
      alignItemWithTrigger: false,
    },
    onEmit: {
      RequestedOpen: () => props.menuOpened(menuKey),
      RequestedClose: () => props.menuClosed(menuKey),
      Picked: ({ value }) =>
        typeof value === "string" ? props.changeField(name, value) : undefined,
      Settled: () => undefined,
    },
    view: (select) =>
      h.div.class(badge && "min-w-0 max-w-full").children(
        SelectLabel(h, select, { class: badge ? "sr-only" : undefined }).children(title),
        SelectTrigger(h, select, {
          size: badge ? "sm" : "default",
          class: badge
            ? "max-w-full min-w-0 rounded-md bg-muted/50 shadow-none"
            : "w-full min-w-0",
        }).children(
          selected !== null && choiceIcon?.(selected),
          SelectValue(h, select, { class: choiceIcon ? "flex-1 text-start" : undefined }),
          SelectIcon(h, select),
        ),
        SelectPositioner(h, select)?.children(
          SelectPopup(h, select).children(items.map(({ value, label }) =>
            SelectItem(h, select, { value }).children(
              choiceIcon?.(value),
              SelectItemText(h, select).children(label),
              SelectItemIndicator(h, select, { value }),
            ),
          )),
        ),
      ),
  });
};

export const editorStatusSelect = <Msg>(h: Html.H<Msg>, props: EditorFieldProps<Msg>, compact: boolean) => {
  const status = props.editor.fields.status;
  const key = `${props.scope ?? "editor"}-status`;
  return StatusSelect(h, {
    key,
    status: Schema.is(Status)(status) ? status : "todo",
    compact,
    open: props.openMenu === key,
    disabled: props.busy,
    changeOpen: (open) => open ? props.menuOpened(key) : props.menuClosed(key),
    changeStatus: (value) => props.changeField("status", value),
  });
};

export const editorDateTime = <Msg>(
  h: Html.H<Msg>,
  props: EditorFieldProps<Msg>,
  { name, title }: FieldSpec,
) => {
  const value = props.editor.fields[name] ?? "";
  const [date = "", time = ""] = value.split("T");
  const optionalEnd = name === "endTime";
  const change = (date: string, time: string) =>
    props.changeField(name, date || time ? `${date}T${time}` : "");
  const inputProps = {
    className: "min-w-0 grid-cols-1 gap-1.5",
    clearable: false,
    disabled: props.busy,
    required: !optionalEnd || value !== "",
  };

  return h.fieldset.class("grid min-w-0 grid-cols-1 items-start gap-2 sm:grid-cols-2").children(
    h.legend.class("sr-only").children(title),
    h.input.attrs({ type: "hidden", name }).value(value),
    DateInput(h, {
      key: name,
      props: { ...inputProps, value: date, label: `${title} date`, timeZone: props.timeZone },
      onEmit: { ValueChanged: ({ value }) => change(value, time) },
    }),
    TimeInput(h, {
      key: name,
      props: {
        ...inputProps,
        value: time,
        label: `${title} time`,
        // Restore the native time control's alignment; the shared Input uses display: block.
        inputClassName: "inline-flex items-center",
      },
      onEmit: { ValueChanged: ({ value }) => change(date, value) },
    }),
    optionalEnd && h.div.class("flex flex-wrap items-center justify-between gap-2 sm:col-span-2").children(
      h.p.class("text-xs text-muted-foreground").children("Leave the end blank if the block is still running."),
      value !== "" && Button(h, {
        variant: "ghost",
        size: "sm",
        props: { type: "button", disabled: props.busy },
        onPress: props.changeField(name, ""),
      }).children("Clear end"),
    ),
  );
};
