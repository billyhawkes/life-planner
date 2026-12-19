import { BunServices } from "@effect/platform-bun";
import { PgMigrator } from "@effect/sql-pg";
import { Effect } from "effect";
import { Migrator } from "effect/sql";
import workouts from "./001_workouts";
import habits from "./002_habits";
import habitIcons from "./003_habit_icons";
import lucideHabitIcons from "./004_lucide_habit_icons";
import removeSparklesHabitIcon from "./005_remove_sparkles_habit_icon";
import timeline from "./006_timeline";
import weeklyTimeGoals from "./007_weekly_time_goals";
import timeGoalTypes from "./008_time_goal_types";
import tasks from "./009_tasks";
import goals from "./010_goals";
import archiveTimeGoals from "./011_archive_time_goals";
import projects from "./012_projects";
import budgets from "./015_budgets";
import notes from "./024_notes";
import taskAndProjectUpdates from "./033_task_and_project_updates";
import taskTypeImprovement from "./034_task_type_improvement";

export const migrate = PgMigrator.run({
  loader: Migrator.fromRecord({
    "001_workouts": workouts,
    "002_habits": habits,
    "003_habit_icons": habitIcons,
    "004_lucide_habit_icons": lucideHabitIcons,
    "005_remove_sparkles_habit_icon": removeSparklesHabitIcon,
    "006_timeline": timeline,
    "007_weekly_time_goals": weeklyTimeGoals,
    "008_time_goal_types": timeGoalTypes,
    "009_tasks": tasks,
    "010_goals": goals,
    "011_archive_time_goals": archiveTimeGoals,
    "012_projects": projects,
    // Earlier planner deployments used IDs 13 and 14 for project experiments.
    "015_budgets": budgets,
    // Earlier planner deployments used IDs 16 through 23 for budget changes.
    "024_notes": notes,
    // IDs 25 through 32 were local drafts of this migration.
    "033_task_and_project_updates": taskAndProjectUpdates,
    "034_task_type_improvement": taskTypeImprovement,
  }),
}).pipe(Effect.provide(BunServices.layer));
