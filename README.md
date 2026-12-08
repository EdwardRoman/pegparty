# PegParty

PegParty is a Manifest V3 extension for synchronized viewing and chat on SweetFox. Each browser plays its own video using SweetFox’s normal controls. The relay carries playback state, display names, and chat.

For a hosted relay, follow the [GitHub and Render deployment guide](DEPLOY.md).

## Run the relay and build the extension

Install Node.js 22 or newer. In the project directory, run:

```sh
npm ci
npm run relay
```

The default local relay listens on `ws://127.0.0.1:8787/party`. Run `npm run build` to generate a matching local extension at `dist/extension`. The hosted download already points to `wss://pegparty.onrender.com/party`.

1. In **Chrome**, open `chrome://extensions`. In **Edge**, open `edge://extensions`.
2. Enable **Developer mode**, select **Load unpacked**, and choose the generated `dist/extension` directory. Pin PegParty from the browser’s extensions menu.
3. Reload any SweetFox tabs that were open during installation. Use Chrome or Edge 120 or newer.

### Connect from different networks

Both viewers must use a build pointing at the same hosted relay. Deploy the project to a machine with a public hostname, run `npm ci --omit=dev`, and keep `npm run relay` running under your host’s process manager. Terminate TLS at a reverse proxy with WebSocket upgrade support. For example, if Caddy and the relay share a machine, a Caddyfile can contain:

```caddyfile
party.example.com {
  reverse_proxy 127.0.0.1:8787
}
```

Point the hostname at that machine and allow Caddy to obtain a trusted certificate. Leave the internal relay on loopback in this layout. If running behind a container platform’s own HTTPS proxy, set `HOST` and `PORT` as required by that platform. Forward the `/party` WebSocket path unchanged. `https://party.example.com/health` should return `PegParty relay`.

```sh
npm run build -- --relay wss://party.example.com/party
```

Share the rebuilt extension directory with the second viewer. After rebuilding an existing install, use the browser’s **Reload** button for the extension and reload the watch tab. The relay address is compiled into the build and its extension-page Content Security Policy. Invite links carry a random 192-bit party ID and the watch URL. They use the relay configured on each viewer’s device.

Anyone with the invite and a matching relay can join. Share invitations and relay access with the intended viewers. This is a small in-memory relay. It retains up to 60 recent chat and activity entries per party, clears empty parties after about 30 minutes, and loses all parties on process restart. The relay operator can read the room traffic. Optional `PEGPARTY_EXTENSION_ORIGINS` is a comma-separated allowlist of `chrome-extension://<id>` origins for a private deployment. Include both viewers’ actual unpacked extension IDs if you use it.

## Two-person test

1. Open the same SweetFox title using **Direct / VidQueen**. On the host, use the player until the video is ready. In PegParty, save a display name, click **Create Party**, wait for **Connected**, then click **Copy invite link**.
2. On the guest’s browser, install the matching build and save a display name. Open the copied URL. The watch route should load and PegParty should join automatically. If **Click to start playback** appears, click it in the player. Each viewer may need to make their own normal source or access choices.
3. Take turns playing, pausing, and skipping with the player controls. If your relay is on 0.1.1 or later, try holding to fast-forward, then releasing to return the party to normal speed. Expand the member list and exchange a chat message in each direction. Use the arrow on the right edge in player fullscreen to slide chat out and back in.
4. Briefly disconnect the guest’s network while the host stays connected. Change playback on the host. Restore the guest’s connection and check that the shared state returns. **Resync** requests a fresh position and playback state. Use **Leave** to leave explicitly.

## Chat profiles and updates

Open the extension menu to pick any name color and upload a PNG, JPEG, WebP, GIF, or AVIF avatar. PegParty crops the image to a small square for chat. Click **Save profile** to share your appearance. The menu also shows the installed version and links to GitHub when a newer release is available. If PegParty reports that the relay needs an update, deploy the updated relay before sharing uploaded avatars and custom name colors.

Expand **Theme** in the extension menu to choose a palette and an accent color. The palette changes the popup and chat surfaces, and a custom accent adds a tint to both. The accent also colors the chat controls, the fullscreen minimize arrow, and the message overlays. Other viewers keep their own theme.

When you hide the drawer in player fullscreen, new messages briefly appear over the video. The chat input keeps typing and editing shortcuts away from the player. **Alert sounds** can be turned off in the extension menu. The browser may require a click in the watch tab before audio alerts can play.

When Render is waking up, PegParty retries the first connection automatically for up to about 90 seconds. Keep the watch tab open during that time.

## Volume boost

On a SweetFox watch page, turn the **Volume boost** dial in the extension menu or use the slider. It boosts audio from your current tab up to 300%. Other viewers keep their own audio settings. Return the dial to 100% to stop capturing the tab and restore its normal audio path. Chrome or Edge can show its tab-capture indicator while boost is active.

With boost active, click the player's **Full screen** button. PegParty grows the existing player and asks Chrome or Edge to enter browser-window fullscreen. If the browser declines, the video fills the tab and the browser toolbar remains visible. Use **Exit fullscreen** or Escape to go back. Audio boost and fullscreen chat stay active in either view.



## Exercise the local fixture

The fixture is a generated 90-second video with sound. It can run as a main-page video or in a cross-origin iframe. The browsers must run on the same computer for this loopback test.

In separate terminals run:

```sh
npm run fixture
```

```sh
PEGPARTY_FIXTURE_ORIGIN=http://127.0.0.1:8710 npm run relay
```

For PowerShell, set the environment variable with `$env:PEGPARTY_FIXTURE_ORIGIN = 'http://127.0.0.1:8710'` before running `npm run relay`.

```sh
npm run build -- --fixture http://127.0.0.1:8710 --fixture-frame http://localhost:8711 --out dist/fixture-extension
```

Load `dist/fixture-extension` in two separate browser profiles. Repeat the two-person test on `http://127.0.0.1:8710/watch`, then on `http://127.0.0.1:8710/watch?mode=frame`. **Replace video** swaps the video element without changing the route. **Player fullscreen** uses the player’s HTML container. **Video-only fullscreen** uses the browser’s video surface, which hides chat until fullscreen ends. Guest autoplay behavior depends on browser policy and previous interaction with the site.

Run `npm test` for the two-profile Chromium fixture suite. Set `CHROMIUM_BIN` to a Chromium executable if it is installed somewhere other than `/usr/bin/chromium`. The fixture suite uses the real popup, synchronization, content-script, and relay code with a test-only Chrome API harness. It exercises browser media, gestures, clipboard, and fullscreen. Managed Chromium blocked unpacked installation in the build environment, so the Edge and Chrome installation steps are for a browser profile that allows unpacked extensions.

## SweetFox integration and verification

- The live movie and TV watch pages loaded. Default **Direct / VidQueen** renders `iframe#kino-player` from `https://player.vidqueen.st`. The player code served by that origin renders an HTML5 video once a media source is resolved. Switching from episode 1 to episode 2 on the inspected TV page changed the hash route and replaced the iframe in the same document.
- The inspected movie remained on **Fetching Media** in the cloud browser and mounted no playable video during observation. Live playback, native controls, the live player’s fullscreen behavior, and an installed two-person SweetFox session remain to be verified.
- PegParty’s default build targets SweetFox and the verified VidQueen embed path. When the active watch URL changes, the old party ends for that tab. Start a new party for the new episode. Source changes, alternative embed origins, and coordinated episode changes are outside this release.
- In the fixture, the chat drawer works when the player fullscreens a regular HTML container, including inside a cross-origin iframe. Use the right-edge arrow to hide or show it. Native video-only fullscreen and picture-in-picture expose only the video surface. Exit those modes to reopen chat. The live VidQueen fullscreen path still needs a browser that can load the media.

### What to send if the SweetFox check needs follow-up

On a normal watch page where the title plays in your browser, send the SweetFox watch URL **before** you add an invite, the source label you selected, and your Chrome or Edge version. If playback or fullscreen sync fails, use DevTools to select the VidQueen frame in the Console’s execution context. Run this once during normal playback and again while using the player’s fullscreen button:

```js
({
  frame: location.origin + location.pathname,
  videos: [...document.querySelectorAll("video")].map(v => ({
    id: v.id,
    readyState: v.readyState,
    paused: v.paused,
    parent: v.parentElement?.tagName
  })),
  fullscreen: document.fullscreenElement?.tagName ?? null,
  videoInFullscreen: document.fullscreenElement instanceof HTMLVideoElement ||
    Boolean(document.fullscreenElement?.querySelector("video"))
})
```

Paste the two results, what PegParty reported, and whether play, pause, or seek worked in each direction. Omit video URLs, cookies, invite IDs, and account information.
