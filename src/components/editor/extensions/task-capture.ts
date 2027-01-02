import { Extension, type Command } from "@tiptap/core";
import { ListPlus } from "@krak-stack/registry/lucide-effect";
import type { EditorState } from "@tiptap/pm/state";
import { referenceNodeName } from "@/lib/description";

export const taskText = ({ doc, selection }: EditorState) => {
  const { empty, from, to, $from } = selection;
  return doc.textBetween(empty ? $from.start() : from, empty ? $from.end() : to, " ",
    (node) => node.type.name === referenceNodeName ? node.attrs.label : " ")
    .replace(/\s+/g, " ").trim();
};

const captureTask: Command = ({ state, view, dispatch }) => {
  const text = taskText(state);
  if (!text || !view.editable || view.composing || state.selection.$from.parent.type.spec.code) return false;
  if (dispatch) view.dom.dispatchEvent(new CustomEvent("planner-reference", { bubbles: true, detail: text }));
  return true;
};

export const taskButton = {
  id: "createTask", label: "New task from text", icon: ListPlus, command: captureTask,
};

export const TaskCaptureExtension = Extension.create({
  name: "plannerTaskCapture",
  priority: 110,
  addKeyboardShortcuts() {
    const capture = () => this.editor.commands.command(captureTask);
    return { "Ctrl-Shift-Enter": capture, "Meta-Shift-Enter": capture };
  },
});
