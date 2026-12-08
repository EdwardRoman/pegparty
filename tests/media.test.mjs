import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import "../extension/media.js";

class TestVideo extends EventTarget {
  readyState = 4;
  isConnected = true;
  paused = true;
  playbackRate = 1;
  seeking = false;
  currentTime = 0;
  duration = 300;

  setPosition(position) {
    this.currentTime = position;
    this.seeking = true;
    this.dispatchEvent(new Event("seeking"));
  }

  finishSeek() {
    this.seeking = false;
    this.dispatchEvent(new Event("seeked"));
  }
}

function setup() {
  const actions = [];
  const media = new globalThis.PegMedia(action => actions.push(action), () => {});
  const video = new TestVideo();
  media.bind(video);
  media.receive({ type: "welcome", state: { version: 0, playing: false, position: 0 } }, "me");
  return { actions, media, video };
}

test("rapid local skips publish the final target without waiting for buffering", async () => {
  const { actions, media, video } = setup();
  video.setPosition(10);
  video.setPosition(20);
  video.setPosition(30);
  media.receive({ type: "snapshot", state: { version: 0, playing: false, position: 0 } }, "me");
  assert.equal(video.currentTime, 30);
  await delay(210);
  assert.deepEqual(actions.map(({ action, position }) => [action, position]), [["seek", 30]]);
  video.dispatchEvent(new Event("waiting"));
  video.dispatchEvent(new Event("canplay"));
  assert.equal(video.currentTime, 30);
  video.finishSeek();
  await delay(210);
  assert.equal(actions.length, 1);
});

test("remote skips do not echo and an older state cannot undo the latest target", async () => {
  const { actions, media, video } = setup();
  const remote = (version, position) => ({
    type: "state", action: "seek", actor: "other", state: { version, playing: false, position },
  });
  media.receive(remote(2, 45), "me");
  video.setPosition(45);
  media.receive(remote(1, 10), "me");
  assert.equal(video.currentTime, 45);
  video.finishSeek();
  await delay(210);
  assert.equal(actions.length, 0);
});

test("an older relay receives a position update when fast-forward ends", () => {
  const { actions, media, video } = setup();
  video.playbackRate = 2;
  video.dispatchEvent(new Event("ratechange"));
  video.currentTime = 14;
  video.playbackRate = 1;
  video.dispatchEvent(new Event("ratechange"));
  assert.deepEqual(actions.map(({ action, position }) => [action, position]), [["seek", 14]]);
  assert.equal(media.legacySpeed, false);
});

test("a local rate change survives canplay while the relay reply is in flight", () => {
  const { actions, media, video } = setup();
  media.receive({ type: "welcome", state: { version: 1, playing: false, position: 0, rate: 1 } }, "me");
  video.playbackRate = 2;
  video.dispatchEvent(new Event("ratechange"));
  video.dispatchEvent(new Event("waiting"));
  video.dispatchEvent(new Event("canplay"));
  assert.equal(video.playbackRate, 2);
  assert.equal(actions.at(-1).rate, 2);

  media.receive({ type: "state", action: "rate", actor: "me", state: { version: 2, playing: false, position: 0, rate: 2 } }, "me");
  media.receive({ type: "state", action: "rate", actor: "other", state: { version: 3, playing: false, position: 0, rate: 1 } }, "me");
  assert.equal(video.playbackRate, 1);
  video.dispatchEvent(new Event("ratechange"));
  assert.equal(actions.length, 1);
});
