// Vite loads these paths before application aliases are available.
export const navigationPaths = {
  dashboard: "/",
  day: "/day",
  week: "/week",
  calendar: "/calendar",
  notes: "/notes",
  note: "/notes/:id",
  tasks: "/tasks",
  task: "/tasks/:id/edit",
  workouts: "/workouts",
  budgets: "/budgets",
  budgetImport: "/budgets/import",
  projects: "/projects",
  project: "/projects/:id",
} as const;
