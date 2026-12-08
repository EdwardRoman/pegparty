import { readFile, writeFile, mkdir, cp } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  relay: { type: "string", default: "ws://127.0.0.1:8787/party" },
  fixture: { type: "string" },
  "fixture-frame": { type: "string" },
  out: { type: "string", default: "dist/extension" },
} });
const relay = new URL(values.relay);
const loopback = url => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
if ((relay.protocol !== "wss:" && !(relay.protocol === "ws:" && loopback(relay))) ||
    relay.username || relay.password || relay.search || relay.hash || relay.pathname !== "/party") {
  throw new Error("Use wss://host/party or a loopback ws://host:port/party address.");
}
const origins = ["https://sweetfox.st"];
if (values.fixture) {
  const fixture = new URL(values.fixture);
  if (!loopback(fixture) || fixture.protocol !== "http:" || fixture.href !== fixture.origin + "/") {
    throw new Error("The test fixture must be an HTTP loopback origin.");
  }
  origins.push(fixture.origin);
}
const frameOrigins = ["https://player.vidqueen.st"];
if (values["fixture-frame"]) {
  const frame = new URL(values["fixture-frame"]);
  if (!values.fixture || !loopback(frame) || frame.protocol !== "http:" || frame.href !== frame.origin + "/") {
    throw new Error("A fixture frame requires a fixture build and an HTTP loopback origin.");
  }
  frameOrigins.push(frame.origin);
}
const manifest = JSON.parse(await readFile(new URL("../extension/manifest.json", import.meta.url)));
const matchPatterns = list => [...new Set(list.map(origin => {
    const url = new URL(origin);
    return url.protocol + "//" + url.hostname + "/*";
}))];
const files = ["config.js", "common.js", "profile.js", "theme.js", "panel-style.js", "player-view.js", "media.js", "watch.js"];
manifest.content_scripts = [
  { matches: matchPatterns(origins), js: files, run_at: "document_start" },
  { matches: matchPatterns(frameOrigins).map(pattern => pattern.replace(/\*$/, "embed/*")), js: files, run_at: "document_start", all_frames: true },
];
const health = new URL("/health", relay);
health.protocol = relay.protocol === "wss:" ? "https:" : "http:";
manifest.host_permissions = [...new Set([
  "https://api.github.com/*", health.protocol + "//" + health.hostname + "/*",
])];
manifest.content_security_policy = {
  extension_pages: "script-src 'self'; object-src 'self'; connect-src " + [relay.origin, health.origin, "https://api.github.com"].join(" ") + ";",
};
const out = resolve(values.out);
await mkdir(out, { recursive: true });
await cp(new URL("../extension/", import.meta.url), out, { recursive: true });
await writeFile(resolve(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
const logo = (await readFile(new URL("../extension/icons/48.png", import.meta.url))).toString("base64");
await writeFile(resolve(out, "config.js"),
  "globalThis.PEG_CONFIG = " + JSON.stringify({ relay: relay.href, health: health.href, origins, frameOrigins, logo }) + ";\n");
console.log("Load unpacked from " + out);
