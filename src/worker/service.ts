// Service worker: keeps one whole build for offline play and serves only from it, so files of two builds never mix.
// The build turns this file into sw.js and fills in __SHELL__. It must not import anything.
//
// An update that can read the existing saves takes over once the game is closed everywhere.
// One that cannot stays aside, even when already active, until the player accepts it.

export interface Shell {
  build: string;
  saves: string; // the save format; builds sharing it can read each other's saves
  files: Record<string, string>; // path relative to the scope -> integrity
}
// What the page may send. An older page talks to a newer worker, so keep both messages and the reply stable.
export type ServiceRequest = "status" | "accept";
export interface ServiceStatus {
  pending: boolean; // a newer build than the one served is ready
  lossy: boolean; // it cannot read the existing saves
}

interface Extendable extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface Scope {
  registration: { scope: string };
  skipWaiting(): Promise<void>;
  addEventListener(
    type: "install" | "activate",
    f: (e: Extendable) => void,
  ): void;
  addEventListener(
    type: "message",
    f: (e: Extendable & MessageEvent<ServiceRequest>) => void,
  ): void;
  addEventListener(
    type: "fetch",
    f: (
      e: Extendable & {
        request: Request;
        respondWith(r: Promise<Response>): void;
      },
    ) => void,
  ): void;
}
declare const self: Scope;
declare const __SHELL__: Shell;

const { build, saves, files } = __SHELL__,
  root = self.registration.scope,
  // Other sites may share the origin, so only names with this prefix are ever touched.
  prefix = `chronicles-of-ages|${root}|`,
  mine = `${prefix}${saves}|${build}`;

// Caches are listed in order of creation: the first one is the build being served.
const builds = async () =>
  (await caches.keys()).filter((k) => k.startsWith(prefix));
const readable = (name: string) => name.startsWith(`${prefix}${saves}|`);
const keepOnly = async (...names: string[]) => {
  for (const k of await builds())
    if (!names.includes(k)) await caches.delete(k);
};

self.addEventListener("install", (e) => {
  const store = async () => {
    try {
      const cache = await caches.open(mine);
      // The integrity refuses files of another build while a deployment is still spreading.
      await cache.addAll(
        Object.entries(files).map(
          ([path, integrity]) =>
            new Request(new URL(path, root), { cache: "reload", integrity }),
        ),
      );
    } catch (x) {
      await caches.delete(mine);
      throw x;
    }
  };
  e.waitUntil(store());
});

self.addEventListener("activate", (e) => {
  const settle = async () => {
    const [served = mine] = await builds();
    await (readable(served) ? keepOnly(mine) : keepOnly(served, mine));
  };
  e.waitUntil(settle());
});

self.addEventListener("message", (e) => {
  const answer = async () => {
    if (e.data === "accept") {
      await keepOnly(mine);
      await self.skipWaiting();
    }
    const [served = mine] = await builds();
    e.ports[0]?.postMessage({
      pending: served !== mine,
      lossy: !readable(served),
    } satisfies ServiceStatus);
  };
  e.waitUntil(answer());
});

self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET" || !request.url.startsWith(root)) return;
  const url = new URL(request.url);
  url.search = url.hash = "";
  if (url.href === `${root}index.html`) url.href = root;
  const serve = async () => {
    const [served] = await builds(),
      hit =
        served &&
        (await (
          await caches.open(served)
        ).match(url.href, {
          ignoreVary: true,
        }));
    if (!hit) return fetch(request);
    // Some hosts redirect to tidier paths, and a page load refuses a redirected response.
    return hit.redirected ? new Response(hit.body, hit) : hit;
  };
  e.respondWith(serve());
});
