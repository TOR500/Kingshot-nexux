(function () {
  "use strict";

  const events = Object.freeze({
    bear: { target: "bearOut", hint: "bearSimHint", label: "advisorProOpenBear" },
    kvk: { target: "kvkOut", mode: "kvk", hint: "pointsModeHint", label: "advisorProOpenEvents" },
    castle: { target: "simOut", hint: "marchCompositionHint", label: "simulateBattle" },
    hog: { target: "kvkOut", mode: "kvk", hint: "pointsModeHint", label: "advisorProOpenEvents" },
    mobilization: { target: "kvkOut", mode: "mobilization", hint: "pointsModeHint", label: "advisorProOpenEvents" }
  });
  const hogPhases = Object.freeze({
    day1: { target: "tgOut", hint: "truegoldCalcHint", label: "advisorProOpenTruegold" },
    day2: { target: "shardOut", hint: "shardCalcHint", label: "advisorProOpenShards" },
    day3: { target: "petOut", hint: "kvkChecklistRules", label: "petsCalcTitle" },
    day4: { target: "troopOut", hint: "kvkChecklistRules", label: "advisorProOpenTroops" },
    day5: { target: "ggOut", hint: "kvkChecklistRules", label: "advisorProOpenGear" }
  });
  let observer;
  let clockTimer;

  function setTranslation(element, key) {
    element.dataset.i18n = key;
    if (typeof window.t === "function") {
      const text = window.t(key);
      element.textContent = text === key ? "" : text;
    }
  }

  function updateClock() {
    const clock = document.querySelector("[data-unified-event-clock]");
    if (!clock) return;
    const now = new Date();
    clock.dateTime = now.toISOString();
    clock.textContent = now.toISOString().replace("T", " ").slice(0, 19) + " UTC";
  }

  function initialize() {
    const root = document.querySelector("[data-unified-event]");
    if (!root || root.dataset.unifiedEventBound === "true") return;
    const choice = root.querySelector("[data-unified-event-choice]");
    const phase = root.querySelector("[data-unified-event-phase]");
    const hint = root.querySelector("[data-unified-event-hint]");
    const unsupported = root.querySelector("[data-unified-event-unsupported]");
    const button = root.querySelector("[data-unified-event-open]");
    const clock = root.querySelector("[data-unified-event-clock]");
    if (!choice || !phase || !hint || !unsupported || !button || !clock) return;

    function selectedEvent() {
      return Object.prototype.hasOwnProperty.call(events, choice.value) ? events[choice.value] : null;
    }

    function selectedRoute() {
      const event = selectedEvent();
      if (!event) return null;
      if (phase.value === "other") return event;
      if (choice.value === "hog" && Object.prototype.hasOwnProperty.call(hogPhases, phase.value)) {
        return hogPhases[phase.value];
      }
      return null;
    }

    function render() {
      const route = selectedRoute();
      button.disabled = !route;
      unsupported.hidden = !route || phase.value !== "other";
      if (route) {
        setTranslation(hint, route.hint);
        setTranslation(button, route.label);
      } else {
        hint.textContent = "";
        delete hint.dataset.i18n;
        setTranslation(button, "advisorProOpenEvents");
      }
    }

    choice.addEventListener("change", () => {
      phase.value = "";
      phase.disabled = !selectedEvent();
      phase.querySelectorAll("[data-hog-phase]").forEach(option => {
        option.hidden = choice.value !== "hog";
        option.disabled = choice.value !== "hog";
      });
      render();
    });
    phase.addEventListener("change", render);
    button.addEventListener("click", () => {
      const event = selectedRoute();
      if (!event || !document.getElementById(event.target) ||
          typeof window.openAdvisorCalculator !== "function") return;
      window.openAdvisorCalculator(event.target, event.mode);
    });
    root.dataset.unifiedEventBound = "true";
    root.hidden = false;
    render();
    updateClock();
    if (!clockTimer) clockTimer = window.setInterval(updateClock, 1000);
    observer?.disconnect();
  }

  function observeMount() {
    initialize();
    const mount = document.getElementById("appScreen");
    if (!mount || mount.querySelector("[data-unified-event][data-unified-event-bound]")) return;
    observer = new MutationObserver(initialize);
    observer.observe(mount, { childList: true });
  }

  window.initUnifiedEvent = initialize;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", observeMount, { once: true });
  } else {
    observeMount();
  }
})();
