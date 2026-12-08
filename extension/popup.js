const byId = id => document.getElementById(id);
const nameField = byId("name");
const feedback = byId("feedback");
PegTheme.apply(document.documentElement);
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const { displayName, nameColor, avatar, avatarImage, soundEnabled, theme } = await chrome.storage.local.get([
  "displayName", "nameColor", "avatar", "avatarImage", "soundEnabled", "theme",
]);
const currentVersion = chrome.runtime.getManifest().version;
byId("version").textContent = "Version " + currentVersion;
nameField.value = displayName || "";
byId("sounds").checked = soundEnabled !== false;
let appearance = PegProfile.appearance({ color: nameColor, avatar, avatarImage });
byId("color").value = PegProfile.colorValue(appearance.color);
const fileInput = byId("avatar-file");
const save = byId("name-form").querySelector('button[type="submit"]');

const themePreset = byId("theme-preset");
const themeAccent = byId("theme-accent");
let themeValue = PegTheme.normalize(theme);
for (const [key, preset] of Object.entries(PegTheme.themes)) themePreset.add(new Option(preset.label, key));
function applyTheme(value, save = false) {
  themeValue = PegTheme.normalize(value);
  themePreset.value = themeValue.preset;
  themeAccent.value = PegTheme.palette(themeValue).accent;
  byId("theme-reset").disabled = !themeValue.accent;
  PegTheme.apply(document.documentElement, themeValue);
  tintPreview();
  if (save) void chrome.storage.local.set({ theme: themeValue });
}
function tintPreview() {
  const palette = PegTheme.palette(themeValue);
  byId("preview-name").style.color = PegTheme.readable(byId("color").value, palette.field, palette.text);
}
themePreset.onchange = () => applyTheme({ ...themeValue, preset: themePreset.value }, true);
themeAccent.oninput = () => applyTheme({ ...themeValue, accent: themeAccent.value });
themeAccent.onchange = () => applyTheme({ ...themeValue, accent: themeAccent.value }, true);
byId("theme-reset").onclick = () => applyTheme({ ...themeValue, accent: "" }, true);
applyTheme(themeValue);

function preview() {
  const name = nameField.value.trim() || "Your name";
  byId("preview-name").textContent = name;
  tintPreview();
  void PegProfile.drawAvatar(byId("preview-icon"), { ...appearance, name });
  byId("remove-avatar").hidden = !appearance.avatarImage && appearance.avatar === "initial";
}
byId("name-form").addEventListener("input", preview);
preview();

async function encodeAvatar(file) {
  if (file.size > 10 * 1024 * 1024) throw new Error("Choose an image under 10 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const crop = Math.min(bitmap.width, bitmap.height);
    for (const size of [64, 48, 32]) {
      canvas.width = canvas.height = size;
      canvas.getContext("2d").drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, size, size);
      for (const quality of [0.8, 0.6, 0.4]) {
        const image = canvas.toDataURL("image/webp", quality);
        if (PegProfile.appearance({ avatarImage: image }).avatarImage) return image;
      }
    }
    throw new Error("This image could not be prepared as an avatar.");
  } finally {
    bitmap.close();
  }
}

fileInput.addEventListener("change", async () => {
  const [file] = fileInput.files;
  if (!file) return;
  save.disabled = fileInput.disabled = true;
  try {
    appearance = { ...appearance, avatar: "initial", avatarImage: await encodeAvatar(file) };
    feedback.textContent = "Image ready. Save profile to use it.";
    preview();
  } catch (error) {
    feedback.textContent = error.name === "InvalidStateError" ? "Choose a valid image file." : error.message;
  } finally {
    save.disabled = fileInput.disabled = false;
    fileInput.value = "";
  }
});

byId("remove-avatar").onclick = () => {
  appearance = { ...appearance, avatar: "initial", avatarImage: "" };
  feedback.textContent = "Save profile to remove the avatar.";
  preview();
};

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
  if (!tab?.id) return null;
  return chrome.tabs.sendMessage(tab.id, { pegPopup: kind, ...extra }, { frameId: 0 }).catch(() => null);
}

const slider = byId("boost-level");
const knob = byId("boost-knob");
const boostNote = byId("boost-note");
let boostInitialized = false;
let state;
function displayBoost(level) {
  slider.value = level;
  byId("boost-value").value = level + "%";
  slider.setAttribute("aria-valuetext", level + "%");
  knob.style.setProperty("--boost-angle", ((level - 100) / 200 * 260 - 130) + "deg");
}
function askBoost(level) {
  return chrome.runtime.sendMessage({ pegBoost: true, tabId: tab.id, level });
}
async function applyBoost() {
  if (slider.disabled) return;
  const level = Number(slider.value);
  slider.disabled = true;
  boostNote.textContent = "Applying volume…";
  try {
    const result = await askBoost(level);
    displayBoost(result.level ?? 100);
    boostNote.textContent = result.error || "";
  } catch {
    displayBoost(100);
    boostNote.textContent = "Could not change the volume. Reopen the menu to try again.";
  } finally {
    slider.disabled = false;
  }
}
slider.oninput = () => displayBoost(Number(slider.value));
slider.onchange = () => { void applyBoost(); };
knob.onpointerdown = event => {
  if (slider.disabled || event.button !== 0) return;
  knob.setPointerCapture(event.pointerId);
  const move = pointer => {
    const box = knob.getBoundingClientRect();
    const x = pointer.clientX - (box.left + box.width / 2);
    const y = pointer.clientY - (box.top + box.height / 2);
    if (Math.hypot(x, y) < 4) return;
    const angle = Math.max(-130, Math.min(130, Math.atan2(x, -y) * 180 / Math.PI));
    displayBoost(100 + Math.round((angle + 130) / 13) * 10);
  };
  const finish = pointer => {
    knob.removeEventListener("pointermove", move);
    knob.removeEventListener("pointerup", finish);
    knob.removeEventListener("lostpointercapture", finish);
    if (pointer.type === "pointerup") void applyBoost();
  };
  knob.addEventListener("pointermove", move);
  knob.addEventListener("pointerup", finish, { once: true });
  knob.addEventListener("lostpointercapture", finish, { once: true });
  move(event);
};

async function refresh() {
  state = await ask("status");
  const phase = state?.phase || "idle";
  byId("boost").hidden = !state?.supported;
  if (state?.supported && !boostInitialized) {
    boostInitialized = true;
    slider.disabled = true;
    askBoost().then(result => displayBoost(result?.level ?? 100), () => displayBoost(100))
      .finally(() => { slider.disabled = false; });
  }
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
  byId("avatar-note").hidden = state?.avatarSupport !== false;
}
document.getElementById("name-form").addEventListener("submit", async event => {
  event.preventDefault();
  const name = nameField.value.trim();
  const color = byId("color").value;
  const { avatar, avatarImage } = appearance;
  await chrome.storage.local.set({ displayName: name, nameColor: color, avatar, avatarImage, soundEnabled: byId("sounds").checked });
  await ask("name", { name, color, avatar, avatarImage });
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
