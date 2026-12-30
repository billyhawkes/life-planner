import { DateTime, Option, Schema } from "effect";
import { Multipart } from "effect/http";
import { parseLocalTimestamp, PlannerDay, PlannerMonth } from "@/lib/planner-date";

export const HealthImportPayload = Schema.Struct({
  archive: Schema.optional(Multipart.SingleFileSchema),
}).annotate({ identifier: "HealthImportPayload" });

export const HeartRate = Schema.Struct({
  average: Schema.Finite,
  minimum: Schema.Finite,
  maximum: Schema.Finite,
}).annotate({ identifier: "HeartRate" });

export const Workout = Schema.Struct({
  id: Schema.String,
  activityType: Schema.String,
  status: Schema.Union([
    Schema.Literal("planned"),
    Schema.Literal("completed"),
  ]),
  startDate: Schema.String,
  endDate: Schema.String,
  durationMinutes: Schema.Finite,
  sourceName: Schema.String,
  indoor: Schema.Boolean,
  distanceKilometres: Schema.optional(Schema.Finite),
  activeEnergyKilocalories: Schema.optional(Schema.Finite),
  heartRate: Schema.optional(HeartRate),
  notes: Schema.optional(Schema.String),
}).annotate({ identifier: "Workout" });

export const WorkoutScheduleQuery = Schema.Struct({
  day: Schema.optionalKey(PlannerDay),
  week: Schema.optionalKey(PlannerDay),
  month: Schema.optionalKey(PlannerMonth),
  search: Schema.String,
  sort: Schema.String,
}).annotate({ identifier: "WorkoutScheduleQuery" });

export const ScheduledWorkoutDay = Schema.Struct({
  date: PlannerDay,
  workouts: Schema.Array(Workout),
}).annotate({ identifier: "ScheduledWorkoutDay" });

export const WorkoutOverviewQuery = Schema.Struct({
  activity: Schema.String,
  range: Schema.Literals(["all", "30", "90", "365"]),
}).annotate({ identifier: "WorkoutOverviewQuery" });

export const WorkoutStats = Schema.Struct({
  completedCount: Schema.Finite,
  distanceKilometres: Schema.Finite,
  currentPace: Schema.NullOr(Schema.Finite),
  trends: Schema.Array(Workout),
  activityTypes: Schema.Array(Schema.String),
  recentWorkouts: Schema.Array(Workout),
}).annotate({ identifier: "WorkoutStats" });

export const WorkoutIndex = Schema.Array(Workout).annotate({
  identifier: "WorkoutIndex",
});
export const WorkoutImportResult = Schema.Struct({
  imported: Schema.Number.check(
    Schema.isInt(),
    Schema.isGreaterThanOrEqualTo(0),
  ),
  plansReplaced: Schema.Number.check(
    Schema.isInt(),
    Schema.isGreaterThanOrEqualTo(0),
  ),
}).annotate({ identifier: "WorkoutImportResult" });

export const WorkoutListQuery = Schema.Struct({
  limit: Schema.optional(Schema.Finite),
  activityType: Schema.optional(Schema.String),
  after: Schema.optional(Schema.String),
  before: Schema.optional(Schema.String),
}).annotate({ identifier: "WorkoutListQuery" });

export const WorkoutSummaryQuery = Schema.Struct({
  days: Schema.optional(Schema.Finite),
}).annotate({ identifier: "WorkoutSummaryQuery" });

export const WorkoutSummary = Schema.Struct({
  days: Schema.Finite,
  workoutCount: Schema.Finite,
  totalDurationMinutes: Schema.Finite,
  totalDistanceKilometres: Schema.Finite,
  totalActiveEnergyKilocalories: Schema.Finite,
  byActivityType: Schema.Record(Schema.String, Schema.Finite),
}).annotate({ identifier: "WorkoutSummary" });

export const WorkoutPayload = Schema.Struct({
  activityType: Schema.String.check(Schema.isPattern(/\S/)),
  status: Schema.Union([
    Schema.Literal("planned"),
    Schema.Literal("completed"),
  ]),
  startDate: Schema.String.check(
    Schema.makeFilter((value) => Option.isSome(parseLocalTimestamp(value))),
  ),
  durationMinutes: Schema.Number.check(
    Schema.isFinite(),
    Schema.isGreaterThan(0),
  ),
  indoor: Schema.optional(Schema.Boolean),
  distanceKilometres: Schema.optional(
    Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0)),
  ),
  notes: Schema.optional(Schema.String),
}).annotate({ identifier: "WorkoutPayload" });

export const WorkoutIdParams = Schema.Struct({
  id: Schema.String,
}).annotate({ identifier: "WorkoutIdParams" });

export const WorkoutActivityRow = Schema.Struct({
  activityType: WorkoutPayload.fields.activityType,
}).annotate({ identifier: "WorkoutActivityRow" });

export const WorkoutUpdate = Schema.Struct({
  activityType: Schema.optional(WorkoutPayload.fields.activityType),
  status: Schema.optional(WorkoutPayload.fields.status),
  startDate: Schema.optional(WorkoutPayload.fields.startDate),
  durationMinutes: Schema.optional(WorkoutPayload.fields.durationMinutes),
  indoor: WorkoutPayload.fields.indoor,
  distanceKilometres: Schema.optional(Schema.NullOr(
    Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0)),
  )),
  notes: Schema.optional(Schema.NullOr(Schema.String)),
}).annotate({ identifier: "WorkoutUpdate" });

export const UpdateWorkoutRequest = Schema.Struct({
  id: Schema.String,
  payload: WorkoutUpdate,
}).annotate({ identifier: "UpdateWorkoutRequest" });

export const decodeWorkoutForm = (values: Record<string, string>) => {
  const minutes = Number(values.minutes);
  const seconds = Number(values.seconds);
  const start = parseLocalTimestamp(values.startDate);
  const validDuration =
    Boolean(values.minutes?.trim() && values.seconds?.trim()) &&
    Number.isInteger(minutes) &&
    minutes >= 0 &&
    Number.isInteger(seconds) &&
    seconds >= 0 &&
    seconds <= 59;

  return Schema.decodeUnknownEffect(WorkoutPayload)({
    activityType: values.activityType?.trim(),
    status: values.status,
    startDate: Option.isSome(start) ? DateTime.formatIso(start.value) : "",
    durationMinutes: validDuration ? minutes + seconds / 60 : NaN,
    indoor: values.indoor === "true",
    ...(values.distance?.trim()
      ? { distanceKilometres: Number(values.distance) }
      : {}),
    ...(values.notes?.trim() ? { notes: values.notes.trim() } : {}),
  });
};

export class WorkoutDataError extends Schema.TaggedError<WorkoutDataError, { readonly brand: unique symbol }>()(
  "WorkoutDataError",
  { message: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}

export type Workout = typeof Workout.Type;
export type WorkoutPayload = typeof WorkoutPayload.Type;
export type WorkoutUpdate = typeof WorkoutUpdate.Type;
export type WorkoutSummary = typeof WorkoutSummary.Type;

export type WorkoutSearchInput = {
  readonly search?: string | undefined;
  readonly sort?: string | undefined;
  readonly page?: number;
  /** Null selects all matching rows for schedules. */
  readonly pageSize?: number | null;
  readonly after?: string;
  /** Exclusive upper bound. */
  readonly before?: string;
  readonly week?: boolean;
};

export type WorkoutPage = {
  readonly workouts: ReadonlyArray<Workout>;
  readonly total: number;
  readonly page: number;
  readonly pages: number;
};

export type WorkoutDay = {
  readonly date: string;
  readonly workouts: ReadonlyArray<Workout>;
};

export type WorkoutSchedule = {
  readonly days: ReadonlyArray<WorkoutDay>;
  readonly total: number;
};

export type WorkoutOverview = {
  readonly completedCount: number;
  readonly distanceKilometres: number;
  readonly currentPace: number | undefined;
  readonly trends: ReadonlyArray<Workout>;
};
