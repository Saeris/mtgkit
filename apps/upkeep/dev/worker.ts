// The Worker's side of a Terrarium sandbox, while developing. `@saeris/terrarium/vite` points the dev server's own Node process at the sandbox, but this app's server code runs in workerd, where nothing that patches Node reaches. So the Worker's own `fetch` asks the sandbox first, the way Terrarium's interceptor for Node does (its control API's `/_proxy`): the sandbox answers for the addresses it owns (each PDS, plc.directory, a handle's lookup), and says which are not its own, and those go to the network as before. dev/sandbox.ts puts this at the top of the Worker's entry, in development only.

// A request the sandbox is asked to answer carries the address it was for in this header, and an answer carries the other when the address is not the sandbox's.
const ASKED = "x-terrarium-url";
const UNOWNED = "x-terrarium-unowned";

// This machine: the sandbox's own control API, and whatever else is being developed here.
const isLoopback = (hostname: string): boolean =>
  hostname === "localhost" ||
  hostname.endsWith(".localhost") ||
  hostname.startsWith("127.") ||
  hostname === "[::1]";

/** Sends this Worker's requests through the sandbox whose control API is at `control`. */
export const enter = (control: string): void => {
  const network = globalThis.fetch;
  globalThis.fetch = async (input, init): Promise<Response> => {
    const request = new Request(input, init);
    if (isLoopback(new URL(request.url).hostname)) {
      return network(request);
    }
    const headers = new Headers(request.headers);
    headers.set(ASKED, request.url);
    const answer = await network(`${control}/_proxy`, {
      method: request.method,
      headers,
      // As the sandbox answers it: an OAuth sign-in is a chain of redirects, each of which its caller has to see.
      redirect: "manual",
      body: request.body && (await request.clone().arrayBuffer())
    });
    return answer.headers.has(UNOWNED) ? network(request) : answer;
  };
};
