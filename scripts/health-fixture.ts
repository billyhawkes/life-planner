import { BlobWriter, TextReader, ZipWriter } from "@zip.js/zip.js";
import { mkdir, writeFile } from "node:fs/promises";

// A synthetic workout, not a real Health export. The ID stays stable on retry.
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<HealthData>
  <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" sourceName="Local test" startDate="2026-12-12 15:00:00 +0000" endDate="2026-12-12 15:30:00 +0000"/>
</HealthData>`;

await mkdir("tmp", { recursive: true });
const zip = new ZipWriter(new BlobWriter("application/zip"));
await zip.add("apple_health_export/export.xml", new TextReader(xml));
await writeFile("tmp/apple-health-fixture.zip", new Uint8Array(await (await zip.close()).arrayBuffer()));
console.log("Apple Health test ZIP: tmp/apple-health-fixture.zip");
