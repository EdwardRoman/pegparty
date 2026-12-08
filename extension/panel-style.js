globalThis.PEG_PANEL_STYLE = `
:host{all:initial;color-scheme:dark}
*{box-sizing:border-box}
[hidden]{display:none!important}
.shell{position:fixed;z-index:2147483646;top:var(--peg-top,72px);right:var(--peg-right,18px);width:min(324px,calc(100vw - 24px));height:min(506px,calc(100dvh - var(--peg-top,72px) - 14px));font:13px/1.45 system-ui,sans-serif;color:#f9f2f4;pointer-events:none;display:flex;flex-direction:column;align-items:flex-end;gap:8px}
button,input{font:inherit}button{cursor:pointer;color:inherit}button:disabled{opacity:.48;cursor:default}
button:focus-visible,input:focus-visible{outline:2px solid #ffa698;outline-offset:2px}
.launch,.panel,.start,.drawer{pointer-events:auto}
.launch,.start{border:1px solid #60434e;background:#241923;border-radius:12px;padding:8px 13px;box-shadow:0 5px 20px #0006;font-weight:650}
.launch span{color:#ffa698;margin-right:5px}
.start{background:#ffa698;color:#29191e;border-color:#ffa698}
.panel{width:100%;min-height:0;flex:1;display:flex;flex-direction:column;overflow:hidden;background:#201822;border:1px solid #493742;border-radius:17px;box-shadow:0 16px 45px #090509a0}
.shell[data-fullscreen="true"]{right:12px;width:min(324px,calc(100vw - 56px))}
.drawer{position:absolute;top:11px;right:-12px;display:grid;place-items:center;width:32px;height:42px;padding:0;border:1px solid #60434e;border-radius:10px 0 0 10px;background:#241923;color:#ffa698;box-shadow:0 5px 18px #0006;transition:right 180ms ease}
.drawer span{font-size:28px;line-height:1;transform:translateY(-2px)}
.shell[data-open="true"] .drawer{right:calc(100% + 5px);border-radius:10px}
.shell[data-open="true"] .drawer span{transform:translateY(-2px) rotate(180deg)}
.shell[data-fullscreen="true"] .panel{transition:transform 180ms ease,visibility 180ms}
.shell[data-fullscreen="true"][data-open="false"] .panel{transform:translateX(calc(100% + 14px));visibility:hidden;pointer-events:none}
@media(prefers-reduced-motion:reduce){.drawer,.shell[data-fullscreen="true"] .panel{transition:none}}
header{padding:13px 14px 11px;display:flex;align-items:center;gap:10px;border-bottom:1px solid #3a2b38}
.mark{width:32px;height:32px;display:grid;place-items:center;border-radius:10px;background:#ffa698;color:#28161d;font-weight:900;flex:none}
.heading{flex:1;min-width:0}.heading strong{display:block;font-size:14px;letter-spacing:.02em}
.status{display:flex;align-items:center;gap:6px;font-size:11px;color:#d3beca}.dot{width:6px;height:6px;border-radius:50%;background:#f1c77c;flex:none}.status[data-online="true"] .dot{background:#99daba}.status[data-error="true"] .dot{background:#ffa698}
.close{padding:2px 8px;font-size:21px;color:#decbd5;background:transparent;border:0;border-radius:6px}
.members{border-bottom:1px solid #3a2b38;padding:9px 13px}.members summary{cursor:pointer;font-weight:650;color:#e9d9e2}.member-list{display:flex;gap:6px;flex-wrap:wrap;max-height:62px;overflow:auto;margin-top:7px}.member{padding:2px 8px;border-radius:8px;background:#392a37;overflow-wrap:anywhere}
.log{flex:1;min-height:26px;overflow:auto;padding:10px 13px;display:flex;flex-direction:column;gap:8px;overscroll-behavior:contain}
.note,.activity{color:#c2aabd;font-size:11.5px}.chat{background:#302431;border-radius:9px;padding:7px 9px;overflow-wrap:anywhere}.chat strong{display:block;font-size:11px;color:#ffb8ad}
.compose{display:flex;gap:6px;padding:6px 12px 9px}input{width:100%;min-width:0;background:#2b202c;border:1px solid #523d4e;border-radius:8px;color:#fff;padding:7px 8px}input::placeholder{color:#b89eaf}
.send,.controls button{border:1px solid #523d4e;background:#352735;border-radius:8px;padding:6px 9px;white-space:nowrap}.send{background:#ffa698;color:#28161d;font-weight:750;border-color:#ffa698}
.controls{display:flex;align-items:center;flex-wrap:wrap;gap:5px;padding:8px 12px;border-top:1px solid #3a2b38}.controls button{font-size:11px}.controls .leave{margin-left:auto;color:#ffb8ad}.feedback{margin:0;padding:0 13px 6px;color:#ffd2c9;font-size:11px;overflow-wrap:anywhere}
@media(max-height:470px){.shell{height:calc(100dvh - var(--peg-top,14px) - 8px)}.members{padding-block:5px}header{padding-block:6px}.controls{padding-block:4px}}
.profile-name{display:inline-flex;gap:6px;align-items:center;min-width:0;overflow-wrap:anywhere}
.avatar{display:inline-grid;place-items:center;flex:none;width:19px;height:19px;border-radius:6px;background:#493543;color:#f9f2f4;font:700 11px/1 system-ui,sans-serif}
.chat strong{margin-bottom:3px}.member{padding-left:4px}
.toast-stack{position:fixed;z-index:2147483646;left:clamp(14px,4vw,56px);bottom:max(72px,12vh);width:min(320px,calc(100vw - 60px));display:flex;flex-direction:column;gap:6px;pointer-events:none;font:13px/1.4 system-ui,sans-serif;color:#fff}
.toast-stack .chat{background:#201822ee;border:1px solid #553c50;box-shadow:0 4px 18px #0006;padding:7px 10px;animation:toast-in 160ms ease-out}
.toast-stack .chat>span{display:block;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3}
@keyframes toast-in{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.toast-stack .chat{animation:none}}
`;
