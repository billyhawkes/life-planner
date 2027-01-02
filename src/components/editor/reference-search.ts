import { Effect } from "effect";
import type { Reference } from "@/lib/description";
import { TaskQuery } from "@/services/tasks/client";
import { ProjectQuery } from "@/services/projects/client";
import { NoteQuery } from "@/services/notes/client";
import type { ReferenceSearch } from "./extensions/reference-suggestion";

export const searchReferences = Effect.fnUntraced(function* (query: string) {
  const [tasks, projects, notes] = yield* Effect.all([
    TaskQuery.get({}).pipe(Effect.option),
    ProjectQuery.get({}).pipe(Effect.option),
    NoteQuery.get({}).pipe(Effect.option),
  ], { concurrency: "unbounded" });
  const term = query.toLowerCase();
  const items: Reference[] = [];
  const collect = (kind: Reference["kind"], rows: readonly ({ id: string; name: string } | { id: string; title: string })[]) => {
    let count = 0;
    for (const row of rows) {
      const label = "title" in row ? row.title : row.name;
      if (!label.toLowerCase().includes(term)) continue;
      items.push({ kind, id: row.id, label });
      if (++count === 5) break;
    }
  };
  if (tasks._tag === "Some") collect("task", tasks.value);
  if (projects._tag === "Some") collect("project", projects.value);
  if (notes._tag === "Some") collect("note", notes.value);
  if (!items.length && [tasks, projects, notes].some((result) => result._tag === "None"))
    return yield* Effect.fail("Could not load references.");
  return items;
});

// Bind Tiptap's callback to the query cache of the mounted planner.
export type ReferenceServices = Effect.Services<ReturnType<typeof searchReferences>>;
const searches = new WeakMap<Element, ReferenceSearch>();
export const bindReferenceSearch = Effect.fnUntraced(function* (fields: HTMLElement) {
  const run = Effect.runPromiseWith(yield* Effect.context<ReferenceServices>());
  searches.set(fields, ({ query, signal }) => run(searchReferences(query), { signal }));
  yield* Effect.addFinalizer(() => Effect.sync(() => searches.delete(fields)));
});

export const search: ReferenceSearch = (props) => {
  const fields = props.editor.view.dom.closest("[data-description-fields]");
  return fields ? searches.get(fields)?.(props) ?? [] : [];
};
