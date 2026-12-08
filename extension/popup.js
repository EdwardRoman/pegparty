const byId = id => document.getElementById(id);
const nameField = byId("name");
const feedback = byId("feedback");
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const { displayName, nameColor, avatar, soundEnabled } = await chrome.storage.local.get([
  "displayName", "nameColor", "avatar", "soundEnabled",
]);
const currentVersion = chrome.runtime.getManifest().version;
byId("version").textContent = "Version " + currentVersion;
nameField.value = displayName || "";
byId("sounds").checked = soundEnabled !== false;
const title = key => key[0].toUpperCase() + key.slice(1);
for (const key of Object.keys(PegProfile.colors)) byId("color").add(new Option(title(key), key));
for (const [key, emoji] of Object.entries(PegProfile.avatars)) {
  byId("avatar").add(new Option(emoji ? emoji + " " + title(key) : "Initial", key));
}
const settings = PegProfile.appearance({ color: nameColor, avatar });
byId("color").value = settings.color;
byId("avatar").value = settings.avatar;

function preview() {
  const name = nameField.value.trim() || "Your name";
  byId("preview-name").textContent = name;
  byId("preview-name").style.color = PegProfile.colors[byId("color").value];
  byId("preview-icon").textContent = PegProfile.icon({ name, avatar: byId("avatar").value });
}
byId("name-form").addEventListener("input", preview);
preview();

function isNewer(version) {
  if (typeof version !== "string" || !/^v?\d+(?:\.\d+){2,3}$/.test(version)) return false;
  const remote = version.replace(/^v/, "").split(".").map(Number);
  const local = currentVersion.split(".").map(Number);
  for (let index = 0; index < 4; index++) {
    const difference = (remote[index] || 0) - (local[index] || 0);
    if (difference) return difference > 0;
  }
  return false;
}

async function checkRelease() {
  const show = version => {
    if (!isNewer(version)) return;
    byId("update-note").textContent = "Version " + version.replace(/^v/, "") + " is available.";
    byId("update").hidden = false;
  };
  const { latestRelease } = await chrome.storage.local.get("latestRelease");
  if (latestRelease && Date.now() - latestRelease.checkedAt < 30 * 60_000) {
    show(latestRelease.version);
    return;
  }
  try {
    const response = await fetch("https://api.github.com/repos/EdwardRoman/pegparty/releases/latest", {
      headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new Error("Release check unavailable");
    const { tag_name: version } = await response.json();
    await chrome.storage.local.set({ latestRelease: { version, checkedAt: Date.now() } });
    show(version);
  } catch {
    show(latestRelease?.version);
  }
}
void checkRelease();

async function ask(kind, extra = {}) {
  return chrome.tabs.sendMessage(tab.id, { pegPopup: kind, ...extra }, { frameId: 0 }).catch(() => null);
}

let state;
async function refresh() {
  state = await ask("status");
  const phase = state?.phase || "idle";
  const labels = {
    idle: state?.supported ? "No active party" : "Open a SweetFox watch page",
    online: "Connected", connecting: "Connecting…", reconnecting: "Reconnecting…", error: "Connection error",
  };
  byId("status").textContent = labels[phase];
  byId("dot").dataset.phase = phase;
  byId("hint").textContent = state?.detail ||
    (state?.supported && !state?.hasPlayer ? "Select Direct / VidQueen for playback sync." : "");
  byId("create").hidden = !(state?.supported && ["idle", "error"].includes(phase));
  byId("active").hidden = !["connecting", "online", "reconnecting"].includes(phase);
  byId("copy").disabled = !state?.invite;
  byId("sync").disabled = phase !== "online";
  byId("chat").disabled = !state?.supported;
}
document.getElementById("name-form").addEventListener("submit", async event => {
  event.preventDefault();
  const name = nameField.value.trim();
  const color = byId("color").value;
  const avatar = byId("avatar").value;
  await chrome.storage.local.set({ displayName: name, nameColor: color, avatar, soundEnabled: byId("sounds").checked });
  await ask("name", { name, color, avatar });
  feedback.textContent = "Profile saved.";
});
for (const id of ["create", "sync", "leave", "chat"]) {
  byId(id).addEventListener("click", async () => {
    feedback.textContent = "";
    const result = await ask(id);
    if (result?.error) feedback.textContent = result.error;
    if (id === "leave") byId("invite").hidden = true;
    await refresh();
  });
}
byId("copy").addEventListener("click", async () => {
  if (!state?.invite) return;
  try {
    await navigator.clipboard.writeText(state.invite);
    feedback.textContent = "Invite link copied.";
  } catch {
    const input = byId("invite");
    input.hidden = false;
    input.value = state.invite;
    input.select();
    feedback.textContent = "Press Ctrl+C or Command+C to copy.";
  }
});
await refresh();
setInterval(refresh, 800);
