import {
  Activity,
  Bike,
  Dumbbell,
  Footprints,
  Mountain,
  Waves,
} from "@krak-stack/registry/lucide-effect";
import { workoutActivity } from "@/services/workouts/activities";

const icons = {
  activity: Activity,
  bike: Bike,
  dumbbell: Dumbbell,
  footprints: Footprints,
  mountain: Mountain,
  waves: Waves,
};

export const workoutActivityIcon = (activity: string) =>
  icons[workoutActivity(activity).icon];
