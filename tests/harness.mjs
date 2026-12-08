import { readFile } from "node:fs/promises";
import { join } from "node:path";
import vm from "node:vm";
import WS from "ws";

const extensionId = "ab".repeat(16);
const extensionOrigin = "chrome-extension://" + extensionId;
const requestFiles = ["config.js", "common.js", "profile.js", "panel-style.js", "media.js", "watch.js"];

function signal() {
  const listeners = [];
  return { listeners, addListener: fn => listeners.push(fn) };
}

function storage(data = {}) {
  return {
    data,
    get: async key => key === null ? { ...data } : Object.fromEntries([key].flat().map(name => [name, data[name]])),
    set: async items => { Object.assign(data, items); },
    remove: async key => { delete data[key]; },
  };
}

function call(signal, message, sender) {
  const result = signal.listeners.map(listener => new Promise((resolve, reject) => {
    try {
      const wait = listener(message, sender, resolve);
      if (wait !== true) resolve(wait);
    } catch (error) { reject(error); }
  }));
  return Promise.all(result).then(replies => replies.find(value => value !== undefined));
}

export async function chromeHarness(context, watch, build, origin, defaultName) {
  const frames = new Map();
  const runtimeMessages = signal();
  const storageSession = storage();
  const storageLocal = storage({ displayName: defaultName });
  const tabUpdate = signal();
  const tabRemove = signal();
  let nextFrame = 1;
  let nextMessage = 1;
  const replies = new Map();

  const tabs = {
    onUpdated: tabUpdate,
    onRemoved: tabRemove,
    sendMessage: async (tabId, data, target) => {
      if (tabId !== 1) throw new Error("Unexpected tab");
      const found = [...frames.values()].find(value => target.frameId === undefined ?
        value.documentId === target.documentId : value.id === target.frameId);
      if (!found) throw new Error("Frame unavailable");
      const messageId = nextMessage++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          replies.delete(messageId);
          reject(new Error("Frame stopped responding"));
        }, 1800);
        replies.set(messageId, reply => {
          clearTimeout(timer);
          replies.delete(messageId);
          resolve(reply);
        });
        found.queue.push({ data, messageId });
      });
    },
  };
  const worker = {
    chrome: { tabs, storage: { local: storageLocal, session: storageSession }, runtime: { onMessage: runtimeMessages } },
    URL, URLSearchParams, performance, crypto, fetch, AbortSignal, setTimeout, clearTimeout, setInterval, clearInterval,
    WebSocket: class extends WS {
      constructor(url) {
        super(url, { origin: extensionOrigin });
        this.on("error", () => {});
      }
      static OPEN = WS.OPEN;
    },
  };
  const sandbox = vm.createContext(worker);
  const allFiles = [...requestFiles, "worker.js", "popup.html", "popup.js", "popup.css", "manifest.json"];
  const sources = Object.fromEntries(await Promise.all(allFiles.map(async file => [file, await readFile(join(build, file), "utf8")])));
  worker.importScripts = (...files) => {
    for (const file of files) vm.runInContext(sources[file], sandbox, { filename: file });
  };
  worker.importScripts("worker.js");

  function register(frame) {
    if (!frames.has(frame)) frames.set(frame, { id: frame.parentFrame() === null ? 0 : nextFrame++, queue: [] });
    return frames.get(frame);
  }
  watch.on("framedetached", frame => frames.delete(frame));
  watch.on("framenavigated", frame => {
    const registered = register(frame);
    if (registered.url?.split("#")[0] !== frame.url().split("#")[0]) registered.queue = [];
    if (frame === watch.mainFrame()) {
      for (const listener of tabUpdate.listeners) listener(1, { url: frame.url() });
    }
  });
  watch.on("close", () => {
    for (const listener of tabRemove.listeners) listener(1);
  });

  async function dispatch({ page, frame }, op, ...args) {
    if (page === watch) {
      if (op === "get") return storageLocal.get(...args);
      const info = register(frame);
      if (op === "poll") {
        info.documentId = args[0];
        return info.queue.splice(0);
      }
      if (op === "reply") return replies.get(args[0])?.(args[1]);
      if (op === "runtime") {
        info.documentId = args[2];
        info.url = args[1];
        const sender = { frameId: info.id, url: args[1], documentId: info.documentId, tab: { id: 1 }, id: extensionId };
        return call(runtimeMessages, args[0], sender);
      }
    }
    if (page !== watch && frame.url().startsWith(origin + "/__popup/")) {
      if (op === "tabs") return tabs.sendMessage(...args);
      if (op === "get") return storageLocal.get(...args);
      if (op === "set") return storageLocal.set(...args);
    }
  }

  await context.route("**/__peg_harness", async route => {
    const req = route.request();
    const frame = req.frame();
    const { op, args } = req.postDataJSON();
    const body = await dispatch({ page: frame.page(), frame }, op, ...args).catch(() => null);
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(body ?? null) });
  });

  const init = `
  (() => {
    const url = new URL(location.href);
    if (!${JSON.stringify([origin, "http://localhost"])}.some(origin => url.origin === origin || url.origin.startsWith(origin + ":"))) return;
    const listeners = [];
    const pegCall = (op, ...args) => fetch("/__peg_harness", {
      method: "POST", body: JSON.stringify({ op, args })
    }).then(response => response.json());
    const id = ${JSON.stringify(extensionId)};
    const documentId = crypto.randomUUID();
    const deliver = data => Promise.all(listeners.map(fn => new Promise(resolve => {
      try { if (fn(data, { id }, resolve) !== true) resolve(null); } catch (error) { resolve({ error: error.message }); }
    }))).then(replies => replies.find(reply => reply !== null));
    setInterval(async () => {
      const queue = await pegCall("poll", documentId).catch(() => []);
      for (const { data, messageId } of queue || []) {
        deliver(data).then(reply => pegCall("reply", messageId, reply)).catch(() => {});
      }
    }, 30);
    window.chrome.runtime = {
      id, getManifest: () => ({ version: ${JSON.stringify(JSON.parse(sources["manifest.json"]).version)} }), sendMessage: data => pegCall("runtime", data, location.href, documentId),
      onMessage: { addListener: fn => listeners.push(fn) }
    };
    window.chrome.storage = { local: { get: key => pegCall("get", key), set: items => pegCall("set", items) } };
    window.chrome.tabs = { query: async () => [{ id: 1 }], sendMessage: (...args) => pegCall("tabs", ...args) };
  })();`;
  await context.addInitScript({ content: init + "\n" + requestFiles.map(file => sources[file]).join("\n") });
  await context.route(origin + "/__popup/*", route => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    const types = { "profile.js": "text/javascript", "popup.html": "text/html", "popup.js": "text/javascript", "popup.css": "text/css" };
    if (!types[name]) return route.fulfill({ status: 404 });
    return route.fulfill({ contentType: types[name], body: sources[name] });
  });
  return {
    session: storageSession.data,
    async popup() {
      const popup = await context.newPage();
      await popup.goto(origin + "/__popup/popup.html");
      return popup;
    },
  };
}
