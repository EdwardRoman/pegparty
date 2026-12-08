import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export async function startFixture({ host = "127.0.0.1", port = 8710, frameOrigin } = {}) {
  const [script, style, video] = await Promise.all(["player.js", "style.css", "clip.mp4"].map(file =>
    readFile(new URL(file, import.meta.url))));
  const player = `<section id="fixture-player" aria-label="Fixture player">
    <video data-peg-fixture src="/clip.mp4" controls playsinline preload="auto"></video>
    <div class="controls">
      <button id="toggle">Play / pause</button>
      <button id="skip">Skip 10 seconds</button>
      <button id="speed">Toggle 2× speed</button>
      <label>Seek <input id="seek" type="range" min="0" max="85" step="1" value="0"></label>
      <button id="fullscreen">Player fullscreen</button>
      <button id="native-fullscreen">Video-only fullscreen</button>
      <button id="replace">Replace video</button>
    </div>
  </section>`;
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/clip.mp4") {
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
      const headers = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes" };
      const start = range ? Number(range[1]) : 0;
      const end = range?.[2] ? Math.min(Number(range[2]), video.length - 1) : video.length - 1;
      if (start > end) {
        res.writeHead(416, { "Content-Range": "bytes */" + video.length });
        return res.end();
      }
      if (range) headers["Content-Range"] = "bytes " + start + "-" + end + "/" + video.length;
      res.writeHead(range ? 206 : 200, { ...headers, "Content-Length": end - start + 1 });
      return res.end(video.subarray(start, end + 1));
    }
    if (url.pathname === "/player.js" || url.pathname === "/style.css") {
      const js = url.pathname === "/player.js";
      res.writeHead(200, { "Content-Type": js ? "text/javascript" : "text/css" });
      return res.end(js ? script : style);
    }
    const isEmbed = url.pathname === "/embed/movie/42";
    if (url.pathname !== "/watch" && !isEmbed) {
      res.writeHead(404);
      return res.end();
    }
    const framed = !isEmbed && url.searchParams.get("mode") === "frame" && frameOrigin;
    const body = framed ?
      `<div id="fixture-player"><iframe title="Fixture player frame" src="${new URL("/embed/movie/42", frameOrigin)}" allow="autoplay; fullscreen" allowfullscreen></iframe></div><button id="frame-fullscreen">Fullscreen iframe</button>` :
      player;
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>PegParty video fixture</title><link rel="stylesheet" href="/style.css">
      <body class="${isEmbed ? "embed" : ""}"><main>${isEmbed ? "" : "<h1>PegParty video fixture</h1>"}
      ${body}</main><script src="/player.js"></script></body></html>`);
  });
  await new Promise((resolve, reject) => server.listen(port, host, resolve).once("error", reject));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const framePort = Number(process.env.FRAME_PORT || 8711);
  await startFixture({ host: "127.0.0.1", port: framePort });
  const site = await startFixture({ port: Number(process.env.FIXTURE_PORT || 8710), frameOrigin: "http://localhost:" + framePort });
  console.log("Fixture listening at http://127.0.0.1:" + site.address().port + "/watch (add ?mode=frame for iframe)");
}
