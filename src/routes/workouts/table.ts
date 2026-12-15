import { DataTable } from "@krak-stack/registry/data-table/html";
import { workoutActivityIcon } from "@/components/workout-icon";
import { workoutActivity } from "@/services/workouts/activities";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { Workout } from "@/services/workouts/schema";

export const workoutTable = <Msg>(
  h: Html.H<Msg>,
  workouts: readonly Workout[],
  timeZone: string,
) =>
  h.section.class("grid min-w-0 gap-2").children(
    h.h2.class("font-semibold").children("Recent workouts"),
    // The registry declaration leaves requirements untyped. This client-side
    // table uses static rows and does not require an external service.
    DataTable(h, {
      props: {
        label: "Recent workouts",
        status: { empty: "No workouts yet." },
        features: {
          search: true,
          sorting: true,
          pagination: { mode: "client", pageSizes: [10, 25, 50] },
        },
        initialState: {
          sort: [{ id: "date", direction: "desc" }],
          pageSize: 10,
        },
        columnDefs: [
          {
            id: "date",
            headerName: "Date",
            type: "date",
            typeOptions: { timeZone, dateStyle: "medium" },
          },
          {
            id: "activity",
            headerName: "Activity",
            type: "text",
            display: "badge",
            typeOptions: {
              options: Array.from(
                new Set(workouts.map(({ activityType }) => workoutActivity(activityType).label)),
                (value) => ({ value, variant: "secondary", icon: workoutActivityIcon(value) }),
              ),
            },
          },
          {
            id: "status",
            headerName: "Status",
            type: "text",
            display: "badge",
            typeOptions: {
              options: [
                { value: "Completed", variant: "success" },
                { value: "Planned", variant: "outline" },
              ],
            },
          },
          {
            id: "duration",
            headerName: "Duration (min)",
            type: "number",
            typeOptions: { maximumFractionDigits: 1 },
          },
          {
            id: "distance",
            headerName: "Distance (km)",
            type: "number",
            typeOptions: { maximumFractionDigits: 2 },
          },
        ],
        rowData: workouts.map((workout) => ({
          id: workout.id,
          label: workoutActivity(workout.activityType).label,
          cells: {
            date: workout.startDate,
            activity: workoutActivity(workout.activityType).label,
            status: workout.status === "completed" ? "Completed" : "Planned",
            duration: workout.durationMinutes,
            distance: workout.distanceKilometres ?? null,
          },
        })),
      },
    }) as View.Child<Msg>,
  );
