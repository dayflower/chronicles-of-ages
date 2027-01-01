// The page's side of the service worker: registration, and updates the player agrees to.

import type { ServiceRequest, ServiceStatus } from "./service.ts";

let registration: ServiceWorkerRegistration | null = null;

// The newest build that is ready. It may already be active and still serve an older one.
const newest = () => registration?.waiting ?? registration?.active ?? null;
const send = (worker: ServiceWorker, message: ServiceRequest) =>
  new Promise<ServiceStatus>((res) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => {
      port1.close();
      res(data);
    };
    worker.postMessage(message, [port2]);
  });

// Calls back whenever a newer build is found to be ready.
export async function installApp(onUpdate: (s: ServiceStatus) => void) {
  // The dev server has no sw.js, and keeping its files would hide every edit.
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  const report = async () => {
    const worker = newest();
    if (!worker) return;
    const status = await send(worker, "status");
    if (status.pending) onUpdate(status);
  };
  try {
    const r = await navigator.serviceWorker.register("sw.js", {
      updateViaCache: "none",
    });
    registration = r;
    const follow = (w: ServiceWorker | null) =>
      w?.addEventListener("statechange", () => {
        if (w.state === "installed") report();
      });
    follow(r.installing);
    r.addEventListener("updatefound", () => follow(r.installing));
    // An installed app may stay open for days without loading its page again.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") lookForUpdate();
    });
    await report();
  } catch {
    /* blocked or unsupported: the game plays on as an ordinary page */
  }
}
export const lookForUpdate = () => {
  registration?.update().catch(() => {}); // most likely offline
};

// Switches to the newest build and loads the page again.
export async function acceptUpdate() {
  const worker = newest();
  if (!worker) return;
  const active = new Promise<void>((res) => {
    const check = () => {
      if (worker.state === "activated" || worker.state === "redundant") res();
    };
    worker.addEventListener("statechange", check);
    check();
  });
  await send(worker, "accept");
  await active;
  location.reload();
}
