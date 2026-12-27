import { type Cause, Context, Effect, type Stream } from "effect";
import { SqlClient } from "effect/sql";

export class AssetStore extends Context.Service<AssetStore, {
  get: (id: string) => Effect.Effect<Stream.Stream<Uint8Array, Cause.UnknownError> | null, Cause.UnknownError>;
  put: (id: string, data: ArrayBuffer) => Effect.Effect<void, Cause.UnknownError>;
  remove: (id: string) => Effect.Effect<void, Cause.UnknownError>;
}>()("AssetStore") {}

export interface Asset {
  id: string;
  name: string;
  mimeType: string;
  byteSize: number;
  checksum: string;
  createdAt: string;
  updatedAt: string;
  published: number;
}

export const getAsset = Effect.fn("Assets.get")(function* (id: string, pending = false) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<Asset>`SELECT id, name, mime_type AS mimeType, byte_size AS byteSize,
    checksum, created_at AS createdAt, updated_at AS updatedAt, published
    FROM assets WHERE id = ${id} AND (published OR ${Number(pending)})`;
  return row;
});
