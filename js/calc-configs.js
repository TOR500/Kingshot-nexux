(function () {
  const EVENT_RATE_FIELDS = {
    speed: "kRateSpeed",
    tg: "kRateTg",
    ttg: "kRateTtg",
    dust: "kRateDust",
    mythic: "kRateMythic",
    epic: "kRateEpic",
    essence: "kRateEssence",
    hammer: "kRateHammer",
    mithril: "kRateMithril",
    widget: "kRateWidget",
    charm: "kRateCharm",
    gear: "kRateGear"
  };

  const KVK_DEFAULT_RATES = {
    speed: 30,
    tg: 2000,
    ttg: 30000,
    dust: 1000,
    mythic: 3040,
    epic: 1220,
    essence: 4000,
    hammer: 4000,
    mithril: 144000,
    widget: 8000,
    charm: 70,
    gear: 36
  };

  const TRUEGOLD_LEVELS = [
    { tg: 660, ttg: 0 },
    { tg: 790, ttg: 0 },
    { tg: 1190, ttg: 0 },
    { tg: 1400, ttg: 0 },
    { tg: 1675, ttg: 0 },
    { tg: 1850, ttg: 45 },
    { tg: 2100, ttg: 75 },
    { tg: 2450, ttg: 120 }
  ];

  const SHARD_STAR_COSTS = [10, 40, 115, 300, 600];
  const VIP_CUMULATIVE = { 5: 35000, 6: 75000, 7: 150000, 8: 300000, 9: 600000, 10: 1200000, 11: 2400000, 12: 4500000 };

  window.CALC_CONFIGS = {
    bag: {
      outputId: "bagOut",
      inputs: {
        m1: { id: "sp1m", min: 0 },
        m5: { id: "sp5m", min: 0 },
        h1: { id: "sp1h", min: 0 },
        h3: { id: "sp3h", min: 0 },
        h8: { id: "sp8h", min: 0 },
        h24: { id: "sp24h", min: 0 }
      },
      multipliers: { m1: 1, m5: 5, h1: 60, h3: 180, h8: 480, h24: 1440, kvkPerMinute: 30 },
      compute(values, options = {}) {
        const totalMins = window.DoaGameMath ?
          window.DoaGameMath.speedupMinutes(values) :
          values.m1 * this.multipliers.m1 + values.m5 * this.multipliers.m5 + values.h1 * this.multipliers.h1 +
            values.h3 * this.multipliers.h3 + values.h8 * this.multipliers.h8 + values.h24 * this.multipliers.h24;
        const totalHours = (totalMins / 60).toFixed(1);
        const totalDays = (totalMins / 1440).toFixed(2);
        const kvkPts = totalMins * this.multipliers.kvkPerMinute;
        const kSpeedEl = document.getElementById("kSpeed");
        if (kSpeedEl && !options.demo) kSpeedEl.value = totalMins;
        return { totalMins, totalHours, totalDays, kvkPts };
      },
      render(result) {
        return '<div><strong>🎒 ' + t("bagSpeedupsTotal") + "</strong> " + result.totalHours + "h (" + result.totalDays + " " + t("days") + ")</div>" +
          '<div class="result-summary-block">' + formatSummaryLine(t("minutes"), result.totalMins, result.totalMins) + "</div>" +
          '<div><strong>🏆 ' + t("bagKvkPoints") + '</strong> <span style="color:var(--ok)">' + result.kvkPts.toLocaleString() + " " + t("pointsUnit") + "</span></div>";
      }
    },
    kvk: {
      outputId: "kvkOut",
      inputs: {
        mins: { id: "kSpeed", min: 0 }, tg: { id: "kTg", min: 0 }, ttg: { id: "kTtg", min: 0 }, dust: { id: "kDust", min: 0 },
        mythic: { id: "kMythic", min: 0 }, epic: { id: "kEpic", min: 0 }, essence: { id: "kEssence", min: 0 },
        hammer: { id: "kHammer", min: 0 }, mithril: { id: "kMithril", min: 0 }, widget: { id: "kWidget", min: 0 },
        charmSc: { id: "kCharmPts", min: 0 }, gearSc: { id: "kGearPts", min: 0 }
      },
      rates: EVENT_RATE_FIELDS,
      defaults: KVK_DEFAULT_RATES,
      compute(values) {
        const modeEl = document.getElementById("kMode");
        if (!modeEl || !modeEl.selectedOptions[0]) return { error: t("eventRatesMissing") };
        const mode = modeEl.value || "kvk";
        const rateValues = Object.fromEntries(Object.entries(this.rates).map(([key, id]) => [key, Math.max(0, Number(document.getElementById(id)?.value || 0))]));
        if (mode !== "kvk" && Object.values(rateValues).every(rate => rate === 0)) return { error: t("eventRatesMissing") };
        const total = values.mins * rateValues.speed + values.tg * rateValues.tg + values.ttg * rateValues.ttg + values.dust * rateValues.dust +
          values.mythic * rateValues.mythic + values.epic * rateValues.epic + values.essence * rateValues.essence + values.hammer * rateValues.hammer +
          values.mithril * rateValues.mithril + values.widget * rateValues.widget + values.charmSc * rateValues.charm + values.gearSc * rateValues.gear;
        if (!Number.isFinite(total) || total < 0) return { error: t("invalidCalcInput") };
        return { total, eventName: modeEl.selectedOptions[0].textContent || "" };
      },
      render(result) {
        return '<div><strong>🎯 ' + t("kvkTotalLabel") + " " + escapeHtml(result.eventName) + ":</strong></div>" +
          '<div class="result-summary-block">' + formatSummaryLine(t("pointsUnit"), Math.round(result.total), Math.round(result.total)) + "</div>";
      }
    },
    truegold: {
      outputId: "tgOut",
      inputs: {
        cur: { id: "tgCur", min: 0, max: 7 },
        tar: { id: "tgTar", min: 0, max: 8 },
        ownTg: { id: "tgOwned", min: 0 },
        ownTtg: { id: "ttgOwned", min: 0 },
        ownDust: { id: "tgDustOwned", min: 0 },
        troopTypes: { id: "tgTroopTypes", min: 1, max: 3 },
        hoursPerLevel: { id: "tgHoursPerLevel", min: 0 },
        powerPerLevel: { id: "tgPowerPerLevel", min: 0 }
      },
      presets: TRUEGOLD_LEVELS,
      thresholds: { minMultiplier: 1, coreMultiplier: 2.45, fullMultiplier: 2.85 },
      compute(values) {
        const scope = document.getElementById("tgScope")?.value || "full";
        if (values.tar <= values.cur) return { error: t("invalidTargetLevel") };
        if (values.cur >= this.presets.length || values.tar > this.presets.length) return { error: t("invalidTargetLevel") };
        if (![values.ownTg, values.ownTtg, values.ownDust, values.troopTypes, values.hoursPerLevel, values.powerPerLevel]
          .every(value => Number.isFinite(value) && value >= 0)) return { error: t("invalidTargetLevel") };
        const mult = scope === "tc_only" ? this.thresholds.minMultiplier : (scope === "core" ? this.thresholds.coreMultiplier : this.thresholds.fullMultiplier);
        let reqTg = 0;
        let reqTtg = 0;
        let remainingTg = values.ownTg;
        let remainingTtg = values.ownTtg;
        let affordableLevel = values.cur;
        let nextTg = 0;
        let nextTtg = 0;
        for (let i = values.cur; i < values.tar; i++) {
          const levelTg = Math.round(this.presets[i].tg * mult);
          const levelTtg = Math.round(this.presets[i].ttg * mult);
          reqTg += levelTg;
          reqTtg += levelTtg;
          if (remainingTg >= levelTg && remainingTtg >= levelTtg) {
            remainingTg -= levelTg;
            remainingTtg -= levelTtg;
            affordableLevel = i + 1;
          } else {
            nextTg = levelTg;
            nextTtg = levelTtg;
            break;
          }
        }
        const tgShortage = window.DoaGameMath?.resourceShortage(0, reqTg, values.ownTg) ||
          { missing: Math.max(0, reqTg - values.ownTg), remaining: Math.min(reqTg, values.ownTg) };
        const ttgShortage = window.DoaGameMath?.resourceShortage(0, reqTtg, values.ownTtg) ||
          { missing: Math.max(0, reqTtg - values.ownTtg) };
        const dustNeed = Math.floor(values.troopTypes) * 13421;
        const dustShortage = window.DoaGameMath?.resourceShortage(0, dustNeed, values.ownDust) ||
          { missing: Math.max(0, dustNeed - values.ownDust) };
        const timeField = document.getElementById("tgHoursPerLevel");
        const powerField = document.getElementById("tgPowerPerLevel");
        return {
          ...values, reqTg, reqTtg, affordableLevel,
          nextTg, nextTtg,
          missingNextTg: Math.max(0, nextTg - remainingTg),
          missingNextTtg: Math.max(0, nextTtg - remainingTtg),
          missingTg: tgShortage.missing,
          missingTtg: ttgShortage.missing,
          dustNeed,
          missingDust: dustShortage.missing,
          timeKnown: Boolean(timeField?.value.trim()),
          powerKnown: Boolean(powerField?.value.trim()),
          timeGain: (values.tar - values.cur) * values.hoursPerLevel,
          powerGain: (values.tar - values.cur) * values.powerPerLevel,
          targetCovered: affordableLevel >= values.tar,
          kvkPts: reqTg * 2000 + reqTtg * 30000
        };
      },
      render(result) {
        const affordableLabel = result.affordableLevel === 0 ? "TC 30" : "TG" + result.affordableLevel;
        return '<div><strong>🔥 ' + tf("truegoldNeed", { from: result.cur, to: result.tar }) + '</strong></div>' +
          '<div class="result-summary-block">' + formatSummaryLine(t("pointsTg"), result.ownTg, result.reqTg) +
          (result.reqTtg > 0 ? formatSummaryLine(t("ownedTemperedTg"), result.ownTtg, result.reqTtg) : "") +
          formatSummaryLine(t("academyDust"), result.ownDust, result.dustNeed) + "</div>" +
          '<div class="result-summary-block"><div class="info-box ' +
          (result.targetCovered && result.missingDust === 0 ? "good-box" : "mistake-box") + '">' +
          (result.targetCovered ?
            (result.missingDust > 0 ? t("tgDustIncomplete") : t("truegoldTargetCovered")) :
            tf("truegoldAffordableLevel", { level: affordableLabel }) + "<br>" +
            tf("truegoldNextShortfall", {
              tg: result.nextTg.toLocaleString(),
              ttg: result.nextTtg.toLocaleString(),
              missingTg: result.missingNextTg.toLocaleString(),
              missingTtg: result.missingNextTtg.toLocaleString()
            })) + "</div></div>" +
          (result.timeKnown ? '<div>' + tf("tgTimeResult", { value: result.timeGain.toLocaleString() }) + "</div>" : "") +
          (result.powerKnown ? '<div>' + tf("tgPowerResult", { value: result.powerGain.toLocaleString() }) + "</div>" : "") +
          '<div style="margin-top:6px;color:var(--ok)"><strong>🏆 ' + t("kvkDayOnePoints") + ":</strong> " + result.kvkPts.toLocaleString() + " " + t("pointsUnit") + "</div>";
      }
    },
    shards: {
      outputId: "shardOut",
      inputs: { cur: { id: "shCur", min: 0, max: 4 }, tar: { id: "shTar", min: 0, max: 5 }, owned: { id: "shOwned", min: 0 } },
      presets: SHARD_STAR_COSTS,
      compute(values) {
        if (values.tar <= values.cur) return { error: t("invalidTargetStar") };
        if (values.cur >= this.presets.length || values.tar > this.presets.length) return { error: t("invalidTargetStar") };
        let needed = 0;
        for (let i = values.cur; i < values.tar; i++) needed += this.presets[i];
        return { ...values, needed, kvkPts: needed * 3040 };
      },
      render(result) {
        return '<div><strong>⭐ ' + tf("shardNeed", { from: result.cur, to: result.tar }) + '</strong></div>' +
          '<div class="result-summary-block">' + formatSummaryLine(t("shards"), result.owned, result.needed) + "</div>" +
          '<div><strong>🏆 ' + t("kvkDayTwoPoints") + ":</strong> " + result.kvkPts.toLocaleString() + " " + t("pointsUnit") + " (3,040 " + t("pointsUnit") + " / " + t("shards") + ")</div>";
      }
    },
    pets: {
      outputId: "petOut",
      inputs: { food: { id: "petFood", min: 0 }, marks: { id: "petMarks", min: 0 }, medals: { id: "petMedals", min: 0 } },
      multipliers: { marks: 1000, medals: 15000, foodChunk: 100, foodPoints: 50 },
      compute(values) {
        const pts = values.marks * this.multipliers.marks + values.medals * this.multipliers.medals +
          Math.floor(values.food / this.multipliers.foodChunk) * this.multipliers.foodPoints;
        return { pts };
      },
      render(result) {
        return '<div><strong>🐺 ' + t("petsDayThreePoints") + ':</strong></div>' +
          '<div class="result-summary-block">' + formatSummaryLine(t("pointsUnit"), result.pts, result.pts) + "</div>" +
          '<div style="font-size:12px;color:var(--muted);margin-top:4px">💡 ' + t("petsPlanningHint") + '</div>';
      }
    },
    vip: {
      outputId: "vipOut",
      inputs: { cur: { id: "vipCur", min: 5, max: 12 }, tar: { id: "vipTar", min: 5, max: 12 }, owned: { id: "vipOwned", min: 0 } },
      thresholds: VIP_CUMULATIVE,
      compute(values) {
        if (values.tar <= values.cur || !this.thresholds[values.cur] || !this.thresholds[values.tar]) return { error: t("invalidVipTarget") };
        const neededTotal = this.thresholds[values.tar] - this.thresholds[values.cur];
        return { ...values, neededTotal, req: Math.max(0, neededTotal - values.owned) };
      },
      render(result) {
        return '<div><strong>👑 ' + tf("vipPointsMissing", { from: result.cur, to: result.tar }) + '</strong></div>' +
          '<div class="result-summary-block">' + formatSummaryLine("VIP " + t("pointsUnit"), result.owned, result.neededTotal) + "</div>" +
          '<div style="font-size:12px;color:var(--accent)">1 Gem = 1 VIP ' + t("pointsUnit") + " | " + t("calcSummaryMissing") + ": " + result.req.toLocaleString() + "</div>" +
          '<div style="font-size:12px;color:var(--info);margin-top:4px">💡 ' + t("vipPlanningHint") + '</div>';
      }
    }
  };
})();
