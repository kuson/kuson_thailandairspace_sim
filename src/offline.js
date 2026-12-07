// offline.js — keep a copy of the app's own files in the browser so it opens
// without a network (sw.js). Needs https or localhost; elsewhere it does nothing.
export async function enableOffline() {
  const sw = globalThis.navigator?.serviceWorker;
  if (!sw) return;
  try {
    await sw.register("./sw.js");
    const { active } = await sw.ready;
    sw.addEventListener("message", () => { document.documentElement.dataset.offline = "ready"; });
    sw.startMessages();
    let page = [location.href];
    new PerformanceObserver((list) => {
      active.postMessage({ cache: [...page, ...list.getEntries().map((e) => e.name)] });
      page = [];
    }).observe({ type: "resource", buffered: true });
  } catch (err) {
    console.warn("[offline]", err);
  }
}
