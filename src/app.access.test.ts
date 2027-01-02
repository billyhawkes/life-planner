import { describe, expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { accessFetch } from "./lib/access-fetch";

const origin = "https://planner.example";

describe("Cloudflare Access in an open planner tab", () => {
  it("offers sign-in for the Cloudflare OAuth challenge on JSON requests", async () => {
    const challenge = vi.fn();
    const send = async () => Response.json({ error: "invalid_token" }, {
      status: 401,
      headers: {
        "www-authenticate": `Bearer realm="OAuth", resource_metadata="${origin}/.well-known/cloudflare-access-protected-resource/api/tasks"`,
      },
    });
    const request = accessFetch(origin, Object.assign(send, { preconnect() {} }), challenge);
    await request("/api/tasks");
    expect(challenge).toHaveBeenCalledTimes(1);
  });

  it("detects login redirects once across concurrent requests without replaying writes", async () => {
    const challenge = vi.fn();
    const redirect = Object.defineProperty(Response.error(), "type", { value: "opaqueredirect" });
    const send = vi.fn(async () => redirect);
    const request = accessFetch(origin, Object.assign(send, { preconnect() {} }), challenge);

    await Promise.all([
      request("/api/tasks", { method: "POST", body: "draft" }),
      request("/api/notes"),
    ]);

    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith("/api/tasks", {
      method: "POST", body: "draft", redirect: "manual",
    });
    expect(challenge).toHaveBeenCalledTimes(1);
  });

  it("distinguishes an HTML block page from API permission errors and external requests", async () => {
    const challenge = vi.fn();
    const blocked = new Response("", { status: 403, headers: { "content-type": "text/html" } });
    const send = vi.fn(async () => blocked)
      .mockResolvedValueOnce(Response.json({}, { status: 403 }));
    const request = accessFetch(origin, Object.assign(send, { preconnect() {} }), challenge);

    await request("/api/tasks");
    await request("https://other.example/api/tasks");
    expect(challenge).not.toHaveBeenCalled();
    expect(await request("/api/tasks")).toBe(blocked);
    expect(challenge).toHaveBeenCalledTimes(1);
  });
});
