import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright-core";
import { startRelay } from "../relay/server.mjs";
import { startFixture } from "../fixture/server.mjs";
import { chromeHarness } from "./harness.mjs";

const executablePath = process.env.CHROMIUM_BIN || "/usr/bin/chromium";
const wait = (page, callback, arg) => page.waitForFunction(callback, arg, { timeout: 10_000 });
const until = async (fn, message = "Condition timed out") => {
  const end = Date.now() + 10_000;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  assert.fail(message);
};
const shadow = page => page.locator("#pegparty-root");
const pane = page => shadow(page).getByRole("region", { name: "PegParty chat" });
const video = scope => scope.locator("video[data-peg-fixture]");
const playing = (scope, expected) => until(() => video(scope).evaluate((v, value) => v.paused === !value, expected), "Playback state did not synchronize");
const position = (scope, expected) => until(() => video(scope).evaluate((v, value) => Math.abs(v.currentTime - value) < 1.8, expected), "Video position did not synchronize");
const connected = page => pane(page).getByText("Connected", { exact: true }).waitFor();
const activity = page => shadow(page).locator(".activity");

async function post(page, text) {
  await pane(page).getByRole("textbox", { name: "Message" }).fill(text);
  await pane(page).getByRole("button", { name: "Send", exact: true }).click();
}

async function toggleDrawer(page) {
  const hide = page.getByRole("button", { name: "Hide chat" });
  assert.equal(await hide.getAttribute("aria-expanded"), "true");
  await hide.click();
  const show = page.getByRole("button", { name: "Show chat" });
  assert.equal(await show.getAttribute("aria-expanded"), "false");
  await pane(page).waitFor({ state: "hidden" });
  await show.click();
  await pane(page).waitFor();
}

test("two independent Chromium profiles synchronize native media, chat, reconnect and fullscreen", { timeout: 125_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), "pegparty-test-"));
  const contexts = [];
  const frameServer = await startFixture({ port: 0 });
  const frameOrigin = "http://localhost:" + frameServer.address().port;
  const site = await startFixture({ port: 0, frameOrigin });
  const origin = "http://127.0.0.1:" + site.address().port;
  const { server, wss } = startRelay({ port: 0, fixtureOrigin: origin });
  t.after(async () => {
    await Promise.allSettled(contexts.map(context => context.close()));
    for (const client of wss.clients) client.terminate();
    wss.close();
    await Promise.all([server, site, frameServer].map(s => new Promise(resolve => {
      s.close(resolve);
      s.closeAllConnections();
    })));
    await rm(root, { recursive: true, force: true });
  });
  if (!server.listening) await once(server, "listening");
  let firstAttemptRejected = false;
  server.prependOnceListener("upgrade", (req, socket) => {
    firstAttemptRejected = true;
    socket.destroy();
  });
  const extension = join(root, "unpacked");
  execFileSync(process.execPath, ["scripts/build.mjs", "--fixture", origin, "--fixture-frame", frameOrigin,
    "--relay", "ws://127.0.0.1:" + server.address().port + "/party", "--out", extension]);
  const errors = [];

  async function profile(name, strictAutoplay) {
    const context = await chromium.launchPersistentContext(join(root, name), {
      executablePath,
      headless: !process.env.PEGPARTY_HEADED,
      viewport: { width: 1400, height: 900 },
      args: [
        "--no-sandbox", "--disable-dev-shm-usage", "--no-proxy-server",
        "--autoplay-policy=" + (strictAutoplay ? "document-user-activation-required" : "no-user-gesture-required"),
      ],
    });
    contexts.push(context);
    await context.route("https://api.github.com/repos/EdwardRoman/pegparty/releases/latest", route => route.fulfill({
      json: { tag_name: "v1.0.0" },
      headers: { "Access-Control-Allow-Origin": "*" },
    }));
    await context.addInitScript(() => {
      window.pegNotesPlayed = 0;
      const oscillator = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () {
        window.pegNotesPlayed++;
        return oscillator.call(this);
      };
    });
    context.setDefaultTimeout(10_000);
    context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
    const page = context.pages()[0];
    const harness = await chromeHarness(context, page, extension, origin, name);
    return { context, harness, page };
  }

  const alice = await profile("Alice", false);
  const bob = await profile("Bob", true);
  const a = alice.page;
  const b = bob.page;

  async function create(url) {
    await a.goto(url);
    const framed = url.includes("mode=frame");
    const scope = framed ? a.frameLocator("iframe") : a;
    await until(() => video(scope).evaluate(v => v.readyState >= 2), "Fixture video did not load");

    await scope.getByRole("button", { name: "Play / pause" }).click();
    const popup = await alice.harness.popup();
    if (framed) await until(async () => await popup.locator("#hint").innerText() === "", "Player frame did not attach");
    await popup.locator("#version").getByText(/^Version /).waitFor();
    await popup.getByText("Version 1.0.0 is available.").waitFor();
    assert.equal(await popup.getByRole("link", { name: /View release/ }).getAttribute("href"),
      "https://github.com/EdwardRoman/pegparty/releases/latest");
    await popup.getByRole("combobox", { name: "Name color" }).selectOption("mint");
    await popup.getByRole("combobox", { name: "Avatar" }).selectOption("fox");
    await popup.getByRole("button", { name: "Save profile" }).click();
    await popup.getByText("Profile saved.").waitFor();
    await popup.getByRole("button", { name: "Create Party" }).click();
    await popup.getByText("Connected", { exact: true }).waitFor();
    await connected(a);
    await alice.context.grantPermissions(["clipboard-read"], { origin });
    await popup.getByRole("button", { name: "Copy invite link" }).click();
    await popup.locator("#feedback").filter({hasText:/copied|Ctrl\+C/}).waitFor({timeout:5000});
    const manual = popup.getByRole("textbox", { name: "Invite link" });
    const link = await manual.isVisible() ? await manual.inputValue() : await popup.evaluate(() => navigator.clipboard.readText());
    assert.match(link, /&pegparty=[a-z0-9_-]{32}$/i);
    await popup.close();
    return link;
  }

  const invite = await create(origin + "/watch");
  assert.equal(firstAttemptRejected, true);
  await b.goto(invite);
  await connected(b);
  assert.equal(b.url(), origin + "/watch");
  await b.getByRole("button", { name: "Click to start playback" }).waitFor();
  await playing(b, false);
  await b.getByRole("button", { name: "Click to start playback" }).click();
  await playing(b, true);
  await pane(a).getByText("2 members").click();
  await pane(a).getByText("Alice (you)", { exact: true }).waitFor();
  await pane(a).getByText("Bob", { exact: true }).waitFor();
  await wait(a, () => window.pegNotesPlayed >= 2);

  await b.getByRole("button", { name: "Play / pause" }).click();
  await playing(a, false);
  await pane(a).getByText("Bob paused playback.", { exact: true }).waitFor();
  await a.getByRole("slider", { name: "Seek" }).press("End");
  await position(b, 85);
  await b.getByRole("slider", { name: "Seek" }).press("Home");
  await position(a, 0);
  await pane(a).getByText("Bob seeked to 0:00.", { exact: true }).waitFor();
  await a.getByRole("button", { name: "Play / pause" }).click();
  await playing(b, true);
  await post(a, "Hi from Alice");
  await pane(b).getByText("Hi from Alice", { exact: true }).waitFor();
  const styled = pane(b).locator(".chat").filter({ hasText: "Hi from Alice" });
  assert.equal(await styled.locator(".avatar").textContent(), "🦊");
  assert.equal(await styled.locator(".profile-name").evaluate(el => getComputedStyle(el).color), "rgb(160, 232, 197)");
  await wait(b, () => window.pegNotesPlayed >= 2);
  await post(b, "<b>Hi from Bob</b>");
  await pane(a).getByText("<b>Hi from Bob</b>", { exact: true }).waitFor();
  assert.equal(await activity(a).filter({ hasText: "paused playback." }).count(), 1);
  assert.equal(await activity(a).filter({ hasText: "seeked to" }).count(), 2);

  const skip = a.getByRole("button", { name: "Skip 10 seconds" });
  const beforeSkip = await video(a).evaluate(v => v.currentTime);
  await skip.focus();
  for (let i = 0; i < 3; i++) await a.keyboard.press("Enter");
  await position(b, beforeSkip + 30);
  const speed = b.getByRole("button", { name: "Toggle 2× speed" });
  await speed.click();
  await until(() => video(a).evaluate(v => v.playbackRate === 2), "Fast-forward speed did not reach the host");
  await speed.click();
  await until(() => video(a).evaluate(v => v.playbackRate === 1), "Normal speed did not reach the host");

  await b.getByRole("button", { name: "Close chat" }).click();
  await b.getByRole("button", { name: "Open PegParty chat" }).click();
  await b.getByRole("button", { name: "Player fullscreen", exact: true }).click();
  await wait(b, () => document.fullscreenElement?.id === "fixture-player");
  await pane(b).getByText("Connected", { exact: true }).waitFor();
  await toggleDrawer(b);
  const messageField = pane(b).getByRole("textbox", { name: "Message" });
  await messageField.pressSequentially("Chat in fullscreen");
  await messageField.press("ArrowLeft");
  assert.equal(await messageField.inputValue(), "Chat in fullscreen");
  assert.equal(await b.locator("body").getAttribute("data-shortcut"), null);
  await messageField.press("Enter");
  await pane(a).getByText("Chat in fullscreen", { exact: true }).waitFor();
  await b.getByRole("button", { name: "Hide chat" }).click();
  await post(a, "Fullscreen overlay");
  await shadow(b).locator("#toasts").getByText("Fullscreen overlay").waitFor();
  await b.getByRole("button", { name: "Show chat" }).click();
  await shadow(b).locator("#toasts").waitFor({ state: "hidden" });
  await b.evaluate(() => document.exitFullscreen());
  await b.getByRole("button", { name: "Video-only fullscreen" }).click();
  await wait(b, () => document.fullscreenElement?.tagName === "VIDEO" && !document.querySelector("#pegparty-root"));
  await b.evaluate(() => document.exitFullscreen());
  await connected(b);

  let disconnected = false;
  const upgrades = (req, socket) => {
    if (disconnected && req.url === "/party") socket.destroy();
  };
  server.prependListener("upgrade", upgrades);
  disconnected = true;
  // Interrupt only the guest, so the host can change the authoritative state.
  [...wss.clients].at(-1).terminate();
  await pane(b).getByText("Reconnecting…", { exact: true }).waitFor();
  const seek = a.getByRole("slider", { name: "Seek" });
  const seekBox = await seek.boundingBox();
  await seek.click({ position: { x: seekBox.width / 2, y: seekBox.height / 2 } });
  const seekTime = Number(await seek.inputValue());
  assert.ok(seekTime > 30 && seekTime < 55);
  await activity(a).filter({ hasText: "Alice seeked to 0:" + seekTime }).waitFor();
  disconnected = false;
  await connected(a);
  await connected(b);
  server.removeListener("upgrade", upgrades);

  await b.reload();
  await connected(b);
  await pane(b).getByText("Chat in fullscreen", { exact: true }).waitFor();
  const timeA = await video(a).evaluate(v => v.currentTime);
  await position(b, timeA);
  if (await b.getByRole("button", { name: "Click to start playback" }).isVisible()) {
    await b.getByRole("button", { name: "Click to start playback" }).click();
  }
  await playing(b, true);
  await a.getByRole("button", { name: "Play / pause" }).click();
  await playing(b, false);

  await b.getByRole("button", { name: "Replace video" }).click();
  const pausedAt = await video(a).evaluate(v => v.currentTime);
  assert.ok(pausedAt > 30);
  await position(b, pausedAt);
  await b.getByRole("button", { name: "Resync" }).click();
  await position(b, pausedAt);
  const notesBeforeLeave = await a.evaluate(() => window.pegNotesPlayed);
  await b.getByRole("button", { name: "Leave", exact: true }).click();
  await wait(a, notes => window.pegNotesPlayed > notes, notesBeforeLeave);
  await pane(a).getByText("1 member", { exact: true }).waitFor();
  await pane(b).waitFor({ state: "hidden" });
  await a.getByRole("button", { name: "Leave", exact: true }).click();

  const frameInvite = await create(origin + "/watch?mode=frame");
  await b.goto(frameInvite);
  await connected(b);
  const bf = b.frameLocator("iframe");
  const af = a.frameLocator("iframe");
  await bf.getByRole("button", { name: "Click to start playback" }).waitFor();
  await bf.getByRole("button", { name: "Click to start playback" }).click();
  await playing(bf, true);
  await bf.getByRole("button", { name: "Play / pause" }).click();
  await playing(af, false);
  await af.getByRole("slider", { name: "Seek" }).press("End");
  await position(bf, 85);
  await bf.getByRole("button", { name: "Player fullscreen", exact: true }).click();
  await pane(bf).getByText("Connected", { exact: true }).waitFor();
  await toggleDrawer(bf);
  const framedMessage = pane(bf).getByRole("textbox", { name: "Message" });
  await framedMessage.pressSequentially("Chat inside the player frame");
  await framedMessage.press("ArrowLeft");
  assert.equal(await bf.locator("body").getAttribute("data-shortcut"), null);
  await framedMessage.press("Enter");
  await pane(a).getByText("Chat inside the player frame", { exact: true }).waitFor();
  await b.evaluate(() => document.exitFullscreen());
  await b.getByRole("button", { name: "Fullscreen iframe" }).click();
  await toggleDrawer(bf);
  await post(bf, "Chat with the iframe fullscreen");
  await pane(a).getByText("Chat with the iframe fullscreen", { exact: true }).waitFor();
  await bf.getByRole("button", { name: "Leave", exact: true }).click();
  assert.deepEqual(errors, []);
});
