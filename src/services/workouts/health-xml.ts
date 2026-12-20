import { Effect, Option, Predicate, Schema, Stream } from "effect";
import { Xml } from "effect/encoding";
import { instantIso, localTimestampMillis } from "@/lib/planner-date";
import { WorkoutDataError, type Workout } from "./schema";

const WorkoutAttributes = Schema.Struct({
  workoutActivityType: Schema.String,
  startDate: Schema.String,
  endDate: Schema.String,
  duration: Schema.String,
  sourceName: Schema.String,
}).annotate({ identifier: "HealthWorkoutAttributes" });

const appleDateToIso = (value: string) => {
  const match =
    /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/.exec(value);
  return match
    ? `${match[1]}T${match[2]}${match[3]}:${match[4]}`
    : instantIso(localTimestampMillis(value));
};
const finiteNumber = (value: string | undefined) =>
  value !== undefined && Number.isFinite(Number(value))
    ? Number(value)
    : undefined;
export const parseWorkout = Effect.fnUntraced(function* (xml: string) {
  const parsed = yield* Stream.make(xml).pipe(
    Stream.pipeThroughChannel(Xml.decodeString()),
    Stream.pipeThroughChannel(Xml.elements(["Workout"])),
    Stream.runLast,
    Effect.mapError(
      (cause) =>
        new WorkoutDataError({ message: "Invalid Apple Health XML", cause }),
    ),
  );
  if (Option.isNone(parsed))
    return yield* new WorkoutDataError({
      message: "Missing Apple Health workout",
    });
  const entry = yield* Schema.decodeUnknownEffect(WorkoutAttributes)(
    parsed.value.attributes,
  );
  const activityType = entry.workoutActivityType.replace(
    /^HKWorkoutActivityType/,
    "",
  );
  const [startDate, endDate] = yield* Effect.try({
    try: () => [appleDateToIso(entry.startDate), appleDateToIso(entry.endDate)],
    catch: (cause) =>
      new WorkoutDataError({
        message: "Invalid workout date in Apple Health export",
        cause,
      }),
  });
  const sourceName = entry.sourceName;
  let indoor = false;
  let distanceKilometres: number | undefined;
  let activeEnergyKilocalories: number | undefined;
  let heartRate: Workout["heartRate"];
  for (const child of parsed.value.children) {
    if (Predicate.isString(child)) continue;
    const { name, attributes } = child;
    if (
      name === "MetadataEntry" &&
      attributes.key === "HKIndoorWorkout" &&
      attributes.value === "1"
    )
      indoor = true;
    if (name !== "WorkoutStatistics") continue;
    if (
      [
        "HKQuantityTypeIdentifierDistanceWalkingRunning",
        "HKQuantityTypeIdentifierDistanceCycling",
        "HKQuantityTypeIdentifierDistanceSwimming",
      ].includes(attributes.type)
    ) {
      const sum = finiteNumber(attributes.sum);
      if (sum !== undefined)
        distanceKilometres =
          attributes.unit === "mi"
            ? sum * 1.609344
            : attributes.unit === "m"
              ? sum / 1000
              : sum;
    }
    if (attributes.type === "HKQuantityTypeIdentifierActiveEnergyBurned")
      activeEnergyKilocalories = finiteNumber(attributes.sum);
    if (attributes.type === "HKQuantityTypeIdentifierHeartRate") {
      const average = finiteNumber(attributes.average);
      const minimum = finiteNumber(attributes.minimum);
      const maximum = finiteNumber(attributes.maximum);
      if (
        average !== undefined &&
        minimum !== undefined &&
        maximum !== undefined
      )
        heartRate = { average, minimum, maximum };
    }
  }
  return {
    id: ["health", startDate, endDate, activityType, sourceName].join(":"),
    activityType,
    startDate,
    endDate,
    sourceName,
    status: "completed",
    durationMinutes: Number(entry.duration),
    indoor,
    ...(distanceKilometres === undefined ? {} : { distanceKilometres }),
    ...(activeEnergyKilocalories === undefined
      ? {}
      : { activeEnergyKilocalories }),
    ...(heartRate === undefined ? {} : { heartRate }),
  } satisfies Workout;
});

// Frame only Workout elements from Apple's export. Effect XML handles their syntax,
// entities, and attributes. Unrelated records are discarded as each chunk arrives.
export const workoutBlocks = () => {
  let pending = "";
  return (chunk: string, final = false): ReadonlyArray<string> => {
    pending += chunk;
    const blocks: Array<string> = [];
    while (true) {
      const start = /<Workout(?=[\s/>])/.exec(pending);
      if (!start) {
        pending = pending.slice(-9);
        break;
      }
      pending = pending.slice(start.index);
      const opening = /^<Workout(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(pending);
      if (!opening) break;
      const closing = pending.indexOf("</Workout>");
      const selfClosing = opening[0].endsWith("/>");
      if (!selfClosing && closing === -1) break;
      const end = selfClosing
        ? opening[0].length
        : closing + "</Workout>".length;
      blocks.push(pending.slice(0, end));
      pending = pending.slice(end);
    }
    if (final && /<Workout(?=[\s/>])/.test(pending))
      throw new Error("Incomplete Workout element in Apple Health export");
    return blocks;
  };
};
