/* Niewielkie, bezpieczne wizualne ulepszenia nagłówków i wyników taktycznych. */
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const ICON_PATHS = {
    bag: ["M6 8h12l1 13H5L6 8Z", "M9 8V6a3 3 0 0 1 6 0v2"],
    trophy: ["M8 21h8", "M12 17v4", "M7 4h10v5a5 5 0 0 1-10 0V4Z", "M7 6H4v2a4 4 0 0 0 4 4", "M17 6h3v2a4 4 0 0 1-4 4"],
    target: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z", "M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"],
    flame: ["M12 22a7 7 0 0 0 7-7c0-4-3-6-4-10-2 2-3 4-3 6-2-1-3-3-3-5-3 3-4 6-4 9a7 7 0 0 0 7 7Z", "M12 22a3 3 0 0 0 3-3c0-2-2-3-3-5-2 2-3 3-3 5a3 3 0 0 0 3 3Z"],
    star: ["m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"],
    crown: ["m3 7 5 4 4-7 4 7 5-4-2 13H5L3 7Z", "M5 17h14"],
    gem: ["m6 3 6 0 6 0 4 6-10 12L2 9l4-6Z", "m2 9 20 0", "m9 3 3 6 3-6", "m12 9 0 12"],
    shield: ["M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z", "m9 12 2 2 4-4"],
    sword: ["m14 4 6-2-2 6-9 9-4-4 9-9Z", "m5 13-3 8 8-3"],
    calendar: ["M8 2v4", "M16 2v4", "M3 9h18", "M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2Z"],
    compass: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8 4.8-2.2Z"]
  };
  const EMOJI_TO_ICON = new Map([
    ["🎒", "bag"], ["🏆", "trophy"], ["🎯", "target"], ["🔥", "flame"],
    ["⭐", "star"], ["🌟", "star"], ["👑", "crown"], ["💎", "gem"],
    ["🛡️", "shield"], ["🛡", "shield"], ["⚔️", "sword"], ["⚔", "sword"],
    ["📅", "calendar"], ["🗓️", "calendar"], ["🗓", "calendar"], ["🧭", "compass"]
  ]);
  const KEY_TO_ICON = [
    [/navAudit|audit|commander|profile/i, "shield"],
    [/navGear|hero|gear|charm/i, "star"],
    [/navTroop|tactic|formation|battle|rally|bear/i, "sword"],
    [/navEvent|kvk|event|calendar/i, "calendar"],
    [/truegold|tempered|dust|shard|gem/i, "gem"],
    [/heal|hospital|assist/i, "shield"],
    [/speedup|backpack|bag/i, "bag"],
    [/scan|ocr|target|search/i, "target"],
    [/advisor|wargame|sprint/i, "compass"],
    [/calc|upgrade|build|points/i, "gem"],
    [/result|status|ready|optimi/i, "target"]
  ];
  const EMOJI_PREFIX = /^(\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*)\s*/u;
  let refreshQueued = false;
  let gradientSequence = 0;

  function createIcon(name) {
    const paths = ICON_PATHS[name] || ICON_PATHS.compass;
    const gradientId = `tactical-gold-cyan-${++gradientSequence}`;
    const span = document.createElement("span");
    span.className = "tactical-icon";
    span.setAttribute("aria-hidden", "true");

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", `url(#${gradientId})`);
    svg.setAttribute("stroke-width", "1.7");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("aria-hidden", "true");

    const defs = document.createElementNS(SVG_NS, "defs");
    const gradient = document.createElementNS(SVG_NS, "linearGradient");
    gradient.setAttribute("id", gradientId);
    gradient.setAttribute("x1", "0");
    gradient.setAttribute("y1", "1");
    gradient.setAttribute("x2", "1");
    gradient.setAttribute("y2", "0");
    const gold = document.createElementNS(SVG_NS, "stop");
    gold.setAttribute("offset", "0%");
    gold.setAttribute("stop-color", "#f59e0b");
    const cyan = document.createElementNS(SVG_NS, "stop");
    cyan.setAttribute("offset", "100%");
    cyan.setAttribute("stop-color", "#38bdf8");
    gradient.append(gold, cyan);
    defs.append(gradient);
    svg.append(defs);

    paths.forEach(pathData => {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", pathData);
      svg.append(path);
    });
    span.append(svg);
    return span;
  }

  function getTranslationKey(element) {
    const selfKey = element.getAttribute("data-i18n");
    if (selfKey) return selfKey;
    const keyedChild = element.querySelector("[data-i18n]");
    return keyedChild ? keyedChild.getAttribute("data-i18n") : "";
  }

  function iconFor(element, leadingEmoji) {
    if (leadingEmoji) return EMOJI_TO_ICON.get(leadingEmoji.replace(/\uFE0F/g, "")) || "compass";
    if (element.matches(".tab[data-section='audit']")) return "shield";
    if (element.matches(".tab[data-section='optimizer']")) return "star";
    if (element.matches(".tab[data-section='tactics']")) return "sword";
    if (element.matches(".tab[data-section='events']")) return "calendar";

    const key = getTranslationKey(element);
    for (const [pattern, icon] of KEY_TO_ICON) {
      if (pattern.test(key)) return icon;
    }
    return "";
  }

  function firstTextNode(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest(".tactical-icon, .tactical-legacy-glyph")) continue;
      if (node.data.trim()) return node;
    }
    return null;
  }

  function decorate(element) {
    if (element.querySelector(".tactical-icon")) return;

    const textNode = firstTextNode(element);
    const match = textNode ? textNode.data.match(EMOJI_PREFIX) : null;
    const emoji = match ? match[1] : "";
    const name = iconFor(element, emoji);
    if (!name) return;

    const icon = createIcon(name);
    if (element.matches(".tab")) {
      element.classList.add("tactical-has-inline-icon");
    }
    if (emoji && textNode) {
      const legacyGlyph = document.createElement("span");
      legacyGlyph.className = "tactical-legacy-glyph";
      legacyGlyph.setAttribute("aria-hidden", "true");
      legacyGlyph.textContent = match[0];
      textNode.data = textNode.data.slice(match[0].length);
      textNode.parentNode.insertBefore(icon, textNode);
      textNode.parentNode.insertBefore(legacyGlyph, textNode);
      return;
    }
    element.insertBefore(icon, element.firstChild);
  }

  function refreshTacticalIcons(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const candidates = [];
    if (scope.matches?.("h1, h2, h3, .tab, .res[id] strong, .calc-result-tile strong, .battle-status-grid strong")) {
      candidates.push(scope);
    }
    candidates.push(...scope.querySelectorAll(
      "h1, h2, h3, .tab, .res[id] strong, .calc-result-tile strong, .battle-status-grid strong"
    ));
    candidates.forEach(decorate);
  }

  window.refreshTacticalIcons = refreshTacticalIcons;

  function scheduleRefresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    requestAnimationFrame(() => {
      refreshQueued = false;
      refreshTacticalIcons();
    });
  }

  function start() {
    refreshTacticalIcons();
    const observer = new MutationObserver(scheduleRefresh);
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
