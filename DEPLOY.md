# Deploy PegParty with GitHub and Render

GitHub stores the project, Render runs the WebSocket relay, and you each install PegParty in Chrome or Edge. The video still plays directly from SweetFox in each browser.

## 1. Push the project to GitHub

Install [Git](https://git-scm.com/downloads) and [Node.js 22 or newer](https://nodejs.org/en/download). Extract the PegParty ZIP and open a terminal in the folder containing `package.json` and `relay/`.

On GitHub, create a repository named `pegparty`. A private repository works. Leave the README, .gitignore, and license options unchecked so the remote starts empty. Replace `YOUR-GITHUB-USERNAME` in the commands below.

```sh
git init -b main
git add .
git status --short
git commit -m "Add PegParty extension and relay"
git remote add origin https://github.com/YOUR-GITHUB-USERNAME/pegparty.git
git push -u origin main
```

PegParty's existing `.gitignore` skips `node_modules/` and `dist/`. On GitHub, check that the repository root contains `package.json`, `package-lock.json`, and `relay/`. If you already have a Git repository with an `origin` remote, check it with `git remote -v` and push to the intended repository. [GitHub’s guide to publishing local code](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)

## 2. Deploy the relay on Render

In the Render Dashboard, select **New → Web Service**, choose **Git Provider**, connect GitHub, and select `pegparty`. If the private repository is missing, grant the Render GitHub App access to it in GitHub and return to Render. [Render’s GitHub connection guide](https://render.com/docs/github)

Use the following settings.

| Render field | Value |
| --- | --- |
| Name | `pegparty-relay` or another available name |
| Branch | `main` |
| Root Directory | Leave blank when `package.json` is at the repository root |
| Language / Runtime | **Node** |
| Build Command | `npm ci --omit=dev` |
| Start Command | `npm run relay` |
| Environment variable | `HOST` = `0.0.0.0` |
| Environment variable | `NODE_VERSION` = `24.x` |
| Health Check Path | `/health` under **Advanced** |

Keep Render’s automatic `PORT`. PegParty reads it at startup. Choose **Free** for an initial test if it is offered, or a paid instance if you want to avoid idle spin-down. One instance is enough. PegParty keeps rooms in that process’s memory. [Render Web Services](https://render.com/docs/web-services) · [Node.js version settings](https://render.com/docs/node-version)

Select **Deploy Web Service** and wait for the deploy to go live. Copy the actual service URL from Render. For an example service called `pegparty-relay`:

- Open `https://pegparty-relay.onrender.com/health` in a browser. It should show `PegParty relay`.
- The extension’s address is `wss://pegparty-relay.onrender.com/party`. Use the exact hostname Render gave you. The WebSocket path expects an upgrade from the extension. Use `/health` for a browser check. [Render WebSockets](https://render.com/docs/websocket)

## 3. Build and install the same extension on both computers

In your local PegParty project folder, replace the example hostname with your Render hostname.

```sh
npm ci
npm run build -- --relay wss://pegparty-relay.onrender.com/party
```

Zip **only** `dist/extension` and send that ZIP to the other viewer. Both of you should extract it, then load the folder with the built `manifest.json` at its top level.

1. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
2. Enable **Developer mode**, click **Load unpacked**, and select the built folder. Pin PegParty in the toolbar.
3. If PegParty is already installed from that folder, click its **Reload** button. Refresh existing SweetFox tabs.

## Updating an existing relay and extension

For PegParty 0.1.1, install the new extension folder on both computers. Rapid seek improvements and the fullscreen chat arrow work with the original relay. To share playback speed while someone holds fast-forward, copy the updated `relay/server.mjs` into your GitHub repository, commit it, and push the branch connected to Render. If auto-deploy is disabled, choose **Manual Deploy → Deploy latest commit** on Render. The relay URL stays the same. The restart clears existing rooms, so create a fresh invite after the deploy. On the original relay, 0.1.1 shares the new position when fast-forward ends.

With PegParty 0.1.3, push the updated project to GitHub and let Render redeploy before testing name colors and avatars across viewers. The updated relay uses both `relay/server.mjs` and `extension/profile.js`. After Render shows the deploy is live, make a fresh party with the updated extension on both computers. The existing Render URL still works.

## 4. Test it together

1. Wake the relay by opening its `/health` URL and waiting for `PegParty relay`. Open a playable SweetFox title and select **Direct / VidQueen**.
2. In PegParty, save a display name, click **Create Party**, wait for **Connected**, and click **Copy invite link**.
3. Have the other viewer open that link with PegParty installed. The link should open the same watch page and join automatically. If **Click to start playback** appears, click it.
4. Send a chat message each way. Take turns playing, pausing, and seeking. Both viewers should see the shared state.

| If you see | Check |
| --- | --- |
| Render reports no open port | Verify `HOST=0.0.0.0`, keep Render’s `PORT`, and confirm the start command is `npm run relay`. Check the service logs. |
| `/health` is slow on the first request | A Free service can spin down after 15 idle minutes and take about a minute to wake. Once the page shows `PegParty relay`, retry **Create Party**. |
| `/health` works but PegParty stays disconnected | Check both installed folders’ `config.js` for the same exact `wss://…onrender.com/party` URL. Rebuild, reload the extensions, and refresh the watch tabs if needed. |
| An invite expires after a restart or deploy | Create a new party and share a fresh link. Rooms and chat live in the relay’s memory. |
| Chat connects but video stays on **Fetching Media** | Check whether Direct / VidQueen plays normally on each computer. See the SweetFox diagnostic steps in `README.md` if it plays but sync fails. |

Render Free idle behavior is documented below. SweetFox’s frame and episode navigation were inspected in the original build. Live playback sync still needs a two-person test on a title that plays in your browsers. [Render Free service limits](https://render.com/docs/free)

## Publish GitHub releases automatically

Commit `.github/workflows/release.yml` to your default branch and enable GitHub Actions. Push a version tag such as `v0.1.2` on the commit you want to release. The workflow uses the tag for the extension version, runs the sync and relay tests, and publishes an installable ZIP configured for `wss://pegparty.onrender.com/party`.

```sh
git push origin main
git tag -a v0.1.2 -m "PegParty v0.1.2"
git push origin v0.1.2
```

Watch the run under **Actions → Release PegParty**. When it finishes, open **Releases** and find the versioned extension ZIP under **Assets**.

### Publish or retry from the GitHub website

Open **Actions → Release PegParty → Run workflow**, choose `main`, enter a version such as `v0.1.2`, and click **Run workflow**. For a new version, the workflow builds the selected branch's commit and creates the tag after the tests and build pass. If the tag already exists, it builds that tagged commit. Tags stay where they are. If an existing tag points to a commit that lacks your intended changes, use a new version. [GitHub’s guide to manually running a workflow](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
