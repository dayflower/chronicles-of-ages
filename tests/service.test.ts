// Runs the service worker of several builds, one after another, against stand-ins for its caches and events.

import assert from "node:assert/strict";
import test from "node:test";
import type { ServiceStatus } from "../src/worker/service.ts";

const ROOT = "https://example.test/game/";
type Listener = (e: object) => void;
const store = new Map<string, Map<string, Response>>();
let broken = false;
Object.assign(globalThis, {
  caches: {
    keys: async () => [...store.keys()],
    delete: async (k: string) => store.delete(k),
    open: async (k: string) => {
      const held = store.get(k) ?? new Map<string, Response>();
      store.set(k, held);
      return {
        addAll: async (list: Request[]) => {
          if (broken) throw new TypeError("integrity");
          for (const r of list) held.set(r.url, new Response(k));
        },
        match: async (url: string) => held.get(url)?.clone(),
      };
    },
  },
  fetch: async () => new Response("network"),
});

let count = 0;
async function worker(build: string, saves: string) {
  const on: Record<string, Listener> = {};
  Object.assign(globalThis, {
    __SHELL__: { build, saves, files: { "./": "", "assets/a.js": "" } },
    self: {
      registration: { scope: ROOT },
      skipWaiting: async () => {},
      addEventListener: (type: string, f: Listener) => {
        on[type] = f;
      },
    },
  });
  // A new query makes Node.js run the module again.
  const path = `../src/worker/service.ts?${count++}`;
  await import(path);
  const fire = async (type: string, e: object = {}) => {
    let work: Promise<unknown> = Promise.resolve();
    on[type]({
      ...e,
      waitUntil: (p: Promise<unknown>) => {
        work = p;
      },
    });
    await work;
  };
  return {
    install: () => fire("install"),
    activate: () => fire("activate"),
    ask: async (data: string) => {
      let reply: ServiceStatus | undefined;
      const port = {
        postMessage: (s: ServiceStatus) => {
          reply = s;
        },
      };
      await fire("message", { data, ports: [port] });
      return reply;
    },
    // The name of the cache that answers, "network", or null when the browser is left to it.
    get: async (url: string, method = "GET") => {
      let answer: Promise<Response> | null = null;
      on.fetch({
        request: new Request(url, { method }),
        respondWith: (r: Promise<Response>) => {
          answer = r;
        },
      });
      return (
        answer && (await (answer as Promise<Response>).then((r) => r.text()))
      );
    },
  };
}
const name = (saves: string, build: string) =>
  `chronicles-of-ages|${ROOT}|${saves}|${build}`;
const ready = async (build: string, saves: string) => {
  const w = await worker(build, saves);
  await w.install();
  await w.activate();
  return w;
};
test.beforeEach(() => {
  broken = false;
  store.clear();
  store.set("another site", new Map());
});

test("the page and its files come from the stored build, and nothing else is touched", async () => {
  const a = await ready("a", "1.1");
  for (const path of ["", "index.html", "?x=1", "assets/a.js"])
    assert.equal(await a.get(ROOT + path), name("1.1", "a"));
  assert.equal(await a.get(`${ROOT}missing.js`), "network");
  assert.equal(await a.get(ROOT, "POST"), null);
  assert.equal(await a.get("https://example.test/other/"), null);
  assert.deepEqual(await a.ask("status"), { pending: false, lossy: false });
});

test("an update that reads the same saves waits, then takes over", async () => {
  const a = await ready("a", "1.1"),
    b = await worker("b", "1.1");
  await b.install();
  assert.equal(await a.get(ROOT), name("1.1", "a"));
  assert.deepEqual(await b.ask("status"), { pending: true, lossy: false });
  await b.activate();
  assert.deepEqual([...store.keys()], ["another site", name("1.1", "b")]);
  assert.equal(await b.get(ROOT), name("1.1", "b"));
});

test("an update that cannot read the saves serves the old build until accepted", async () => {
  await ready("a", "1.1");
  await ready("b", "1.2");
  const c = await ready("c", "1.2"); // replaces the one never accepted
  assert.deepEqual(
    [...store.keys()],
    ["another site", name("1.1", "a"), name("1.2", "c")],
  );
  assert.equal(await c.get(ROOT), name("1.1", "a"));
  assert.deepEqual(await c.ask("status"), { pending: true, lossy: true });
  assert.deepEqual(await c.ask("accept"), { pending: false, lossy: false });
  assert.equal(await c.get(ROOT), name("1.2", "c"));
  assert.ok(store.has("another site"));
});

test("a failed download leaves the stored build alone", async () => {
  const a = await ready("a", "1.1"),
    b = await worker("b", "1.1");
  broken = true;
  await assert.rejects(b.install());
  assert.deepEqual([...store.keys()], ["another site", name("1.1", "a")]);
  assert.equal(await a.get(ROOT), name("1.1", "a"));
});
