globalThis.PEG_PANEL_STYLE = `
:host{all:initial;color-scheme:var(--pp-scheme,dark)}
::selection{background:var(--pp-accent);color:var(--pp-accent-ink)}
*{box-sizing:border-box}
[hidden]{display:none!important}
.shell{position:fixed;z-index:2147483646;top:var(--peg-top,72px);right:var(--peg-right,18px);width:min(324px,calc(100vw - 24px));height:min(506px,calc(100dvh - var(--peg-top,72px) - 14px));font:13px/1.45 system-ui,sans-serif;color:var(--pp-text);pointer-events:none;display:flex;flex-direction:column;align-items:flex-end;gap:8px}
button,input{font:inherit}button{cursor:pointer;color:inherit}button:disabled{opacity:.48;cursor:default}
button:focus-visible,input:focus-visible{outline:2px solid var(--pp-accent);outline-offset:2px}
.launch,.panel,.start,.drawer{pointer-events:auto}
.launch,.start{border-radius:12px;padding:8px 13px;box-shadow:0 5px 20px #0006;font-weight:650}
.launch span{margin-right:5px}
.launch,.start,.drawer,.close{background:var(--pp-accent);color:var(--pp-accent-ink);border:1px solid var(--pp-accent)}
.panel{width:100%;min-height:0;flex:1;display:flex;flex-direction:column;overflow:hidden;background:var(--pp-panel);border:1px solid var(--pp-border);border-radius:17px;box-shadow:0 16px 45px #090509a0}
.shell[data-fullscreen="true"]{right:12px;width:min(324px,calc(100vw - 56px))}
.drawer{position:absolute;top:11px;right:-12px;display:grid;place-items:center;width:32px;height:42px;padding:0;border-radius:10px 0 0 10px;box-shadow:0 5px 18px #0006;transition:right 180ms ease}
.drawer span{font-size:28px;line-height:1;transform:translateY(-2px)}
.shell[data-open="true"] .drawer{right:calc(100% + 5px);border-radius:10px}
.shell[data-open="true"] .drawer span{transform:translateY(-2px) rotate(180deg)}
.shell[data-fullscreen="true"] .panel{transition:transform 180ms ease,visibility 180ms}
.shell[data-fullscreen="true"][data-open="false"] .panel{transform:translateX(calc(100% + 14px));visibility:hidden;pointer-events:none}
@media(prefers-reduced-motion:reduce){.drawer,.shell[data-fullscreen="true"] .panel{transition:none}}
header{padding:13px 14px 11px;display:flex;align-items:center;gap:10px;background:var(--pp-header);border-bottom:1px solid var(--pp-border)}
.mark{width:36px;height:36px;display:grid;place-items:center;color:var(--pp-accent-text);font-weight:900;flex:none}
.mark canvas{width:100%;height:100%;display:block}
.heading{flex:1;min-width:0}.heading strong{display:block;font-size:14px;letter-spacing:.02em}
.status{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--pp-muted)}.dot{width:6px;height:6px;border-radius:50%;background:var(--pp-muted);flex:none}.status[data-online="true"] .dot{background:var(--pp-success)}.status[data-error="true"] .dot{background:var(--pp-accent)}
.close{display:grid;place-items:center;width:26px;height:26px;padding:0;font-size:20px;line-height:1;border-radius:8px}
.members{background:var(--pp-field);border-bottom:1px solid var(--pp-border);padding:9px 13px}.members summary{cursor:pointer;font-weight:650;color:var(--pp-text)}.member-list{scrollbar-color:var(--pp-border) var(--pp-field);display:flex;gap:6px;flex-wrap:wrap;max-height:62px;overflow:auto;margin-top:7px}.member{padding:2px 8px;border-radius:8px;background:var(--pp-raised);overflow-wrap:anywhere}
.log{scrollbar-color:var(--pp-border) var(--pp-panel);flex:1;min-height:26px;overflow:auto;padding:10px 13px;display:flex;flex-direction:column;gap:8px;overscroll-behavior:contain}
.note,.activity{color:var(--pp-muted);font-size:11.5px}.chat{background:var(--pp-raised);border-radius:9px;padding:7px 9px;overflow-wrap:anywhere}.chat strong{display:block;font-size:11px;color:var(--pp-accent-text)}
.compose{display:flex;gap:6px;padding:6px 12px 9px}input{width:100%;min-width:0;background:var(--pp-field);border:1px solid var(--pp-border);border-radius:8px;color:var(--pp-text);padding:7px 8px}input::placeholder{color:var(--pp-muted)}
.send,.controls button{border:1px solid var(--pp-border);background:var(--pp-raised);border-radius:8px;padding:6px 9px;white-space:nowrap}.send{background:var(--pp-accent);color:var(--pp-accent-ink);font-weight:750;border-color:var(--pp-accent)}
.controls{background:var(--pp-field);display:flex;align-items:center;flex-wrap:wrap;gap:5px;padding:8px 12px;border-top:1px solid var(--pp-border)}.controls button{font-size:11px}.controls .leave{margin-left:auto;color:var(--pp-accent-text)}.feedback{margin:0;padding:0 13px 6px;color:var(--pp-muted);font-size:11px;overflow-wrap:anywhere}
@media(max-height:470px){.shell{height:calc(100dvh - var(--peg-top,14px) - 8px)}.members{padding-block:5px}header{padding-block:6px}.controls{padding-block:4px}}
.profile-name{display:inline-flex;gap:6px;align-items:center;min-width:0;overflow-wrap:anywhere}
.avatar{display:inline-grid;place-items:center;flex:none;width:26px;height:26px;border-radius:8px;background:var(--pp-raised);color:var(--pp-text);font:700 11px/1 system-ui,sans-serif}
.avatar canvas{display:block;width:100%;height:100%;border-radius:inherit}.chat strong{margin-bottom:3px}.member{padding-left:4px}.member .avatar{width:21px;height:21px;border-radius:6px}
.toast-stack{position:fixed;z-index:2147483646;left:clamp(14px,4vw,56px);bottom:max(72px,12vh);width:min(320px,calc(100vw - 60px));display:flex;flex-direction:column;gap:6px;pointer-events:none;font:13px/1.4 system-ui,sans-serif;color:var(--pp-text)}
.toast-stack .chat{background:var(--pp-panel);border:1px solid var(--pp-border);border-inline-start:3px solid var(--pp-accent);box-shadow:0 4px 18px #0006;padding:7px 10px;animation:toast-in 160ms ease-out}
.toast-stack .chat>span{display:block;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3}
@keyframes toast-in{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.toast-stack .chat{animation:none}}
.exit-view{position:fixed;z-index:2147483646;top:14px;left:14px;background:var(--pp-accent);color:var(--pp-accent-ink);border:1px solid var(--pp-accent);border-radius:9px;padding:7px 11px;font:650 12px/1.4 system-ui,sans-serif;pointer-events:auto}
`;
