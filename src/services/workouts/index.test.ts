import { describe, expect, it } from "bun:test";
import { Clock, DateTime, Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { BunServices } from "@effect/platform-bun";
import { DatabaseTest } from "@/db";
import { migrate } from "@/db/migrations";
import { Workouts } from "./index";

const TestLive = Workouts.baseLayer.pipe(
  Layer.provideMerge(DatabaseTest),
  Layer.provideMerge(BunServices.layer),
);

describe.skipIf(!process.env.TEST_DATABASE_URL)(
  "workouts PostgreSQL integration",
  () => {
    it("loads all training history and optionally filters by time", () =>
      Effect.runPromise(
        Effect.gen(function* () {
          const service = yield* Workouts;
          const sql = yield* SqlClient.SqlClient;
          const activityType = `trends-test-${crypto.randomUUID()}`;
          yield* Effect.addFinalizer(() =>
            sql`DELETE FROM workouts WHERE activity_type = ${activityType}`.pipe(
              Effect.orDie,
            ),
          );
          const now = yield* Clock.currentTimeMillis;
          for (let index = 0; index < 25; index++) {
            yield* service.create({
              activityType,
              status: "completed",
              startDate: new Date(now - index * 86400000).toISOString(),
              durationMinutes: 30,
              distanceKilometres: 5,
            });
          }
          const all = (yield* service.overview({ activityType })).trends;
          expect(all).toHaveLength(25);
          expect(all.map((workout) => workout.startDate)).toEqual(
            all.map((workout) => workout.startDate).sort(),
          );
          const filtered = (yield* service.overview({
            activityType,
            after: new Date(now - 7 * 86400000).toISOString(),
          })).trends;
          expect(filtered).toHaveLength(8);
          expect(filtered).toEqual(all.slice(-8));
        }).pipe(Effect.scoped, Effect.provide(TestLive)),
      ));

    it(
      "adopts a legacy text-date table without deleting existing workouts",
      () =>
        Effect.runPromise(
          Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            const schema = `migration_test_${crypto.randomUUID().replaceAll("-", "")}`;
            yield* sql`CREATE SCHEMA ${sql(schema)}`;
            yield* Effect.addFinalizer(() =>
              sql`DROP SCHEMA ${sql(schema)} CASCADE`.pipe(Effect.orDie),
            );
            yield* sql.withTransaction(
              Effect.gen(function* () {
                yield* sql`SET LOCAL search_path TO ${sql(schema)}`;
                // The fixture's outer transaction isolates search_path. Avoid the
                // migrator's missing-table probe aborting that enclosing transaction.
                yield* sql`CREATE TABLE effect_sql_migrations (
            migration_id INTEGER PRIMARY KEY, name TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )`;
                yield* sql`CREATE TABLE workouts (LIKE public.workouts INCLUDING ALL)`;
                yield* sql`ALTER TABLE workouts ALTER COLUMN start_date TYPE TEXT, ALTER COLUMN end_date TYPE TEXT`;
                yield* sql`INSERT INTO workouts (id, activity_type, status, start_date, end_date, duration_minutes, source_name, notes)
        VALUES ('legacy', 'Running', 'completed', '2026-07-22T09:00:00-04:00', '2026-07-22T09:30:00-04:00', 30, 'Apple Watch', 'Preserve me')`;
                yield* migrate;
                yield* migrate;
                const rows = yield* sql<{
                  id: string;
                  notes: string;
                  date_type: string;
                }>`SELECT id, notes, pg_typeof(start_date)::text AS date_type FROM workouts`;
                expect(rows).toEqual([
                  {
                    id: "legacy",
                    notes: "Preserve me",
                    date_type: "timestamp with time zone",
                  },
                ]);
              }),
            );
          }).pipe(
            Effect.scoped,
            Effect.provide(DatabaseTest),
            Effect.provide(BunServices.layer),
          ),
        ),
      15000,
    );

    it("matches a planned activity to its Apple Health name", () =>
      Effect.runPromise(
        Effect.gen(function* () {
          const service = yield* Workouts;
          const sql = yield* SqlClient.SqlClient;
          const startDate = "2042-01-11T13:00:00.000Z";
          const plan = yield* service.create({
            activityType: "Functional Strength Training",
            status: "planned",
            startDate,
            durationMinutes: 30,
            notes: "Keep the plan notes",
          });
          const importedId = `test-import-${crypto.randomUUID()}`;
          yield* Effect.addFinalizer(() =>
            sql`DELETE FROM workouts WHERE id IN ${sql.in([plan.id, importedId])}`.pipe(
              Effect.orDie,
            ),
          );
          expect(
            yield* service.import([
              {
                ...plan,
                id: importedId,
                activityType: "FunctionalStrengthTraining",
                status: "completed",
                sourceName: "Apple Watch",
                notes: undefined,
              },
            ]),
          ).toEqual({ imported: 1, plansReplaced: 1 });
          expect(yield* service.get({ id: plan.id })).toBeUndefined();
          expect(yield* service.get({ id: importedId })).toMatchObject({
            status: "completed",
            notes: "Keep the plan notes",
          });
        }).pipe(Effect.scoped, Effect.provide(TestLive)),
      ));

    it(
      "migrates, creates, updates, reconciles and re-imports without losing data",
      () =>
        Effect.runPromise(
          Effect.gen(function* () {
            const service = yield* Workouts;
            const sql = yield* SqlClient.SqlClient;
            const ids: Array<string> = [];
            yield* Effect.addFinalizer(() =>
              ids.length
                ? sql`DELETE FROM workouts WHERE id IN ${sql.in(ids)}`.pipe(
                    Effect.orDie,
                  )
                : Effect.void,
            );
            const startDate = DateTime.formatIso(yield* DateTime.now);
            const activityType = `test-${crypto.randomUUID()}`;
            const plan = yield* service.create({
              activityType,
              status: "planned",
              startDate,
              durationMinutes: 45,
              notes: "Keep these notes",
            });
            ids.push(plan.id);
            expect(plan.notes).toBe("Keep these notes");
            expect(yield* service.get({ id: plan.id })).toEqual(plan);
            expect(
              yield* service.get({ id: crypto.randomUUID() }),
            ).toBeUndefined();
            const selection = yield* service.search({
              search: activityType,
              page: 100,
            });
            expect(selection).toMatchObject({ total: 1, page: 1, pages: 1 });
            expect(selection.workouts.map((row) => row.id)).toEqual([plan.id]);
            expect(
              (yield* service.search({
                search: activityType,
                before: startDate,
              })).total,
            ).toBe(0);
            expect(
              (yield* service.search({
                search: activityType,
                after: startDate,
              })).total,
            ).toBe(1);
            const schedule = yield* service.schedule({ search: activityType });
            expect(schedule.days).toHaveLength(7);
            expect(schedule.total).toBe(1);
            expect(
              schedule.days.flatMap((day) => day.workouts.map((row) => row.id)),
            ).toEqual([plan.id]);
            const selectedWeek = yield* service.schedule({
              search: activityType,
              week: "2025-12-31",
            });
            expect(selectedWeek.days).toHaveLength(7);
            expect(selectedWeek.days[0]?.date).toBe("2025-12-29");
            expect(selectedWeek.days[6]?.date).toBe("2026-01-04");
            expect(selectedWeek.total).toBe(0);
            yield* migrate;
            expect(
              (yield* service.list({ activityType })).map((row) => row.id),
            ).toContain(plan.id);

            const updated = yield* service.update({
              id: plan.id,
              payload: {
                activityType,
                status: "planned",
                startDate,
                durationMinutes: 30.5,
                notes: "Updated notes",
                distanceKilometres: 5,
              },
            });
            expect(updated?.durationMinutes).toBe(30.5);
            expect(
              yield* service.update({
                id: crypto.randomUUID(),
                payload: {
                  activityType,
                  status: "planned",
                  startDate,
                  durationMinutes: 1,
                },
              }),
            ).toBeUndefined();

            const imported = {
              ...plan,
              id: `test-import-${crypto.randomUUID()}`,
              status: "completed" as const,
              distanceKilometres: 5,
              notes: undefined,
              sourceName: "Apple Watch",
              heartRate: { average: 140, minimum: 110, maximum: 170 },
            };
            ids.push(imported.id);
            expect(yield* service.import([imported])).toEqual({
              imported: 1,
              plansReplaced: 1,
            });
            expect(
              (yield* service.overview({ activityType })).trends.map(
                (row) => row.id,
              ),
            ).toEqual([imported.id]);
            expect(yield* service.list({ activityType })).toMatchObject([
              {
                id: imported.id,
                status: "completed",
                notes: "Updated notes",
                heartRate: { average: 140 },
              },
            ]);
            const beforeToggle = yield* service.get({ id: imported.id });
            if (!beforeToggle) throw new Error("Imported workout not found");
            yield* service.update({ id: imported.id, payload: { status: "planned" } });
            expect(yield* service.get({ id: imported.id })).toEqual({
              ...beforeToggle,
              status: "planned",
            });
            const nextStart = new Date(Date.parse(imported.startDate) + 86_400_000).toISOString();
            const nextEnd = new Date(Date.parse(imported.endDate) + 86_400_000).toISOString();
            const moved = yield* service.update({
              id: imported.id,
              payload: { startDate: nextStart },
            });
            if (!moved) throw new Error("Rescheduled workout not found");
            expect(new Date(moved.startDate).toISOString()).toBe(nextStart);
            expect(new Date(moved.endDate).toISOString()).toBe(nextEnd);
            expect(moved).toEqual({
              ...beforeToggle,
              status: "planned",
              startDate: moved.startDate,
              endDate: moved.endDate,
            });
            expect(
              yield* service.import([
                {
                  ...imported,
                  distanceKilometres: undefined,
                  heartRate: undefined,
                },
              ]),
            ).toEqual({ imported: 1, plansReplaced: 0 });
            const rows = yield* service.list({ activityType });
            expect(rows).toHaveLength(1);
            expect(rows[0]).toMatchObject({
              status: "planned",
              startDate: moved.startDate,
              endDate: moved.endDate,
              distanceKilometres: 5,
              notes: "Updated notes",
              heartRate: { average: 140 },
            });
            yield* service.update({ id: imported.id, payload: { status: "completed" } });
            expect(
              (yield* service.summary({ days: 1 })).byActivityType[
                activityType
              ],
            ).toBe(1);
          }).pipe(Effect.scoped, Effect.provide(TestLive)),
        ),
      15000,
    );
  },
);
