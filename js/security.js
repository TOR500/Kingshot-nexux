"use strict";

if (window.top !== window.self) window.top.location = window.self.location;

window.addEventListener("contextmenu", event => event.preventDefault());
window.addEventListener("selectstart", event => {
  if (event.target instanceof Element && event.target.closest("#appScreen")) {
    const editable = event.target.closest("input, textarea, [contenteditable='true']");
    if (!editable) event.preventDefault();
  }
});
window.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();
  const command = event.ctrlKey || event.metaKey;
  const inspectShortcut = event.key === "F12" ||
    (command && event.shiftKey && ["i", "j", "c"].includes(key)) ||
    (command && key === "u") ||
    (event.metaKey && event.altKey && ["i", "u"].includes(key));
  if (inspectShortcut) {
    event.preventDefault();
    event.stopPropagation();
  }
}, true);
