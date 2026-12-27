// `bun run dev` prepares the pinned workerd provider, client assets and local
// kind state. The full Bun/PostgreSQL deployment lives in alchemy.bun.ts.
export { default } from "./workerd/stack.ts";
