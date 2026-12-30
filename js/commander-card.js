(function () {
  "use strict";

  const CARD_WIDTH = 1200;
  const CARD_HEIGHT = 630;
  const PIXEL_RATIO = 2;
  const CARD_NAME = "doa-commander-card.png";
  let dialog;
  let canvas;
  let accessibleSummary;
  let returnFocus;
  let closeEventHandler;
  let listenersReady = false;

  const translate = key => typeof window.t === "function" ? window.t(key) : key;
  const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  function getProfileMode() {
    return typeof currentProfileMode === "string" ? currentProfileMode : "empty";
  }

  function getStatus() {
    const status = typeof updateBattleStatus === "function" ? updateBattleStatus() : {};
    return {
      ...status,
      furnace: document.getElementById("audFurnace")?.value.trim() || "",
      score: document.getElementById("audScoreVal")?.textContent.trim() || "",
      rank: document.getElementById("audRankBadge")?.textContent.trim() || "",
      nextStep: document.getElementById("profileNextStepText")?.textContent.trim() ||
        translate("profileNextStepEmpty"),
      mode: getProfileMode(),
      hasData: Boolean(status.hasData)
    };
  }

  function ensureDialog() {
    if (dialog?.isConnected) return dialog;

    const node = document.createElement("dialog");
    node.id = "commanderCardModal";
    node.className = "commander-card-dialog";
    node.setAttribute("role", "dialog");
    node.setAttribute("aria-labelledby", "commanderCardTitle");

    const content = document.createElement("section");
    content.className = "commander-card-content";
    content.innerHTML = `
      <header class="commander-card-header">
        <h2 id="commanderCardTitle" class="commander-card-title">${escapeHtml(translate("battleStatusTitle"))}</h2>
        <button type="button" class="btn commander-card-close" data-commander-card-close
          aria-label="${escapeHtml(translate("dialogClose"))}">${escapeHtml(translate("dialogClose"))}</button>
      </header>
      <canvas id="commanderCardCanvas" width="${CARD_WIDTH * PIXEL_RATIO}" height="${CARD_HEIGHT * PIXEL_RATIO}"
        role="img" aria-describedby="commanderCardAccessibleSummary"
        class="commander-card-canvas"></canvas>
      <p id="commanderCardAccessibleSummary" class="commander-card-accessible-summary"></p>
      <div class="commander-card-actions">
        <button type="button" class="btn info commander-card-download" id="commanderCardDownload">${escapeHtml(translate("commanderPng"))}</button>
        <button type="button" class="btn ok commander-card-share" id="commanderCardShare" data-i18n="commanderCardShare">${escapeHtml(translate("commanderCardShare"))}</button>
      </div>`;

    node.append(content);
    document.body.append(node);
    dialog = node;
    canvas = node.querySelector("#commanderCardCanvas");
    accessibleSummary = node.querySelector("#commanderCardAccessibleSummary");
    node.querySelector("[data-commander-card-close]").addEventListener("click", closeCommanderCard);
    node.querySelector("#commanderCardDownload").addEventListener("click", downloadPng);
    node.querySelector("#commanderCardShare").addEventListener("click", sharePng);
    node.addEventListener("click", event => {
      if (event.target === node) closeCommanderCard();
    });
    closeEventHandler = () => {
      node.removeAttribute("aria-modal");
      returnFocus?.focus?.({ preventScroll: true });
      returnFocus = null;
    };
    node.addEventListener("close", closeEventHandler);
    node.addEventListener("cancel", event => {
      event.preventDefault();
      closeCommanderCard();
    });

    if (!listenersReady) {
      document.addEventListener("input", onProfileInput, true);
      document.addEventListener("change", onProfileInput, true);
      window.addEventListener("resize", () => {
        if (dialog?.open) renderCard();
      });
      listenersReady = true;
    }
    return dialog;
  }

  function onProfileInput(event) {
    if (!dialog?.open || !event.target?.matches?.("#audNick, #audPower, #audFurnace, #audTier, #tgOwned, #audVip, #audKvkReady")) return;
    renderCard();
  }

  function fitText(ctx, text, maxWidth) {
    const value = String(text || "");
    if (ctx.measureText(value).width <= maxWidth) return value;
    let shortened = value;
    while (shortened.length > 1 && ctx.measureText(`${shortened}…`).width > maxWidth) {
      shortened = shortened.slice(0, -1);
    }
    return `${shortened}…`;
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 2) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    let line = "";
    let lineCount = 0;
    for (let index = 0; index < words.length; index++) {
      const word = words[index];
      const candidate = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(candidate).width > maxWidth) {
        ctx.fillText(line, x, y);
        y += lineHeight;
        lineCount++;
        line = word;
        if (lineCount === maxLines - 1) {
          const rest = [line, ...words.slice(index + 1)].join(" ");
          ctx.fillText(fitText(ctx, rest, maxWidth), x, y);
          return y + lineHeight;
        }
      } else {
        line = candidate;
      }
    }
    if (line) {
      ctx.fillText(fitText(ctx, line, maxWidth), x, y);
      return y + lineHeight;
    }
    return y;
  }

  function drawCrest(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#f5b041";
    ctx.strokeStyle = "#f5b041";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(48, 0);
    ctx.lineTo(92, 16);
    ctx.lineTo(86, 68);
    ctx.quadraticCurveTo(80, 96, 48, 114);
    ctx.quadraticCurveTo(16, 96, 10, 68);
    ctx.lineTo(4, 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#111827";
    ctx.beginPath();
    ctx.moveTo(48, 10);
    ctx.lineTo(81, 22);
    ctx.lineTo(76, 65);
    ctx.quadraticCurveTo(72, 84, 48, 100);
    ctx.quadraticCurveTo(24, 84, 20, 65);
    ctx.lineTo(15, 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 62px Georgia,serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("D", 48, 56);
    ctx.restore();
  }

  function drawCard(status) {
    const pixelScale = PIXEL_RATIO;
    if (canvas.width !== CARD_WIDTH * PIXEL_RATIO) canvas.width = CARD_WIDTH * PIXEL_RATIO;
    if (canvas.height !== CARD_HEIGHT * PIXEL_RATIO) canvas.height = CARD_HEIGHT * PIXEL_RATIO;
    const ctx = canvas?.getContext("2d");
    if (!ctx) throw new Error("canvas-unavailable");
    ctx.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
    ctx.clearRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

    const gradient = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
    gradient.addColorStop(0, "#090d16");
    gradient.addColorStop(1, "#101a2b");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
    ctx.fillStyle = "rgba(18,26,43,.9)";
    ctx.strokeStyle = "rgba(245,176,65,.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(24, 24, CARD_WIDTH - 48, CARD_HEIGHT - 48, 22);
    ctx.fill();
    ctx.stroke();

    drawCrest(ctx, 58, 48);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#f5b041";
    ctx.font = "700 27px system-ui,sans-serif";
    ctx.fillText("DOA • KINGSHOT NEXUS PRO", 172, 86);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 34px system-ui,sans-serif";
    ctx.fillText(translate("battleStatusTitle"), 172, 132);

    const isDemo = status.mode === "demo";
    ctx.fillStyle = isDemo ? "#a855f7" : "#3b82f6";
    ctx.beginPath();
    ctx.roundRect(870, 62, 250, 48, 24);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "700 18px system-ui,sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(translate(isDemo ? "profileModeDemo" : "profileModeUser"), 995, 92, 225);
    ctx.textAlign = "left";

    ctx.strokeStyle = "rgba(255,255,255,.12)";
    ctx.beginPath();
    ctx.moveTo(62, 166);
    ctx.lineTo(1138, 166);
    ctx.stroke();

    const scoreAndRank = [status.score, status.rank].filter(Boolean).join(" · ");
    const rows = [
      [translate("auditNickname"), status.name],
      [translate("auditPower"), status.power],
      [translate("commanderRankStatus"), scoreAndRank],
      [translate("commanderFurnace"), status.furnace],
      [translate("auditTroopTier"), status.tier],
      [translate("ownedTruegold"), status.truegold],
      [translate("pointsSpeed"), status.speedups],
      [translate("commanderReadiness"), status.kvk]
    ].filter(([, value]) => value);

    let y = 202;
    ctx.font = "600 20px system-ui,sans-serif";
    for (const [label, value] of rows) {
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(fitText(ctx, label, 350), 70, y);
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(fitText(ctx, value, 650), 455, y);
      y += 35;
    }

    const nextY = Math.max(485, y + 5);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 21px system-ui,sans-serif";
    ctx.fillText(translate("profileNextStep"), 70, nextY);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "18px system-ui,sans-serif";
    wrapText(ctx, status.nextStep, 70, nextY + 34, 1040, 27, 2);

    ctx.strokeStyle = "rgba(255,255,255,.12)";
    ctx.beginPath();
    ctx.moveTo(62, 568);
    ctx.lineTo(1138, 568);
    ctx.stroke();
    ctx.fillStyle = "#93c5fd";
    ctx.font = "16px system-ui,sans-serif";
    ctx.fillText(fitText(ctx, getApplicationUrl(), 1060), 70, 600);
  }

  function getApplicationUrl() {
    const url = new URL(window.SITE_CONFIG?.appBaseUrl || window.location.href);
    url.hash = "";
    url.search = "";
    return url.toString();
  }

  function renderAccessibleSummary(status) {
    const items = [
      [translate("auditNickname"), status.name],
      [translate("auditPower"), status.power],
      [translate("commanderRankStatus"), [status.score, status.rank].filter(Boolean).join(" · ")],
      [translate("commanderFurnace"), status.furnace],
      [translate("auditTroopTier"), status.tier],
      [translate("ownedTruegold"), status.truegold],
      [translate("pointsSpeed"), status.speedups],
      [translate("commanderReadiness"), status.kvk]
    ].filter(([, value]) => value);
    accessibleSummary.textContent = [
      translate(status.mode === "demo" ? "profileModeDemo" : "profileModeUser"),
      ...items.map(([label, value]) => `${label} ${value}`),
      `${translate("profileNextStep")} ${status.nextStep}`,
      getApplicationUrl()
    ].join(". ");
    canvas.setAttribute("aria-label", `${translate("battleStatusTitle")}. ${accessibleSummary.textContent}`);
  }

  function renderCard() {
    try {
      const status = getStatus();
      if (!status.hasData) {
        closeCommanderCard();
        if (typeof window.showToast === "function") window.showToast(translate("profileAuditNeedsData"));
        return false;
      }
      drawCard(status);
      renderAccessibleSummary(status);
      return true;
    } catch (error) {
      reportPngError(error);
      return false;
    }
  }

  function refreshCommanderCard() {
    if (!dialog?.isConnected) return;
    dialog.querySelector("#commanderCardTitle").textContent = translate("battleStatusTitle");
    const close = dialog.querySelector("[data-commander-card-close]");
    close.textContent = translate("dialogClose");
    close.setAttribute("aria-label", translate("dialogClose"));
    dialog.querySelector("#commanderCardDownload").textContent = translate("commanderPng");
    dialog.querySelector("#commanderCardShare").textContent = translate("commanderCardShare");
    if (dialog.open) renderCard();
  }

  function openCommanderCard() {
    const status = getStatus();
    if (!status.hasData) {
      if (typeof window.showToast === "function") window.showToast(translate("profileAuditNeedsData"));
      return false;
    }
    const node = ensureDialog();
    returnFocus = document.activeElement;
    node.setAttribute("aria-modal", "true");
    if (!node.open) {
      if (typeof node.showModal === "function") node.showModal();
      else {
        node.setAttribute("open", "");
      }
    }
    renderCard();
    node.querySelector("[data-commander-card-close]")?.focus({ preventScroll: true });
    return true;
  }

  function closeCommanderCard() {
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else {
      dialog.removeAttribute("open");
      dialog.removeAttribute("aria-modal");
    }
  }

  function clearCommanderCard() {
    if (!dialog) return;
    const oldDialog = dialog;
    if (closeEventHandler) oldDialog.removeEventListener("close", closeEventHandler);
    if (canvas) {
      canvas.width = 1;
      canvas.height = 1;
    }
    if (accessibleSummary) accessibleSummary.textContent = "";
    if (typeof oldDialog.close === "function" && oldDialog.open) oldDialog.close();
    oldDialog.removeAttribute("aria-modal");
    oldDialog.removeAttribute("open");
    oldDialog.remove();
    dialog = null;
    canvas = null;
    accessibleSummary = null;
    returnFocus = null;
    closeEventHandler = null;
  }

  function createPngBlob() {
    return new Promise((resolve, reject) => {
      if (!canvas?.toBlob) {
        reject(new Error("canvas-export-unavailable"));
        return;
      }
      try {
        const exportCanvas = document.createElement("canvas");
        exportCanvas.width = CARD_WIDTH;
        exportCanvas.height = CARD_HEIGHT;
        const context = exportCanvas.getContext("2d");
        if (!context) throw new Error("canvas-unavailable");
        context.drawImage(canvas, 0, 0, CARD_WIDTH, CARD_HEIGHT);
        exportCanvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("empty-png-blob")), "image/png");
      } catch (error) {
        reject(error);
      }
    });
  }

  function downloadBlob(blob) {
    if (!window.URL?.createObjectURL) throw new Error("download-unavailable");
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = CARD_NAME;
    link.style.display = "none";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  }

  function reportPngError(error) {
    console.error("Could not generate or share the commander card:", error);
    if (typeof window.showToast === "function") window.showToast(translate("commanderPngError"), "error");
  }

  async function downloadPng() {
    try {
      if (!renderCard()) return;
      downloadBlob(await createPngBlob());
    } catch (error) {
      reportPngError(error);
    }
  }

  async function sharePng() {
    try {
      if (!renderCard()) return;
      const blob = await createPngBlob();
      if (typeof File === "function" && typeof navigator.share === "function") {
        const file = new File([blob], CARD_NAME, { type: "image/png" });
        try {
          if (!navigator.canShare || navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: translate("battleStatusTitle") });
            return;
          }
        } catch (error) {
          if (error?.name === "AbortError") return;
        }
      }
      downloadBlob(blob);
    } catch (error) {
      reportPngError(error);
    }
  }

  window.openCommanderCard = openCommanderCard;
  window.closeCommanderCard = closeCommanderCard;
  window.clearCommanderCard = clearCommanderCard;
  window.refreshCommanderCard = refreshCommanderCard;
})();
