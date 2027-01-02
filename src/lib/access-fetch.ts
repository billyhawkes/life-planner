// A tab can outlive its Access session. Following the login redirect in fetch
// would turn it into a cross-origin network error before we could offer sign-in.
export const accessFetch = (origin: string, send: typeof fetch, onChallenge: () => void) => {
  let prompted = false;
  const request = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input, origin);
    if (url.origin !== origin || !url.pathname.startsWith("/api/")) return send(input, init);

    const response = await send(input, { ...init, redirect: "manual" });
    if (!prompted && (
      response.type === "opaqueredirect" ||
      (response.status === 401 && response.headers.get("www-authenticate")
        ?.includes("/.well-known/cloudflare-access-protected-resource")) ||
      response.headers.get("cf-mitigated") === "challenge" ||
      ((response.status === 401 || response.status === 403) &&
        response.headers.get("content-type")?.startsWith("text/html"))
    )) {
      prompted = true;
      onChallenge();
    }
    return response;
  };
  return Object.assign(request, { preconnect: send.preconnect });
};
