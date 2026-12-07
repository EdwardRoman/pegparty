const byId = id => document.getElementById(id);
const nameField = byId("name");
const feedback = byId("feedback");
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const { displayName } = await chrome.storage.local.get("displayName");
nameField.value = displayName || "";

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
  if (!name) return;
  await chrome.storage.local.set({ displayName: name });
  await ask("name", { name });
  feedback.textContent = "Display name saved.";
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
