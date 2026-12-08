import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { WebSocket } from "ws";
import { startRelay } from "../relay/server.mjs";

test("relay authorizes invite routes and orders state for three viewers", { timeout: 8000 }, async t => {
  const { server, wss } = startRelay({ port: 0 });
  await once(server, "listening");
  t.after(() => {
    for (const socket of wss.clients) socket.terminate();
    wss.close();
    return new Promise(resolve => server.close(resolve));
  });
  const endpoint = "ws://127.0.0.1:" + server.address().port + "/party";
  const url = "https://sweetfox.st/#watch/tv/1399?s=1&e=1";

  async function viewer(name, clientId = randomUUID()) {
    const socket = new WebSocket(endpoint, { origin: "chrome-extension://" + "a".repeat(32) });
    const inbox = [];
    socket.on("message", raw => inbox.push(JSON.parse(raw)));
    await once(socket, "open");
    return {
      send(data) { socket.send(JSON.stringify({ name, clientId, url, ...data })); },
      async receive(type, match = () => true) {
        for (let attempt = 0; attempt < 60; attempt++) {
          const i = inbox.findIndex(message => message.type === type && match(message));
          if (i >= 0) return inbox.splice(i, 1)[0];
          await new Promise(resolve => setTimeout(resolve, 15));
        }
        assert.fail("No relay message of type " + type);
      },
    };
  }

  const web = new WebSocket(endpoint, { origin: "https://sweetfox.st" });
  web.on("error", () => {});
  const [, reply] = await once(web, "unexpected-response");
  assert.equal(reply.statusCode, 403);
  web.terminate();

  const hostId = randomUUID();
  const firstHost = await viewer("Host", hostId);
  firstHost.send({ type: "create", state: { playing: false, position: 8 } });
  const welcome = await firstHost.receive("welcome");
  assert.match(welcome.room, /^[A-Za-z0-9_-]{32}$/);

  const host = await viewer("Host", hostId);
  host.send({ type: "create", state: { playing: false, position: 11 } });
  const recovered = await host.receive("welcome");
  assert.equal(recovered.room, welcome.room);
  assert.equal(recovered.state.position, 8);

  const wrongEpisode = await viewer("Wrong episode");
  wrongEpisode.send({ type: "join", room: welcome.room, url: url.replace("e=1", "e=2") });
  assert.match((await wrongEpisode.receive("error")).message, /does not match/);

  const second = await viewer("Second");
  second.send({ type: "join", room: welcome.room });
  assert.equal((await second.receive("welcome")).state.position, 8);
  second.send({ type: "action", action: "seek", position: 37 });
  assert.equal((await host.receive("state")).state.version, 1);
  second.send({ type: "action", action: "play" });
  assert.equal((await host.receive("state")).state.version, 2);

  const third = await viewer("Third");
  third.send({ type: "join", room: welcome.room, color: "lilac", avatar: "owl" });
  const joined = await third.receive("welcome");
  assert.equal(joined.state.playing, true);
  assert.equal(joined.state.version, 2);
  assert.ok(joined.state.position >= 37);
  assert.equal(joined.members.length, 3);

  third.send({ type: "chat", text: "<b>Hello.</b>" });
  for (const viewer of [host, second]) {
    const message = await viewer.receive("entry", message => message.entry.kind === "chat");
    assert.equal(message.entry.text, "<b>Hello.</b>");
    assert.equal(message.entry.color, "lilac");
    assert.equal(message.entry.avatar, "owl");
  }
});
