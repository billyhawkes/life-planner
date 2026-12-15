import { Effect, FileSystem, Option, Schema, Stream } from "effect";
import { Zip } from "effect/encoding";
import { parseWorkout, workoutBlocks } from "./health-xml";
import { WorkoutDataError, WorkoutIndex, type Workout } from "./schema";

const maxUncompressedBytes = 4 * 1024 ** 3;

export const readHealthArchive = Effect.fn("Workouts.readHealthArchive")(
  function* ({ path }: { readonly path: string }) {
    const fs = yield* FileSystem.FileSystem;
    let uncompressedBytes = 0;
    const sizeError = () =>
      new WorkoutDataError({
        message: "Apple Health ZIP exceeds the decompression limit",
      });
    const workouts: Array<Workout> = [];
    const blocks = workoutBlocks();
    const consume = Effect.fn("Workouts.consumeHealthXml")(function* (
      chunk: string,
      final = false,
    ) {
      const extracted = yield* Effect.try({
        try: () => blocks(chunk, final),
        catch: (cause) =>
          new WorkoutDataError({
            message: "Incomplete Apple Health export",
            cause,
          }),
      });
      for (const xml of extracted) workouts.push(yield* parseWorkout(xml));
    });
    const found = yield* fs.stream(path).pipe(
      Stream.pipeThroughChannel(Zip.decode()),
      Stream.mapEffect(
        Effect.fnUntraced(function* ({ header, body }) {
          if ((header.size ?? 0) > maxUncompressedBytes - uncompressedBytes)
            return yield* sizeError();
          const bounded = body.pipe(
            Stream.tap((chunk) => {
              uncompressedBytes += chunk.byteLength;
              return uncompressedBytes > maxUncompressedBytes
                ? Effect.fail(sizeError())
                : Effect.void;
            }),
          );
          // Drain preceding entries explicitly so their decompression counts toward the limit.
          if (
            header.type !== "File" ||
            header.path !== "apple_health_export/export.xml"
          ) {
            yield* Stream.runDrain(bounded);
            return false;
          }
          yield* bounded.pipe(
            Stream.decodeText,
            Stream.runForEach((chunk) => consume(chunk)),
          );
          yield* consume("", true);
          return true;
        }),
      ),
      Stream.filter((found) => found),
      Stream.runHead,
    );
    if (Option.isNone(found))
      return yield* new WorkoutDataError({
        message:
          "Choose an Apple Health ZIP containing apple_health_export/export.xml.",
      });
    return yield* Schema.decodeUnknownEffect(WorkoutIndex)(workouts);
  },
  Effect.mapError(
    (cause) =>
      new WorkoutDataError({
        message:
          "Could not read the Apple Health archive. Choose a valid export ZIP and try again.",
        cause,
      }),
  ),
);
