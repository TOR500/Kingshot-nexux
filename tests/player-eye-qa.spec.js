const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const zlib = require("node:zlib");
const path = require("node:path");

const CALCULATOR_OUTPUT_IDS = [
  "kvkOut", "tgOut", "advancedTgOut", "academyOut", "bagOut", "shardOut", "petOut", "vipOut",
  "top3Out", "widgetOut", "govOut", "ggOut", "troopOut", "healOut", "buildOut", "stOut",
  "bearOut", "heroCompareOut", "simOut", "raidSyncOut", "marchOut"
];
const PLAYER_EYE_LANGUAGES = ["en", "pl", "de", "fr", "es", "it", "pt", "ru", "tr", "ko", "ja", "zh", "ar", "id"];
const VIEWPORT_MATRIX = [
  { name: "iphone-se", width: 375, height: 667 },
  { name: "iphone-pro-max", width: 430, height: 932 },
  { name: "ipad-tablet", width: 768, height: 1024 },
  { name: "desktop-1440", width: 1440, height: 900 }
];

function pngSampleBuffer(seed = 0) {
  const crc32 = data => {
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const name = Buffer.from(type);
    const output = Buffer.alloc(data.length + 12);
    output.writeUInt32BE(data.length, 0);
    name.copy(output, 4);
    data.copy(output, 8);
    output.writeUInt32BE(crc32(Buffer.concat([name, data])), data.length + 8);
    return output;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  const rgba = [(seed >>> 16) & 255, (seed >>> 8) & 255, seed & 255, 255];
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(Buffer.from([0, ...rgba]))),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

function ensureArtifactsDir() {
  fs.mkdirSync("test-results", { recursive: true });
}

function toHex(value) {
  return value ? "✅" : "❌";
}

function shortMessage(error) {
  const text = error?.message || String(error);
  return text.replace(/\s+/g, " ").slice(0, 320);
}

async function runCheck(title, rows, check, report) {
  try {
    await check();
    rows.push({ title, ok: true, detail: "passed" });
    report.push(`- ✅ ${title}`);
    return true;
  } catch (error) {
    rows.push({ title, ok: false, detail: shortMessage(error) });
    report.push(`- ❌ ${title} — ${shortMessage(error)}`);
    return false;
  }
}

async function preparePreviewSession(page, viewport) {
  await page.setViewportSize(viewport);
  const throttleLoad = (viewport.width >= 768 && viewport.width <= 1024) || viewport.width === 1440;
  const cdpSession = throttleLoad ? await page.context().newCDPSession(page) : null;
  if (cdpSession) await cdpSession.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.addInitScript(() => {
    if (window.__playerEyeCLSObserver) return;
    window.__playerEyeCLS = 0;
    if ("PerformanceObserver" in window) {
      try {
        const observer = new PerformanceObserver(entries => {
          for (const entry of entries.getEntries()) {
            if (entry.hadRecentInput === true) continue;
            window.__playerEyeCLS += entry.value || 0;
            window.__playerEyeShiftSamples ??= [];
            window.__playerEyeShiftSamples.push({
              value: entry.value || 0,
              sources: (entry.sources || []).map(source => {
                const node = source.node;
                if (!(node instanceof Element)) return null;
                const selector = [];
                let current = node;
                while (current) {
                  let part = current.localName;
                  if (current.id) {
                    part += `#${CSS.escape(current.id)}`;
                    selector.unshift(part);
                    break;
                  }
                  if (current.classList.length) {
                    part += `.${Array.from(current.classList).slice(0, 2).map(name => CSS.escape(name)).join(".")}`;
                  }
                  const siblings = Array.from(current.parentElement?.children || [])
                    .filter(sibling => sibling.localName === current.localName);
                  if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
                  selector.unshift(part);
                  current = current.parentElement;
                }
                return {
                  selector: selector.join(" > "),
                  tag: node.localName,
                  id: node.id,
                  className: node.getAttribute("class") || "",
                  previous: source.previousRect,
                  current: source.currentRect
                };
              }).filter(Boolean)
            });
          }
        });
        observer.observe({ type: "layout-shift", buffered: true });
        window.__playerEyeCLSObserver = observer;
      } catch (_) {}
    }
  });
  await page.addInitScript(() => localStorage.setItem("doa_onboarding_complete_v1", "1"));
  try {
    await page.goto("/?preview=1", { waitUntil: "domcontentloaded" });
    await expect.poll(() => page.evaluate(() => window.__appReady === true)).toBe(true);
    if (viewport.width === 1440) {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const { cls, samples } = await page.evaluate(() => ({
        cls: Number(window.__playerEyeCLS || 0),
        samples: window.__playerEyeShiftSamples || []
      }));
      console.log(`desktop-1440 initial CLS under 4x CPU: ${cls}`);
      expect(cls, `Desktop initial layout shifts: ${JSON.stringify(samples)}`).toBeLessThanOrEqual(0.05);
    }
  } finally {
    if (cdpSession) {
      await cdpSession.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      await cdpSession.detach();
    }
  }
  await expect(page.locator("#prelaunchScreen")).toBeHidden();
  await page.evaluate(() => document.getElementById("onboardingDialog")?.close());
  await page.selectOption("#langSelect", "en");
  await page.evaluate(() => resetPlayerState());
}

async function installOcrStub(page) {
  await page.evaluate(() => {
    window.__playerEyeRecognizeCalls = 0;
    window.Tesseract = {
      createWorker: async () => ({
        recognize: async () => {
          window.__playerEyeRecognizeCalls++;
          return {
            data: {
              text: [
                "Power 80M VIP 8 Troop Tier T10 Troops 15000 Wounded 120000",
                "Infantry Attack 320% Infantry Defense 280% Infantry Health 250%",
                "Lancer Attack 300% Lancer Defense 260% Lancer Health 240%",
                "Marksman Attack 310% Marksman Defense 270% Marksman Health 245%"
              ].join(" "),
              confidence: 90,
              words: [{ text: "80M", confidence: 90 }]
            }
          };
        },
        terminate: async () => {}
      })
    };
  });
}

async function measureHorizontalOverflow(page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    return {
      ok: root.scrollWidth <= window.innerWidth,
      scrollWidth: root.scrollWidth,
      innerWidth: window.innerWidth
    };
  });
}

async function measureHitTest(page, selector) {
  return page.evaluate(sel => {
    const element = document.querySelector(sel);
    if (!element) return { ok: false, reason: "missing" };
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { ok: false, reason: "hidden" };
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const top = document.elementFromPoint(x, y);
    return { ok: Boolean(top && (top === element || element.contains(top))), reason: "blocked" };
  }, selector);
}

async function measureViewportObstructionBudget(page) {
  return page.evaluate(() => {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const isVisible = node => {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const overlapHeight = rect => {
      const top = Math.max(0, rect.top);
      const bottom = Math.min(vh, rect.bottom);
      return Math.max(0, bottom - top);
    };
    const fixedSticky = [...document.querySelectorAll("*")]
      .filter(node => {
        const style = getComputedStyle(node);
        return (style.position === "fixed" || style.position === "sticky") && isVisible(node);
      })
      .map(node => {
        const rect = node.getBoundingClientRect();
        return {
          tag: node.tagName.toLowerCase(),
          id: node.id || "",
          classes: node.className || "",
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
          ratio: overlapHeight(rect) / vh
        };
      });

    const oversized = fixedSticky
      .filter(entry => entry.ratio > 0.12)
      .map(entry => ({
        tag: entry.tag,
        id: entry.id,
        classes: entry.classes,
        ratio: Number(entry.ratio.toFixed(3))
      }));

    const points = [];
    const pushCenter = (label, node) => {
      if (!node) return;
      const rect = node.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) return;
      points.push({ label, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    };
    pushCenter("scanRunOcrPrimary", document.getElementById("scanRunOcrPrimary"));
    pushCenter("scanApplyVerified", document.getElementById("scanApplyVerified"));

    const calcIds = [
      "kvkOut", "tgOut", "advancedTgOut", "academyOut", "bagOut", "shardOut", "petOut", "vipOut",
      "top3Out", "widgetOut", "govOut", "ggOut", "troopOut", "healOut", "buildOut", "stOut",
      "bearOut", "heroCompareOut", "simOut", "raidSyncOut", "marchOut"
    ];
    calcIds.forEach(id => {
      const card = document.getElementById(id)?.closest(".calculator-card");
      const primary = card?.querySelector("button.btn");
      pushCenter(id, primary);
    });

    const overlaps = points.filter(point => {
      const top = document.elementFromPoint(point.x, point.y);
      if (!top) return true;
      const primary = top.closest("button.btn, #scanRunOcrPrimary, #scanApplyVerified");
      return !primary;
    }).map(point => point.label);

    return { oversized, overlaps };
  });
}

async function measureClippedButtonsAndTabs(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const visible = node => {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const clipped = [];
    document.querySelectorAll("button, .tab").forEach(node => {
      if (!visible(node)) return;
      const rect = node.getBoundingClientRect();
      if (rect.left < -1 || rect.top < -1 || rect.right > vw + 1 || rect.bottom > vh + 1) {
        clipped.push({
          text: node.textContent.trim().slice(0, 40),
          className: node.className,
          rect: {
            left: Number(rect.left.toFixed(1)),
            right: Number(rect.right.toFixed(1)),
            top: Number(rect.top.toFixed(1)),
            bottom: Number(rect.bottom.toFixed(1))
          }
        });
      }
    });
    return clipped.slice(0, 10);
  });
}

async function measureRtlHealth(page) {
  return page.evaluate(() => {
    const htmlDir = document.documentElement.getAttribute("dir") || "";
    const bodyDirection = getComputedStyle(document.body).direction;
    const nav = document.querySelector(".tabs.primary-nav");
    const navDirection = nav ? getComputedStyle(nav).direction : "";
    const tabs = nav ? Array.from(nav.querySelectorAll(".tab")) : [];
    const first = tabs[0]?.getBoundingClientRect();
    const last = tabs[tabs.length - 1]?.getBoundingClientRect();
    return {
      htmlDir,
      bodyDirection,
      navDirection,
      firstRightMost: Boolean(first && last && first.left > last.left)
    };
  });
}

async function measureTouchTargets(page) {
  return page.evaluate(() => {
    const visible = node => {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.bottom >= 0 && rect.top <= window.innerHeight;
    };
    const nodes = Array.from(document.querySelectorAll("button, .tab, summary, [role='button'], input[type='button'], input[type='submit']"));
    const tooSmall = nodes
      .filter(visible)
      .map(node => {
        const rect = node.getBoundingClientRect();
        return {
          text: node.textContent?.trim()?.slice(0, 40) || node.id || node.className,
          height: Number(rect.height.toFixed(1))
        };
      })
      .filter(entry => entry.height < 40);
    return tooSmall.slice(0, 12);
  });
}

async function readContrastForSelector(page, selector) {
  return page.evaluate(sel => {
    const target = document.querySelector(sel);
    if (!target) return { ok: false, reason: "missing", ratio: 0 };
    const isTransparent = color => {
      if (!color) return true;
      if (color === "transparent") return true;
      const match = color.match(/rgba?\(([^)]+)\)/i);
      if (!match) return false;
      const parts = match[1].split(",").map(value => value.trim());
      const alpha = parts.length === 4 ? Number(parts[3]) : 1;
      return Number.isFinite(alpha) && alpha === 0;
    };
    const toRgb = color => {
      const match = color.match(/rgba?\(([^)]+)\)/i);
      if (!match) return null;
      const parts = match[1].split(",").map(value => Number(value.trim()));
      return parts.slice(0, 3).map(value => Math.min(255, Math.max(0, value)));
    };
    const luminance = rgb => {
      const linear = rgb.map(channel => {
        const x = channel / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const contrast = (a, b) => {
      const bright = Math.max(a, b);
      const dark = Math.min(a, b);
      return (bright + 0.05) / (dark + 0.05);
    };
    const findVisible = () => {
      if (target.getBoundingClientRect().width > 0 && target.getBoundingClientRect().height > 0) return target;
      const inside = target.querySelector("*");
      return inside || target;
    };
    const node = findVisible();
    const fg = toRgb(getComputedStyle(node).color);
    let bgNode = node;
    let bg = null;
    while (bgNode && !bg) {
      const color = getComputedStyle(bgNode).backgroundColor;
      if (!isTransparent(color)) bg = toRgb(color);
      bgNode = bgNode.parentElement;
    }
    if (!fg || !bg) return { ok: false, reason: "unresolved", ratio: 0 };
    const ratio = contrast(luminance(fg), luminance(bg));
    return { ok: ratio >= 4, ratio: Number(ratio.toFixed(2)), reason: ratio >= 4 ? "ok" : "low" };
  }, selector);
}

async function toggleDetailsOpenClose(page, selector) {
  return page.evaluate(sel => {
    const details = document.querySelector(sel);
    if (!details || details.tagName !== "DETAILS") return false;
    details.open = true;
    const opened = details.open === true;
    details.open = false;
    return opened && details.open === false;
  }, selector);
}

async function openCalculatorCard(page, outputId) {
  const output = page.locator(`#${outputId}`);
  const card = output.locator(
    "xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]"
  );
  const section = output.locator("xpath=ancestor::*[contains(concat(' ', normalize-space(@class), ' '), ' sec ')][1]");
  const tabId = await section.getAttribute("data-tab");
  await page.locator(`.tabs.primary-nav .tab[data-section="${tabId}"]`).click();
  const nestedPanel = card.locator(
    "xpath=ancestor::*[contains(concat(' ', normalize-space(@class), ' '), ' evsub ') or contains(concat(' ', normalize-space(@class), ' '), ' subsec ')][1]"
  );
  if (await nestedPanel.count()) {
    const nestedId = await nestedPanel.getAttribute("id");
    const nestedNav = nestedId.startsWith("ev-")
      ? page.locator(`#tab-events .subtab[onclick*="${nestedId}"]`)
      : page.locator(`#tab-optimizer .subtab[onclick*="${nestedId}"]`);
    await nestedNav.click();
  }
  await card.scrollIntoViewIfNeeded();
  await card.evaluate(node => quickSearchNavigate(node));
  if (!(await output.isVisible())) {
    for (const button of await card.locator("button[onclick]").all()) {
      if (/\b(?:calc|run|compare)\w*\s*\(/i.test(await button.getAttribute("onclick") || "")) {
        await button.click();
        break;
      }
    }
  }
  await expect(output).toBeVisible();
}

async function assertMobileCalculatorReadability(page, outputId) {
  const report = await page.evaluate(id => {
    const card = document.getElementById(id)?.closest(".calculator-card");
    if (!card) return { missing: true, smallButtons: [], overlaps: [] };
    const isVisible = node => {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const primaryButtons = [...card.querySelectorAll("button.btn")].filter(isVisible);
    const smallButtons = primaryButtons
      .filter(button => button.getBoundingClientRect().height < 40)
      .map(button => button.textContent.trim().slice(0, 60));

    const labels = [...card.querySelectorAll("label")].filter(isVisible);
    const rects = labels.map(label => ({ text: label.textContent.trim().slice(0, 60), rect: label.getBoundingClientRect() }));
    const overlaps = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i].rect;
        const b = rects[j].rect;
        const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (width > 1 && height > 1) {
          overlaps.push(`${rects[i].text} <> ${rects[j].text}`);
          if (overlaps.length >= 5) break;
        }
      }
      if (overlaps.length >= 5) break;
    }
    return { missing: false, smallButtons, overlaps };
  }, outputId);
  expect(report.missing, `Brak karty kalkulatora ${outputId}`).toBe(false);
  expect(report.smallButtons, `Przycisk CTA < 40px w ${outputId}`).toEqual([]);
  expect(report.overlaps, `Nakładające się etykiety w ${outputId}`).toEqual([]);
}

async function measureCalculatorPrimaryReachable(page, outputId) {
  return page.evaluate(id => {
    const card = document.getElementById(id)?.closest(".calculator-card");
    const primary = [...(card?.querySelectorAll("button.btn") || [])].find(button =>
      button.getClientRects().length && getComputedStyle(button).visibility !== "hidden"
    ) ||
      [...(card?.querySelectorAll("select[onchange], input[oninput], input[onchange]") || [])].find(control =>
        control.getClientRects().length && getComputedStyle(control).visibility !== "hidden"
      );
    if (!primary) return { ok: false, reason: "missing" };
    const rect = primary.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const top = document.elementFromPoint(x, y);
    return {
      ok: Boolean(top && (top === primary || primary.contains(top))),
      reason: top && (top === primary || primary.contains(top)) ? "reachable" :
        !top ? "outside-viewport-or-clipped" : "covered-by-another-element",
      primary: {
        tag: primary.tagName,
        id: primary.id,
        text: primary.textContent?.trim().slice(0, 80) || "",
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
      },
      hitTarget: top ? {
        tag: top.tagName,
        id: top.id,
        className: typeof top.className === "string" ? top.className : ""
      } : null,
      viewport: { width: innerWidth, height: innerHeight }
    };
  }, outputId);
}

async function capturePlayerEyeScreens(page, targetName) {
  ensureArtifactsDir();
  await page.screenshot({ path: `test-results/player-eye-${targetName}.png`, fullPage: true });
  await page.screenshot({ path: `test-results/player-eye-${targetName}-viewport.png` });
}

async function setSlow3G(page, enabled) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  if (enabled) {
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 400,
      downloadThroughput: 50 * 1024,
      uploadThroughput: 20 * 1024,
      connectionType: "cellular3g"
    });
    return;
  }
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
    connectionType: "none"
  });
}

async function measureLabelInputCollisions(page) {
  return page.evaluate(() => {
    const visible = node => {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const labels = [...document.querySelectorAll("label")].filter(visible);
    const controls = [...document.querySelectorAll("input, select, textarea")].filter(visible);
    const collisions = [];
    for (const label of labels) {
      const own = label.getAttribute("for") ? document.getElementById(label.getAttribute("for")) : label.querySelector("input, select, textarea");
      const l = label.getBoundingClientRect();
      for (const control of controls) {
        if (control === own || label.contains(control)) continue;
        const c = control.getBoundingClientRect();
        const width = Math.min(l.right, c.right) - Math.max(l.left, c.left);
        const height = Math.min(l.bottom, c.bottom) - Math.max(l.top, c.top);
        if (width > 1 && height > 1) {
          collisions.push({
            label: (label.textContent || "").trim().slice(0, 40),
            control: control.id || control.name || control.className || control.tagName
          });
          if (collisions.length >= 10) return collisions;
        }

      }
    }
    return collisions;
  });
}

async function measureAdvisorProgressOverlap(page) {
  return page.evaluate(() => {
    const toggle = document.querySelector(".advisor-toggle");
    const progressWrap = document.getElementById("ocrProgressWrap");
    if (!toggle || !progressWrap) return { ok: true, reason: "missing-elements", overlaps: [] };
    const isVisible = node => {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    if (!isVisible(toggle) || !isVisible(progressWrap)) return { ok: true, reason: "hidden", overlaps: [] };
    const ensureRetry = () => {
      let button = document.getElementById("scanRetryBtn");
      if (!button) {
        button = document.createElement("button");
        button.id = "scanRetryBtn";
        button.type = "button";
        button.className = "btn-sm";
        button.textContent = "Retry";
        progressWrap.appendChild(button);
      }
      button.classList.remove("hidden");
      return button;
    };
    ensureRetry();
    const toggleRect = toggle.getBoundingClientRect();
    const overlaps = [...progressWrap.querySelectorAll("button")]
      .filter(isVisible)
      .map(button => {
        const rect = button.getBoundingClientRect();
        const width = Math.min(toggleRect.right, rect.right) - Math.max(toggleRect.left, rect.left);
        const height = Math.min(toggleRect.bottom, rect.bottom) - Math.max(toggleRect.top, rect.top);
        return {
          target: button.id || button.className || button.tagName,
          overlap: width > 0 && height > 0
        };
      })
      .filter(entry => entry.overlap);
    return { ok: overlaps.length === 0, reason: "computed", overlaps };
  });
}

async function fuzzCalculatorForInvalidTokens(page, outputId) {
  return page.evaluate(id => {
    const card = document.getElementById(id)?.closest(".calculator-card");
    const output = document.getElementById(id);
    if (!card || !output) return { ok: false, reason: "missing-card" };
    const controls = [...card.querySelectorAll("input:not([type='hidden']):not([disabled]), select:not([disabled]), textarea:not([disabled])")];
    const calculate = [...card.querySelectorAll("button[onclick], button.btn")]
      .find(button => /\b(?:calc|run|compare)\w*\s*\(/i.test(button.getAttribute("onclick") || "") ||
        button.classList.contains("btn"));
    const autoCalculate = controls.some(control =>
      /\b(?:calc|run|compare)\w*\s*\(/i.test(`${control.getAttribute("oninput") || ""} ${control.getAttribute("onchange") || ""}`)
    );
    if (!calculate && !autoCalculate) return { ok: false, reason: "missing-calc-button" };
    const snapshots = controls.map(control => ({
      control,
      value: control.value,
      checked: "checked" in control ? control.checked : undefined
    }));
    const cases = ["", "0", "-1", "999999999"];
    let bad = "";
    for (const testValue of cases) {
      controls.forEach(control => {
        if (control.tagName === "SELECT") {
          const option = [...control.options].find(item => item.value !== "") || control.options[0];
          if (option) control.value = option.value;
          control.dispatchEvent(new Event("change", { bubbles: true }));
          return;
        }
        const type = (control.getAttribute("type") || "").toLowerCase();
        if (type === "checkbox" || type === "radio") {
          control.checked = testValue !== "";
          control.dispatchEvent(new Event("change", { bubbles: true }));
          return;
        }
        control.value = testValue;
        control.dispatchEvent(new Event("input", { bubbles: true }));
        control.dispatchEvent(new Event("change", { bubbles: true }));
      });
      calculate?.click();
      const text = output.innerText || output.textContent || "";
      if (/\b(?:NaN|Infinity|undefined)\b|∞/i.test(text)) {
        bad = text.slice(0, 240);
        break;
      }
    }
    snapshots.forEach(({ control, value, checked }) => {
      control.value = value;
      if (checked !== undefined) control.checked = checked;
      control.dispatchEvent(new Event("input", { bubbles: true }));
      control.dispatchEvent(new Event("change", { bubbles: true }));
    });
    return { ok: !bad, bad };
  }, outputId);
}

test.describe("Player-Eye QA · TITAN-NEXUS-V30.4 OMEGA ULTRA-GOD-TIER", () => {
  test("world-class autonomous player-eye audit on preview build", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "Uruchamiamy pełną macierz raz, w projekcie chromium.");
    test.setTimeout(300000);
    ensureArtifactsDir();
    const consoleErrors = [];
    const pageErrors = [];
    const report = [
      "# TITAN-NEXUS-V30.4 Player-Eye QA Report",
      "",
      `- Generated: ${new Date().toISOString()}`,
      `- Playwright project: ${testInfo.project.name}`,
      `- Base URL: ${testInfo.project.use.baseURL || "n/a"}`,
      ""
    ];
    const checkRows = [];
    const languageRows = [];

    page.on("console", message => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", error => pageErrors.push(error.message || String(error)));

    for (const viewport of VIEWPORT_MATRIX) {
      report.push(`## Viewport: ${viewport.name} (${viewport.width}x${viewport.height})`);
      await preparePreviewSession(page, { width: viewport.width, height: viewport.height });
      await installOcrStub(page);
      await runCheck(
        `${viewport.name}: obstruction budget pre-upload`,
        checkRows,
        async () => {
          const obstruction = await measureViewportObstructionBudget(page);
          expect(obstruction.oversized).toEqual([]);
          expect(obstruction.overlaps).toEqual([]);
        },
        report
      );
      await runCheck(
        `${viewport.name}: OCR CTA hit-test pre-upload`,
        checkRows,
        async () => {
          const hit = await measureHitTest(page, "#scanRunOcrPrimary");
          expect(hit.ok).toBe(true);
        },
        report
      );

      for (const language of PLAYER_EYE_LANGUAGES) {
        await page.selectOption("#langSelect", language);
        await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe(language);
        const overflow = await measureHorizontalOverflow(page);
        const clipped = await measureClippedButtonsAndTabs(page);
        let rtlOk = true;
        let rtlReason = "n/a";
        if (language === "ar") {
          const rtl = await measureRtlHealth(page);
          rtlOk = rtl.htmlDir === "rtl" && rtl.bodyDirection === "rtl" && rtl.navDirection === "rtl" && rtl.firstRightMost;
          rtlReason = JSON.stringify(rtl);
        }
        languageRows.push({
          viewport: viewport.name,
          language,
          overflow: overflow.ok,
          clipped: clipped.length === 0,
          rtl: rtlOk,
          details: clipped.length ? JSON.stringify(clipped[0]) : rtlReason
        });
      }

      await page.selectOption("#langSelect", "en");
      await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe("en");

      const ocrStart = Date.now();
      await runCheck(
        `${viewport.name}: OCR auto-run after screenshot upload`,
        checkRows,
        async () => {
          await page.setInputFiles("#multiImgInput", {
            name: `${viewport.name}-scan.png`,
            mimeType: "image/png",
            buffer: pngSampleBuffer(viewport.width + viewport.height)
          });
          await expect.poll(() => page.evaluate(() => window.__playerEyeRecognizeCalls), { timeout: 2500 }).toBeGreaterThan(0);
          await expect(page.locator("#scanSummaryBox")).toBeVisible({ timeout: 5000 });
          expect(Date.now() - ocrStart).toBeLessThanOrEqual(5000);
          await expect(page.locator("#scanApplyVerified")).toBeEnabled();
        },
        report
      );

      await runCheck(
        `${viewport.name}: slow-3G multi-screenshot stress`,
        checkRows,
        async () => {
          const beforeCalls = await page.evaluate(() => window.__playerEyeRecognizeCalls || 0);
          await setSlow3G(page, true);
          try {
            await page.setInputFiles("#multiImgInput", [
              { name: `${viewport.name}-stress-a.png`, mimeType: "image/png", buffer: pngSampleBuffer(viewport.width) },
              { name: `${viewport.name}-stress-b.png`, mimeType: "image/png", buffer: pngSampleBuffer(viewport.height) },
              { name: `${viewport.name}-stress-c.png`, mimeType: "image/png", buffer: pngSampleBuffer(viewport.width + viewport.height + 13) }
            ]);
            await expect.poll(() => page.locator("#scanGallery .scan-thumb").count(), { timeout: 8000 }).toBeGreaterThan(2);
            await expect.poll(() => page.evaluate(() => window.__playerEyeRecognizeCalls || 0), { timeout: 10000 }).toBeGreaterThan(beforeCalls);
            await expect(page.locator("#scanSummaryBox")).toBeVisible();
          } finally {
            await setSlow3G(page, false);
          }
        },
        report
      );

      await runCheck(
        `${viewport.name}: scanner hit-test and overflow after OCR`,
        checkRows,
        async () => {
          const ctaHit = await measureHitTest(page, "#scanRunOcrPrimary");
          const summaryHit = await measureHitTest(page, "#scanSummaryBox");
          const overflow = await measureHorizontalOverflow(page);
          expect(ctaHit.ok).toBe(true);
          expect(summaryHit.ok).toBe(true);
          expect(overflow.ok).toBe(true);
        },
        report
      );

      if (viewport.width <= 430) {
        await runCheck(
          `${viewport.name}: advisor toggle does not overlap OCR progress actions`,
          checkRows,
          async () => {
            const overlap = await measureAdvisorProgressOverlap(page);
            expect(overlap.ok, JSON.stringify(overlap)).toBe(true);
          },
          report
        );
      }

      await runCheck(
        `${viewport.name}: apply verified snapshot`,
        checkRows,
        async () => {
          await page.locator("#scanApplyVerified").click();
          await expect.poll(() => page.evaluate(() => window.readTacticalSnapshot?.()?.verified === true)).toBe(true);
        },
        report
      );

      await runCheck(
        `${viewport.name}: Andrzej 9.0 mini advisor recommendation`,
        checkRows,
        async () => {
          await page.click("#advisorToggle");
          await expect(page.locator("#miniAndrzej")).toBeVisible();
          await expect.poll(() => page.evaluate(() => {
            const text = document.getElementById("unifiedMiniBriefing")?.innerText || "";
            return text.trim().length;
          })).toBeGreaterThan(30);
          await page.click("#miniAndrzej .advisor-close");
          await expect(page.locator("#miniAndrzej")).toBeHidden();
        },
        report
      );

      await runCheck(
        `${viewport.name}: commander card PNG generation`,
        checkRows,
        async () => {
          await page.click(".tabs .tab[data-section='audit']");
          await expect(page.locator("#downloadCommanderCard")).toBeEnabled();
          await page.locator("#downloadCommanderCard").click();
          await expect(page.locator("#commanderCardModal")).toBeVisible();
          const downloadPromise = page.waitForEvent("download");
          await page.locator("#commanderCardDownload").click();
          const download = await downloadPromise;
          const tempPath = await download.path();
          const png = fs.readFileSync(tempPath);
          expect(download.suggestedFilename()).toBe("titan-nexus-commander-card.png");
          expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
          expect(png.readUInt32BE(16)).toBe(1200);
          expect(png.readUInt32BE(20)).toBe(630);
          await page.keyboard.press("Escape");
          await expect(page.locator("#commanderCardModal")).toBeHidden();
        },
        report
      );

      await runCheck(
        `${viewport.name}: all calculators reachable and readable`,
        checkRows,
        async () => {
          expect(CALCULATOR_OUTPUT_IDS).toHaveLength(21);
          for (const outputId of CALCULATOR_OUTPUT_IDS) {
            await openCalculatorCard(page, outputId);
            await assertMobileCalculatorReadability(page, outputId);
            const fuzz = await fuzzCalculatorForInvalidTokens(page, outputId);
            expect(fuzz.ok, `${outputId} fuzz leak: ${fuzz.bad || fuzz.reason}`).toBe(true);
            const card = page.locator(`#${outputId}`).locator(
              "xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]"
            );
            const buttons = card.locator("button.btn:visible");
            const primary = await buttons.count()
              ? buttons.first()
              : card.locator("select[onchange]:visible, input[oninput]:visible, input[onchange]:visible").first();
            await expect(primary).toBeVisible();
            const hit = await measureCalculatorPrimaryReachable(page, outputId);
            const calculatorTitle = (await card.locator(":scope > h2, :scope > h3").first().textContent())?.trim() || "Untitled calculator";
            expect(hit.ok, `${outputId} — ${calculatorTitle}: hit-test ${hit.reason}; ${JSON.stringify(hit)}`).toBe(true);
          }
        },
        report
      );

      await runCheck(
        `${viewport.name}: CLS <= 0.05`,
        checkRows,
        async () => {
          const cls = await page.evaluate(() => Number(window.__playerEyeCLS || 0));
          console.log(`${viewport.name} CLS: ${cls}`);
          if (cls > 0.05) {
            console.error(`${viewport.name} CLS exceeded 0.05; shifting element sources: ${JSON.stringify(await page.evaluate(() => window.__playerEyeShiftSamples || []))}`);
          }
          expect(cls).toBeLessThanOrEqual(0.05);
        },
        report
      );

      if (viewport.width === 375) {
        await runCheck(
          `${viewport.name}: input/label collision guard`,
          checkRows,
          async () => {
            const collisions = await measureLabelInputCollisions(page);
            expect(collisions).toEqual([]);
          },
          report
        );
      }

      await runCheck(
        `${viewport.name}: drawer/modal/accordion stability`,
        checkRows,
        async () => {
          await page.click(".tabs .tab[data-section='audit']");
          await page.click("#advisorToggle");
          await expect(page.locator("#miniAndrzej")).toBeVisible();
          await page.click("#miniAndrzej .advisor-close");
          await expect(page.locator("#miniAndrzej")).toBeHidden();
          for (const selector of [".scanner-quick-guide", "#tacticalSquadBuilder", "#backpackAllocator", "#tacticalCodex"]) {
            const ok = await toggleDetailsOpenClose(page, selector);
            expect(ok, selector).toBe(true);
          }
          const obstruction = await measureViewportObstructionBudget(page);
          expect(obstruction.oversized).toEqual([]);
          expect(obstruction.overlaps).toEqual([]);
        },
        report
      );

      await runCheck(
        `${viewport.name}: mobile touch targets >= 40px`,
        checkRows,
        async () => {
          const tooSmall = await measureTouchTargets(page);
          expect(tooSmall).toEqual([]);
        },
        report
      );

      await runCheck(
        `${viewport.name}: contrast on key CTA and tactical verdict`,
        checkRows,
        async () => {
          const primaryContrast = await readContrastForSelector(page, "#scanRunOcrPrimary");
          expect(primaryContrast.ok, JSON.stringify(primaryContrast)).toBe(true);
          await page.click("#advisorToggle");
          const verdictContrast = await readContrastForSelector(page, "#unifiedMiniBriefing .unified-advisor-verdict");
          expect(verdictContrast.ok, JSON.stringify(verdictContrast)).toBe(true);
          await page.click("#miniAndrzej .advisor-close");
        },
        report
      );

      await runCheck(
        `${viewport.name}: service worker version + offline resilience`,
        checkRows,
        async () => {
          await expect.poll(() => page.evaluate(() => "serviceWorker" in navigator)).toBe(true);
          await page.evaluate(() => navigator.serviceWorker.ready);
          await expect.poll(() => page.evaluate(async () => {
            const keys = await caches.keys();
            return keys.includes("titan-nexus-v31-2-2");
          }), { timeout: 10000 }).toBe(true);
          await expect.poll(() => page.evaluate(async () => {
            const registration = await navigator.serviceWorker.getRegistration();
            return registration?.active?.scriptURL || "";
          })).toContain("/sw.js");
          await page.context().setOffline(true);
          await page.reload({ waitUntil: "domcontentloaded" });
          await expect.poll(() => page.evaluate(() => window.__appReady === true)).toBe(true);
          await expect(page.locator("#appScreen")).toBeVisible();
          await expect(page.locator("#langSelect")).toBeVisible();
          await expect(page.locator("#scanRunOcrPrimary")).toBeVisible();
          await page.context().setOffline(false);
          await page.reload({ waitUntil: "domcontentloaded" });
          await expect.poll(() => page.evaluate(() => window.__appReady === true)).toBe(true);
        },
        report
      );

      await runCheck(
        `${viewport.name}: SEO/OpenGraph/manifest guard`,
        checkRows,
        async () => {
          const seo = await page.evaluate(() => {
            const content = selector => document.querySelector(selector)?.getAttribute("content") || "";
            const href = selector => document.querySelector(selector)?.getAttribute("href") || "";
            const manifestHref = href("link[rel='manifest']");
            return {
              title: document.title || "",
              description: content("meta[name='description']"),
              ogTitle: content("meta[property='og:title']"),
              ogDescription: content("meta[property='og:description']"),
              canonical: href("link[rel='canonical']"),
              manifestHref
            };
          });
          expect(seo.title.length).toBeGreaterThan(10);
          expect(seo.description.length).toBeGreaterThan(20);
          expect(seo.ogTitle.length).toBeGreaterThan(10);
          expect(seo.ogDescription.length).toBeGreaterThan(20);
          expect(seo.canonical.startsWith("https://")).toBe(true);
          expect(seo.manifestHref).toBeTruthy();
          const manifest = await page.evaluate(async () => {
            const href = document.querySelector("link[rel='manifest']")?.getAttribute("href");
            if (!href) return null;
            const response = await fetch(href, { cache: "no-store" });
            if (!response.ok) return null;
            return response.json();
          });
          expect(manifest?.name).toBeTruthy();
          expect(manifest?.short_name).toBeTruthy();
          expect(manifest?.start_url).toBeTruthy();
          expect(manifest?.display).toBe("standalone");
          expect(Array.isArray(manifest?.icons) && manifest.icons.length > 0).toBe(true);
        },
        report
      );

      await capturePlayerEyeScreens(page, viewport.name);
      report.push("");
    }

    report.push("## Language overflow/clipping matrix");
    report.push("");
    report.push("| Viewport | Lang | Overflow | Clipped buttons/tabs | RTL health | Details |");
    report.push("| --- | --- | --- | --- | --- | --- |");
    for (const row of languageRows) {
      report.push(
        `| ${row.viewport} | ${row.language} | ${toHex(row.overflow)} | ${toHex(row.clipped)} | ${toHex(row.rtl)} | ${row.details.replace(/\|/g, "\\|")} |`
      );
    }

    report.push("");
    report.push("## Session guards");
    report.push(`- Console errors: ${consoleErrors.length}`);
    report.push(`- Page errors: ${pageErrors.length}`);
    if (consoleErrors.length) report.push(`- console.error sample: ${consoleErrors[0]}`);
    if (pageErrors.length) report.push(`- pageerror sample: ${pageErrors[0]}`);

    const failedChecks = checkRows.filter(row => !row.ok);
    report.push("");
    report.push("## Executive scorecard");
    report.push(`- Total checks: ${checkRows.length}`);
    report.push(`- Passed: ${checkRows.length - failedChecks.length}`);
    report.push(`- Failed: ${failedChecks.length}`);
    report.push(`- Verdict: ${failedChecks.length === 0 && consoleErrors.length === 0 && pageErrors.length === 0 ? "PASS" : "FAIL"}`);

    fs.writeFileSync(path.join("test-results", "player-eye-report.md"), report.join("\n") + "\n", "utf8");

    expect(consoleErrors, "Zero-console-error guard failed").toEqual([]);
    expect(pageErrors, "Zero-pageerror guard failed").toEqual([]);
    expect(failedChecks, "Player-eye checks failed").toEqual([]);
  });
});
