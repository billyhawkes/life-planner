import { describe, expect, it } from "bun:test";
import { BunHttpServer, BunServices } from "@effect/platform-bun";
import { Clock, DateTime, Effect, Layer, Stream } from "effect";
import { Zip } from "effect/encoding";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { SqlClient } from "effect/sql";
import { applicationRoutes } from "@/app";
import { DatabaseTest } from "@/db";
import { pageRoutes } from "@/http";
import { Budgets } from "@/services/budgets";
import { Goals } from "@/services/goals";
import { Habits } from "@/services/habits";
import { Notes } from "@/services/notes";
import { Tasks } from "@/services/tasks";
import { Timeline } from "@/services/timeline";
import { adjacentDay } from "@/services/timeline/helpers";
import { Workouts } from "@/services/workouts";
import { localDay } from "@/lib/planner-date";

it("serves Workouts instead of the retired Stats and Menu pages", async () => {
  const web = HttpRouter.toWebHandler(
    pageRoutes(HttpServerResponse.text("Planner")),
    { disableLogger: true },
  );
  const request = (path: string) =>
    web.handler(new Request(`http://localhost${path}`));
  try {
    expect((await request("/workouts?activity=running&range=90")).status).toBe(200);
    expect((await request("/stats?activity=running&range=90")).status).toBe(404);
    expect((await request("/menu")).status).toBe(404);
  } finally {
    await web.dispose();
  }
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("Planner HTTP", () => {
  it("serves the client shell and saves planner data through the JSON API", async () => {
    await Effect.runPromise(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const tasks = yield* Tasks;
        const habits = yield* Habits;
        const notes = yield* Notes;
        const goals = yield* Goals;
        const timeline = yield* Timeline;
        const workouts = yield* Workouts;
        const budgets = yield* Budgets;
        const fixture = `http-${crypto.randomUUID()}`;
        yield* Effect.addFinalizer(() =>
          Effect.all([
            sql`DELETE FROM tasks WHERE title = ${fixture}`,
            sql`DELETE FROM habits WHERE name = ${fixture}`,
            sql`DELETE FROM notes WHERE name = ${fixture}`,
            sql`DELETE FROM time_blocks WHERE label_id IN (SELECT id FROM projects WHERE title = ${fixture})`
              .pipe(Effect.andThen(sql`DELETE FROM projects WHERE title = ${fixture}`)),
            sql`DELETE FROM workouts WHERE activity_type = ${fixture}`,
          ]).pipe(Effect.orDie),
        );
        const web = HttpRouter.toWebHandler(
          applicationRoutes.pipe(
            HttpRouter.provideRequest(
              Layer.mergeAll(
                Layer.succeed(SqlClient.SqlClient, sql),
                Layer.succeed(Tasks, tasks),
                Layer.succeed(Habits, habits),
                Layer.succeed(Notes, notes),
                Layer.succeed(Goals, goals),
                Layer.succeed(Timeline, timeline),
                Layer.succeed(Workouts, workouts),
                Layer.succeed(Budgets, budgets),
              ),
            ),
            Layer.provide(BunHttpServer.layerHttpServices),
            Layer.provideMerge(BunServices.layer),
          ),
          { disableLogger: true },
        );
        yield* Effect.addFinalizer(() => Effect.promise(web.dispose));
        const client = (path: string, init?: RequestInit) =>
          web.handler(new Request(`http://localhost${path}`, init));
        const request = (path: string, init?: RequestInit) =>
          Effect.promise(() => client(path, init));
        const json = (path: string, method: string, body: object) =>
          request(path, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });

        for (const route of [
          "/",
          "/day",
          "/week",
          "/calendar",
          "/notes",
          "/notes/new",
          "/notes/example",
          "/tasks",
          "/tasks/example/edit",
          "/workouts",
          "/projects",
          "/projects/focus",
        ]) {
          const page = yield* request(route);
          expect(page.status).toBe(200);
          const html = yield* Effect.promise(() => page.text());
          expect(html).toContain('id="planner-app"');
          expect(html).toContain('src="/planner-ui.js"');
          expect(html).toContain('href="/planner.css"');
        }
        for (const route of [
          "/timeline",
          "/menu",
          "/dialogs.js",
          "/charts.js",
          "/timeline.js",
          "/tasks/new",
        ]) {
          expect((yield* request(route)).status).toBe(404);
        }
        expect(
          (yield* request("/planner-ui.js")).headers.get("content-type"),
        ).toContain("text/javascript");
        const plannerStyles = yield* request("/planner.css");
        expect(plannerStyles.status).toBe(200);
        expect(plannerStyles.headers.get("content-type")).toContain("text/css");
        const css = yield* Effect.promise(() => plannerStyles.text());
        expect(css).toContain(".bg-sidebar");
        expect(css).toMatch(
          /height:calc\(var\(--timeline-hours\)\s*\*\s*2\.65rem\)/,
        );
        expect((yield* request("/manifest.webmanifest")).status).toBe(200);
        expect(
          (yield* request("/service-worker.js")).headers.get("cache-control"),
        ).toBe("no-cache");
        expect((yield* request("/api/health")).status).toBe(200);
        expect((yield* request("/api/docs")).status).toBe(200);

        const description = "# Agenda\n\n- Review priorities";
        expect((yield* json("/api/notes", "POST", { name: " ", description })).status).toBe(400);
        const createdNote = yield* json("/api/notes", "POST", { name: fixture, description });
        expect(createdNote.status).toBe(200);
        const note = yield* Effect.promise(() => createdNote.json());
        expect(note).toEqual({ id: expect.any(String), name: fixture, description });
        const listedNotes = yield* request("/api/notes");
        expect(yield* Effect.promise(() => listedNotes.json())).toContainEqual(note);
        const notePath = `/api/notes/${note.id}`;
        const editedNote = yield* json(notePath, "PUT", { name: fixture, description: "" });
         expect(editedNote.status).toBe(200);
         expect(yield* Effect.promise(() => editedNote.json())).toEqual({ ...note, description: "" });
        const renamedNote = yield* json(notePath, "PATCH", { name: `${fixture} renamed` });
        expect(renamedNote.status).toBe(200);
        const savedName = `${fixture} renamed`;
        expect(yield* Effect.promise(() => renamedNote.json())).toEqual({ ...note, name: savedName, description: "" });
        const patchedNote = yield* json(notePath, "PATCH", { description });
        expect(patchedNote.status).toBe(200);
        expect(yield* Effect.promise(() => patchedNote.json())).toEqual({ ...note, name: savedName });
         expect((yield* request(notePath, { method: "DELETE" })).status).toBe(204);
         const remainingNotes = yield* request("/api/notes");
         expect(yield* Effect.promise(() => remainingNotes.json())).not.toContainEqual({ ...note, name: savedName });
        expect((yield* json(notePath, "PUT", { name: fixture, description })).status).toBe(404);

        const day = localDay(yield* Clock.currentTimeMillis);
         const task = yield* json("/api/tasks", "POST", {
           title: fixture,
          date: day,
          notes: "",
          status: "in-progress",
          type: "chore",
         });
         expect(task.status).toBe(200);
        const savedTask = yield* Effect.promise(() => task.json());
        expect(savedTask).toMatchObject({ status: "in-progress", type: "chore" });
        expect(savedTask).not.toHaveProperty("completed");
        const taskId = savedTask.id;
        const todo = yield* json(`/api/tasks/${taskId}`, "PATCH", { status: "todo", date: null });
        expect(todo.status).toBe(200);
        const started = yield* json(`/api/tasks/${taskId}`, "PATCH", { status: "in-progress" });
        expect(started.status).toBe(200);
        expect(yield* Effect.promise(() => started.json())).toMatchObject({
          status: "in-progress", date: null, projectId: null,
        });
        expect(
          (yield* json(`/api/tasks/${taskId}`, "PATCH", {
            status: "done",
          })).status,
        ).toBe(200);
        const habit = yield* json("/api/habits", "POST", {
          name: fixture,
          startDate: day,
          notes: "",
          icon: "activity",
        });
        expect(habit.status).toBe(200);
        const { id: habitId } = yield* Effect.promise(() => habit.json());
        expect(
          (yield* json(`/api/habits/${habitId}/completion`, "PUT", {
            date: day,
            completed: true,
          })).status,
        ).toBe(200);
        const project = {
          name: fixture,
          notes: "A project with a time target",
          status: "in-progress",
          color: "#327b68",
          goalType: "minimum",
          goalMinutes: 0,
          weeklyGoalMinutes: 90,
        };
        expect(
          (yield* json("/api/projects", "POST", project)).status,
        ).toBe(204);
        expect(
          (yield* json("/api/workouts", "POST", {
            activityType: fixture,
            status: "planned",
            startDate: "invalid",
            durationMinutes: -1,
          })).status,
        ).toBe(400);

        const workout = yield* json("/api/workouts", "POST", {
          activityType: fixture,
          status: "planned",
          startDate: DateTime.formatIso(yield* DateTime.now),
          durationMinutes: 45,
        });
        expect(workout.status).toBe(200);
        const stats = yield* request("/api/workouts/overview?activity=running&range=all");
        expect(stats.status).toBe(200);
        const overview = yield* Effect.promise(() => stats.json());
        expect(overview.recentWorkouts).toContainEqual(
          expect.objectContaining({ activityType: fixture, status: "planned" }),
        );

        const dashboard = yield* request("/api/timeline?scope=all");
        expect(dashboard.status).toBe(200);
        const dashboardData = yield* Effect.promise(() => dashboard.json());
        expect(dashboardData.projects).toContainEqual(expect.objectContaining({ ...project, icon: "folder-open" }));
        const projectId = dashboardData.projects.find(
          (item: { name: string }) => item.name === fixture,
        ).id;
        const linkTask = (projectId: string | null) =>
          json(`/api/tasks/${taskId}`, "PATCH", { projectId });
        const assigned = yield* linkTask(projectId);
        expect(assigned.status).toBe(200);
        expect(yield* Effect.promise(() => assigned.json())).toMatchObject({ projectId });
        const changedType = yield* json(`/api/tasks/${taskId}`, "PATCH", { type: null });
        expect(changedType.status).toBe(200);
        expect(yield* Effect.promise(() => changedType.json())).toMatchObject({
          type: null, projectId, date: expect.any(String), title: fixture, notes: "", status: "done",
        });
        yield* Effect.addFinalizer(() => sql`DELETE FROM time_blocks WHERE task_id = ${taskId}`.pipe(Effect.orDie));
        const taskReference = { referenceType: "task", referenceId: taskId };
        expect((yield* json("/api/timeline/timer", "POST", taskReference)).status).toBe(204);
        const running = (yield* timeline.listBlocks({ runningOnly: true })).find((block) => block.referenceId === taskId)!;
        expect(running).toMatchObject({ ...taskReference, endTime: null });
        expect((yield* request(`/api/timeline/blocks/${running.id}/stop`, { method: "POST" })).status).toBe(204);
        expect((yield* request(`/api/timeline/blocks/${running.id}`, { method: "DELETE" })).status).toBe(204);
        const taskList = yield* request("/api/tasks");
        expect(taskList.status).toBe(200);
        expect(yield* Effect.promise(() => taskList.json())).toContainEqual(
          expect.objectContaining({ id: taskId, status: "done", type: null, projectId }),
        );
        yield* Effect.addFinalizer(() => sql`DELETE FROM time_blocks WHERE notes = ${fixture}`.pipe(Effect.orDie));
        const blocksPath = "/api/timeline/blocks";
        const blockPayload = {
          referenceType: "project", referenceId: projectId, notes: fixture,
          startTime: "2003-01-02T10:00:00-05:00", endTime: "2003-01-02T11:00:00-05:00",
        };
        expect((yield* json(blocksPath, "POST", blockPayload)).status).toBe(204);
        const block = (yield* timeline.listBlocks({})).find(({ notes }) => notes === fixture)!;
        expect(block).toMatchObject({ referenceType: "project", referenceId: projectId });
        const blockPath = `${blocksPath}/${block.id}`;
        expect((yield* json(blockPath, "PATCH", { ...blockPayload, ...taskReference })).status).toBe(204);
        expect((yield* timeline.listBlocks({})).find(({ id }) => id === block.id)).toMatchObject(taskReference);
        expect(
          (yield* json(`/api/projects/${projectId}`, "PATCH", {
            ...project,
            weeklyGoalMinutes: 120,
            icon: "book-open",
          })).status,
        ).toBe(204);
        expect((yield* json(`/api/projects/${projectId}`, "PATCH", { status: "done" })).status).toBe(204);
        const today = yield* request(`/api/habits/schedule?after=${day}&before=${adjacentDay(day, 1)}`);
        expect(today.status).toBe(200);
        expect(yield* Effect.promise(() => today.json())).toContainEqual(
          expect.objectContaining({
            date: day,
            completed: true,
            habit: expect.objectContaining({ id: habitId }),
          }),
        );
        const schedule = yield* request(`/api/workouts/schedule?day=${day}&search=${encodeURIComponent(fixture)}&sort=-startDate`);
        expect(schedule.status).toBe(200);
        expect(yield* Effect.promise(() => schedule.json())).toEqual([
          expect.objectContaining({ date: day, workouts: expect.any(Array) }),
        ]);
        const calendar = yield* request("/api/timeline?scope=running");
        expect(calendar.status).toBe(200);
        const calendarData = yield* Effect.promise(() => calendar.json());
        expect(calendarData.projects).toContainEqual(
          expect.objectContaining({
            ...project, id: projectId, status: "done", weeklyGoalMinutes: 120, icon: "book-open",
          }),
        );
        expect(calendarData.blocks).toEqual([]);
        expect((yield* request(`/api/projects/${projectId}`, { method: "DELETE" })).status).toBe(204);
        expect((yield* timeline.listProjects({})).find(({ id }) => id === projectId)?.archived).toBe(true);
        expect((yield* tasks.get({ id: taskId }))?.projectId).toBe(projectId);
        const unassigned = yield* linkTask(null);
        expect(unassigned.status).toBe(200);
        expect(yield* Effect.promise(() => unassigned.json())).toMatchObject({ projectId: null });
        expect((yield* request(`/api/tasks/${taskId}`, { method: "DELETE" })).status).toBe(204);
        expect((yield* timeline.listBlocks({})).find(({ id }) => id === block.id)).toMatchObject({ referenceType: null, referenceId: null });

        const chunks = yield* Stream.make(
          Zip.file(
            "apple_health_export/export.xml",
            `<?xml version="1.0"?><HealthData><Workout workoutActivityType="HKWorkoutActivityType${fixture}" duration="30" durationUnit="min" sourceName="Watch" startDate="2026-09-10 16:00:00 +0000" endDate="2026-09-10 16:30:00 +0000"/></HealthData>`,
          ),
        ).pipe(
          Stream.pipeThroughChannel(Zip.encode()),
          Stream.runCollect,
        );
        const archive = new Blob(chunks.map((chunk) => Uint8Array.from(chunk)), {
          type: "application/zip",
        });
        const upload = (blob: Blob) => {
          const body = new FormData();
          body.set("archive", blob, "export.zip");
          return request("/api/workouts/archive", { method: "POST", body });
        };
        const uploaded = yield* upload(archive);
        expect(uploaded.status).toBe(200);
        expect(yield* Effect.promise(() => uploaded.json())).toEqual({
          imported: 1,
          plansReplaced: 0,
        });
        expect((yield* upload(new Blob(["not a zip"]))).status).toBe(400);
      }).pipe(
        Effect.scoped,
        Effect.provide(
          Layer.mergeAll(
            Goals.baseLayer,
            Habits.baseLayer,
            Tasks.baseLayer,
            Notes.baseLayer,
            Timeline.baseLayer,
            Budgets.baseLayer,
            Workouts.baseLayer,
          ).pipe(Layer.provideMerge(DatabaseTest)),
        ),
        Effect.provide(BunServices.layer),
      ),
    );
  });
});
