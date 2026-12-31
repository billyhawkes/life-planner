import { workoutStatsFor } from "@/services/workouts/client/queries";
import { Loading } from "@krak-stack/registry/loading/html";
import { Schema } from "effect";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "@/components/effectcn/button";
import { PlannerRoute } from "@/router";
import { RefreshWorkouts, WorkoutStatsQuery } from "@/services/workouts/client";
import { StatsSearch } from "@/routes/workouts/route";
import { StatsView } from "@/services/workouts/client/components/view";

const Message = UiSchema.TaggedEnum({
  Filter: { search: StatsSearch },
  Open: { key: Schema.String },
  Close: { key: Schema.String },
  Retry: {},
});

export const WorkoutsPage = Html.component({
  name: "WorkoutsPage",
  restore: false,
  props: Schema.Struct({ route: PlannerRoute.cases.workouts, today: Schema.String, timeZone: Schema.String }),
  slots: ["notices"],
  model: Schema.NullOr(Schema.String),
  message: Message,
  queries: {
    stats: {
      query: WorkoutStatsQuery,
      dropPrevious: true,
      restore: false,
      args: ({ props }) => workoutStatsFor(props.route, props.today),
    },
  },
}).make({
  init: () => null,
  update: {
    Open: (_, { key }) => key,
    Close: ($, { key }) => $.model === key ? null : $.model,
    Retry: ($) => $.run(RefreshWorkouts.make({})),
    Filter: ($, { search }) => $.run(
      Router.patchSearch(PlannerRoute, $.props.route, search, { history: "push" }).pipe(Command.asNoop),
    ),
  },
  view: (h, openMenu) => {
    const { stats } = h.queries;
    if (stats._tag !== "Success") {
      return h.div.class("grid gap-4 pt-4").children(
        h.slots.notices,
        stats._tag === "Failure"
          ? h.div.class("flex flex-wrap items-center gap-3").children(
              h.p.attr("role", "alert").children("Could not load workouts."),
              Button(h, { onPress: Message.Retry() }).children("Try again"),
            )
          : Loading(h, { props: { variant: "inline", label: "Loading…" } }),
      );
    }
    return StatsView(h, stats.value, h.props.route.search, (search) => Message.Filter({ search }), {
      openMenu,
      menuOpened: (key) => Message.Open({ key }),
      menuClosed: (key) => Message.Close({ key }),
    }, h.props.timeZone, h.slots.notices);
  },
});
