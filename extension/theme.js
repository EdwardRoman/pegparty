globalThis.PegTheme = (() => {
  const themes = Object.freeze({
    plum: {
      label: "Plum", scheme: "dark", page: "#211923", panel: "#201822", header: "#302131",
      raised: "#392939", field: "#2c212e", border: "#60434e",
      text: "#f9f2f4", muted: "#d3beca", accent: "#ffa698", success: "#99daba",
    },
    midnight: {
      label: "Midnight", scheme: "dark", page: "#141722", panel: "#171a26", header: "#22283c",
      raised: "#2c3349", field: "#1b2030", border: "#53617d",
      text: "#ecf0ff", muted: "#bdc8df", accent: "#a6b9ff", success: "#96dfc7",
    },
    ocean: {
      label: "Ocean", scheme: "dark", page: "#0e222d", panel: "#102530", header: "#173847",
      raised: "#204654", field: "#142e3a", border: "#436777",
      text: "#ebfaff", muted: "#b5d7e0", accent: "#78dce8", success: "#8ce4b3",
    },
    forest: {
      label: "Forest", scheme: "dark", page: "#18251f", panel: "#17271f", header: "#243b30",
      raised: "#304c3b", field: "#1f3328", border: "#4f6f5d",
      text: "#eff9ec", muted: "#bed5c3", accent: "#ade592", success: "#a5e9bb",
    },
    light: {
      label: "Light", scheme: "light", page: "#f7f3fa", panel: "#fffaff", header: "#eee3f4",
      raised: "#eee6f2", field: "#fffaff", border: "#a491aa",
      text: "#291c32", muted: "#5f4d68", accent: "#8450a9", success: "#2b694d",
    },
  });

  function normalize(value) {
    const name = value?.preset;
    const preset = typeof name === "string" && Object.hasOwn(themes, name) ? name : "plum";
    const accent = typeof value?.accent === "string" && /^#[\da-f]{6}$/i.test(value.accent) ? value.accent.toLowerCase() : "";
    return { preset, accent };
  }

  const rgb = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
  function luminance(hex) {
    const [r, g, b] = rgb(hex).map(byte => {
      const value = byte / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
  }

  function contrast(a, b) {
    const first = luminance(a), second = luminance(b);
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
  }

  function mix(from, to, amount) {
    const target = rgb(to);
    return "#" + rgb(from).map((value, index) =>
      Math.round(value + (target[index] - value) * amount).toString(16).padStart(2, "0")).join("");
  }

  function readable(color, background, fallback) {
    if (contrast(color, background) >= 4.5) return color;
    for (let step = 1; step < 10; step++) {
      const mixed = mix(color, fallback, step / 10);
      if (contrast(mixed, background) >= 4.5) return mixed;
    }
    return fallback;
  }

  function palette(value) {
    const { preset, accent } = normalize(value);
    const base = themes[preset];
    if (!accent) return base;
    return {
      ...base, accent,
      page: mix(base.page, accent, 0.07),
      panel: mix(base.panel, accent, 0.09),
      header: mix(base.header, accent, 0.15),
      raised: mix(base.raised, accent, 0.12),
      field: mix(base.field, accent, 0.07),
      border: mix(base.border, accent, 0.22),
    };
  }

  function apply(element, value) {
    const colors = palette(value);
    for (const key of ["scheme", "page", "panel", "header", "raised", "field", "border", "text", "muted", "accent", "success"]) {
      element.style.setProperty("--pp-" + key, colors[key]);
    }
    element.style.setProperty("--pp-accent-text", readable(colors.accent, colors.raised, colors.text));
    element.style.setProperty("--pp-accent-ink", contrast(colors.accent, "#ffffff") >= 4.5 ? "#ffffff" : "#000000");
  }

  return { themes, normalize, palette, readable, apply };
})();
