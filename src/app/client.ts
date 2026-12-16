import { Layer } from "effect";
import { PlannerHttp } from "@/lib/api-client";
import { BudgetAccounts, BudgetQuery, CreateBudgetAccount, UpdateBudgetAccount } from "@/services/budgets/client";
import { MutateTask, TaskQuery } from "@/services/tasks/client";
import { HabitQuery, MutateHabit } from "@/services/habits/client";
import { TimelineQuery, MutateTimeline } from "@/services/timeline/client";
import { WorkoutQuery, WorkoutStatsQuery, MutateWorkout } from "@/services/workouts/client";

export const PlannerServices = Layer.mergeAll(
  TaskQuery.live,
  MutateTask.live,
  HabitQuery.live,
  MutateHabit.live,
  TimelineQuery.live,
  MutateTimeline.live,
  WorkoutQuery.live,
  WorkoutStatsQuery.live,
  MutateWorkout.live,
  BudgetQuery.live,
  BudgetAccounts.live,
  CreateBudgetAccount.live,
  UpdateBudgetAccount.live,
);

export const PlannerClientLive = PlannerServices.pipe(Layer.provide(PlannerHttp.live));
