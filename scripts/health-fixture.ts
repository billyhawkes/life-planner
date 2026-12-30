import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Effect, FileSystem, Stream } from "effect";
import { Zip } from "effect/encoding";

// A synthetic workout, not a real Health export. The ID stays stable on retry.
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<HealthData>
  <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" sourceName="Local test" startDate="2026-12-12 15:00:00 +0000" endDate="2026-12-12 15:30:00 +0000"/>
</HealthData>`;

const path = "tmp/apple-health-fixture.zip";
BunRuntime.runMain(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    yield* fs.makeDirectory("tmp", { recursive: true });
    yield* Stream.make(Zip.file("apple_health_export/export.xml", xml)).pipe(
      Stream.pipeThroughChannel(Zip.encode()),
      Stream.run(fs.sink(path)),
    );
    yield* Effect.log(`Apple Health test ZIP: ${path}`);
  }).pipe(Effect.provide(BunServices.layer)),
);
