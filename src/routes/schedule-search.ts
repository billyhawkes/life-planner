import { Schema } from "effect";

export const scheduleSearch = {
  search: Schema.optionalKey(Schema.String),
  sort: Schema.optionalKey(Schema.String),
};
