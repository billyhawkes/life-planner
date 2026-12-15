export const workoutActivities = [
  { value: "running", label: "Running", icon: "footprints" },
  { value: "cycling", label: "Cycling", icon: "bike" },
  { value: "walking", label: "Walking", icon: "footprints" },
  { value: "hiking", label: "Hiking", icon: "mountain" },
  { value: "swimming", label: "Swimming", icon: "waves" },
  { value: "strength-training", label: "Strength Training", icon: "dumbbell" },
  { value: "traditional-strength-training", label: "Traditional Strength Training", icon: "dumbbell" },
  { value: "functional-strength-training", label: "Functional Strength Training", icon: "dumbbell" },
  { value: "rowing", label: "Rowing", icon: "waves" },
  { value: "yoga", label: "Yoga", icon: "activity" },
  { value: "pilates", label: "Pilates", icon: "activity" },
  { value: "elliptical", label: "Elliptical", icon: "activity" },
  { value: "high-intensity-interval-training", label: "High Intensity Interval Training", icon: "activity" },
  { value: "other", label: "Other", icon: "activity" },
] as const;

export const defaultWorkoutActivity = workoutActivities[0];

const activityKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export const findWorkoutActivity = (value: string) =>
  workoutActivities.find((activity) => activityKey(activity.value) === activityKey(value));

export const workoutActivity = (value: string) =>
  findWorkoutActivity(value) ?? { value, label: value, icon: "activity" as const };

export const workoutActivityChoices = (stored: readonly string[]) =>
  [...new Map([...workoutActivities, ...stored.map(workoutActivity)].map(
    (activity) => [activity.value, activity] as const,
  )).values()];
