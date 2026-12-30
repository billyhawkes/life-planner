import { describe, it, expect } from "@effect/vitest";
import { BunServices } from "@effect/platform-bun";
import { Effect, FileSystem, Stream } from "effect";
import { Zip } from "effect/encoding";
import { readHealthArchive } from "./health-import";

const workout =
  '<Workout workoutActivityType="HKWorkoutActivityTypeRunning" startDate="2026-07-22 09:00:00 -0400" endDate="2026-07-22 09:30:00 -0400" duration="30" sourceName="Montréal 🏃"/>';

const encode = (...entries: readonly (Zip.ContentEntry | Zip.Entry)[]) =>
  Stream.make(...entries).pipe(
    Stream.pipeThroughChannel(Zip.encode()),
    Stream.runCollect,
    Effect.map(
      (chunks) => new Blob(chunks.map((chunk) => Uint8Array.from(chunk))),
    ),
  );

const archive = (xml: string, filename = "apple_health_export/export.xml") =>
  encode(Zip.file(filename, xml));

const read = (blob: Blob) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const directory = yield* fs.makeTempDirectoryScoped();
    const path = `${directory}/export.zip`;
    const bytes = yield* Effect.promise(() => blob.bytes());
    yield* fs.writeFile(path, bytes);
    return yield* readHealthArchive(fs.stream(path));
  }).pipe(Effect.scoped, Effect.provide(BunServices.layer));

const expectInvalidArchive = (blob: Blob) =>
  read(blob).pipe(
    Effect.flip,
    Effect.map((error) => {
      expect(error).toMatchObject({ _tag: "WorkoutDataError" });
    }),
  );

describe("streaming ZIP imports", () => {
  it.live(
    "extracts a workout from a large XML entry with unrelated health records",
    () =>
      Effect.gen(function* () {
        // Decompressed XML spans hundreds of extraction chunks; only one workout is retained.
        const records = '<Record type="ignored" value="1234567890"/>'.repeat(
          500_000,
        );
        const result = yield* read(
          yield* archive(
            `<HealthData>${records}${workout}${records}</HealthData>`,
          ),
        );
        expect(result).toHaveLength(1);
        expect(result[0]).toMatchObject({
          sourceName: "Montréal 🏃",
          durationMinutes: 30,
          activityType: "Running",
        });
      }),
  );

  it.live("rejects an archive without the required entry", () =>
    Effect.gen(function* () {
      yield* expectInvalidArchive(yield* archive(workout, "other.xml"));
    }),
  );

  it.live(
    "reads the XML after preceding entries and supports streamed ZIP headers",
    () =>
      Effect.gen(function* () {
        const blob = yield* encode(
          Zip.directory("apple_health_export"),
          Zip.file("apple_health_export/export_cda.xml", "<ignored/>"),
          Zip.fileStream(
            "apple_health_export/export.xml",
            Stream.make(`<HealthData>${workout}</HealthData>`).pipe(
              Stream.encodeText,
            ),
          ),
        );
        expect(yield* read(blob)).toHaveLength(1);
      }),
  );

  it.live("rejects invalid and truncated ZIP data", () =>
    Effect.gen(function* () {
      yield* expectInvalidArchive(new Blob(["not a ZIP"]));
      const valid = yield* archive(workout);
      yield* expectInvalidArchive(valid.slice(0, valid.size / 2));
    }),
  );

  it.live(
    "rejects incomplete workout XML without returning partial results",
    () =>
      Effect.gen(function* () {
        yield* expectInvalidArchive(
          yield* archive(
            `<HealthData>${workout}<Workout sourceName="unfinished">`,
          ),
        );
      }),
  );

  it.live("rejects an entry whose data does not match its checksum", () =>
    Effect.gen(function* () {
      const blob = yield* encode(
        Zip.file("apple_health_export/export.xml", workout, {
          method: "Store",
        }),
      );
      const bytes = yield* Effect.promise(() => blob.bytes());
      const header = new DataView(bytes.buffer);
      const dataOffset =
        30 + header.getUint16(26, true) + header.getUint16(28, true);
      bytes[dataOffset] = bytes[dataOffset]! ^ 1;
      yield* expectInvalidArchive(new Blob([bytes]));
    }),
  );
});
