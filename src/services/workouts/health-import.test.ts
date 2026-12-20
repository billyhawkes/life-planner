import { describe, expect, it } from "bun:test";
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
    Effect.runPromise,
  );

const archive = (xml: string, filename = "apple_health_export/export.xml") =>
  encode(Zip.file(filename, xml));

const read = (blob: Blob) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const directory = yield* fs.makeTempDirectoryScoped();
      const path = `${directory}/export.zip`;
      const bytes = yield* Effect.promise(() => blob.bytes());
      yield* fs.writeFile(path, bytes);
      return yield* readHealthArchive({ path });
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer)),
  );

describe("streaming ZIP imports", () => {
  it("extracts a workout from a large XML entry with unrelated health records", async () => {
    // Decompressed XML spans hundreds of extraction chunks; only one workout is retained.
    const records = '<Record type="ignored" value="1234567890"/>'.repeat(
      500_000,
    );
    const result = await read(
      await archive(`<HealthData>${records}${workout}${records}</HealthData>`),
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      sourceName: "Montréal 🏃",
      durationMinutes: 30,
      activityType: "Running",
    });
  });

  it("rejects an archive without the required entry", async () => {
    await expect(
      read(await archive(workout, "other.xml")),
    ).rejects.toMatchObject({
      _tag: "WorkoutDataError",
    });
  });

  it("reads the XML after preceding entries and supports streamed ZIP headers", async () => {
    const blob = await encode(
      Zip.directory("apple_health_export"),
      Zip.file("apple_health_export/export_cda.xml", "<ignored/>"),
      Zip.fileStream(
        "apple_health_export/export.xml",
        Stream.make(`<HealthData>${workout}</HealthData>`).pipe(
          Stream.encodeText,
        ),
      ),
    );
    expect(await read(blob)).toHaveLength(1);
  });

  it("rejects invalid and truncated ZIP data", async () => {
    await expect(read(new Blob(["not a ZIP"]))).rejects.toMatchObject({
      _tag: "WorkoutDataError",
    });
    const valid = await archive(workout);
    await expect(read(valid.slice(0, valid.size / 2))).rejects.toMatchObject({
      _tag: "WorkoutDataError",
    });
  });

  it("rejects incomplete workout XML without returning partial results", async () => {
    await expect(
      read(
        await archive(
          `<HealthData>${workout}<Workout sourceName="unfinished">`,
        ),
      ),
    ).rejects.toMatchObject({ _tag: "WorkoutDataError" });
  });

  it("rejects an entry whose data does not match its checksum", async () => {
    const blob = await encode(
      Zip.file("apple_health_export/export.xml", workout, { method: "Store" }),
    );
    const bytes = await blob.bytes();
    const header = new DataView(bytes.buffer);
    const dataOffset =
      30 + header.getUint16(26, true) + header.getUint16(28, true);
    bytes[dataOffset] = bytes[dataOffset]! ^ 1;
    await expect(read(new Blob([bytes]))).rejects.toMatchObject({
      _tag: "WorkoutDataError",
    });
  });
});
