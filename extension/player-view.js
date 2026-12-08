globalThis.PegPlayerView = class {
  constructor(onExit) {
    this.onExit = onExit;
    this.sheet = new CSSStyleSheet();
    this.sheet.replaceSync(`
      [data-pegparty-expanded] {
        position: fixed !important;
        inset: 0 !important;
        width: 100vw !important;
        height: 100dvh !important;
        max-width: none !important;
        max-height: none !important;
        margin: 0 !important;
        padding: 0 !important;
        border: 0 !important;
        border-radius: 0 !important;
        aspect-ratio: auto !important;
        background: #000 !important;
        box-shadow: none !important;
        box-sizing: border-box !important;
        overflow: hidden !important;
        display: flex !important;
        flex-direction: column !important;
      }
      [data-pegparty-expanded] > iframe {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        border: 0 !important;
      }
      [data-pegparty-expanded] > video {
        width: 100% !important;
        height: auto !important;
        min-height: 0 !important;
        flex: 1 1 auto !important;
        object-fit: contain !important;
      }
      html:has([data-pegparty-expanded]:popover-open) { overflow: hidden !important; }
    `);
  }

  open(element) {
    if (!element?.isConnected || !(element instanceof HTMLElement) ||
        element instanceof HTMLVideoElement || element.hasAttribute("popover")) return false;
    this.element = element;
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.sheet];
    element.setAttribute("data-pegparty-expanded", "");
    element.setAttribute("popover", "manual");
    try {
      element.showPopover();
    } catch {
      this.close();
      return false;
    }
    element.addEventListener("toggle", this.onToggle);
    return true;
  }

  onToggle = event => {
    if (event.newState === "closed") this.onExit();
  };

  close() {
    const element = this.element;
    if (!element) return;
    this.element = null;
    element.removeEventListener("toggle", this.onToggle);
    if (element.matches(":popover-open")) element.hidePopover();
    element.removeAttribute("popover");
    element.removeAttribute("data-pegparty-expanded");
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== this.sheet);
  }
};
