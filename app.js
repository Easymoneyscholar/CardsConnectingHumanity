(() => {
  "use strict";

  // ---- CONFIG ----------------------------------------------------------
  // Replace with the Web App URL you get after deploying Code.gs (see that
  // file for deployment steps). Looks like:
  // https://script.google.com/macros/s/AKfycb.../exec
  const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbw3C5NIv3BLrHRk3HOC8DgIgarVEzuzo0VfuJD43CWxj7b67_ng2cf11tGB8k_BhK_vhA/exec";

  const QUEUE_KEY = "cch_rating_queue_v1";
  const FLUSH_INTERVAL_MS = 20000;
  const REQUEST_TIMEOUT_MS = 10000;

  // ---- STATE -------------------------------------------------------------
  let allPrompts = [];
  let session = {
    playerName: "",
    sessionLabel: "",
    deck: [],
    deckIndex: 0,
    currentPrompt: null,
  };
  let starGroups = {};

  // ---- DOM ----------------------------------------------------------------
  const screens = {
    start: document.getElementById("screen-start"),
    prompt: document.getElementById("screen-prompt"),
    rating: document.getElementById("screen-rating"),
    end: document.getElementById("screen-end"),
  };

  const startForm = document.getElementById("start-form");
  const playerNameInput = document.getElementById("player-name");
  const sessionLabelInput = document.getElementById("session-label");

  const promptTextEl = document.getElementById("prompt-text");
  const btnRate = document.getElementById("btn-rate");

  const ratingForm = document.getElementById("rating-form");
  const ratingPromptTextEl = document.getElementById("rating-prompt-text");
  const feedbackInput = document.getElementById("feedback");

  const btnRestart = document.getElementById("btn-restart");
  const syncStatusEl = document.getElementById("sync-status");

  // ---- SCREEN NAVIGATION ---------------------------------------------------
  function showScreen(name) {
    Object.values(screens).forEach((el) => el.classList.remove("active"));
    screens[name].classList.add("active");
  }

  // ---- DECK / SHUFFLE ------------------------------------------------------
  function shuffle(array) {
    const arr = array.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function startNewDeck() {
    session.deck = shuffle(allPrompts);
    session.deckIndex = 0;
  }

  function loadNextPrompt() {
    if (session.deckIndex >= session.deck.length) {
      showScreen("end");
      return;
    }
    session.currentPrompt = session.deck[session.deckIndex];
    session.deckIndex += 1;

    promptTextEl.textContent = session.currentPrompt.text;
    showScreen("prompt");
  }

  // ---- START SCREEN ---------------------------------------------------------
  startForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = playerNameInput.value.trim();
    if (!name) {
      playerNameInput.focus();
      return;
    }
    session.playerName = name;
    session.sessionLabel = sessionLabelInput.value.trim();

    startNewDeck();
    loadNextPrompt();
  });

  // ---- PROMPT SCREEN ---------------------------------------------------------
  btnRate.addEventListener("click", () => {
    resetRatingForm();
    ratingPromptTextEl.textContent = session.currentPrompt.text;
    showScreen("rating");
  });

  // ---- RATING SCREEN: STARS ---------------------------------------------------
  function createStarGroup(containerId, hiddenInputId) {
    const container = document.getElementById(containerId);
    const buttons = Array.from(container.querySelectorAll(".star"));
    const hiddenInput = document.getElementById(hiddenInputId);
    let selected = 0;

    function updateDisplay() {
      buttons.forEach((btn) => {
        const val = Number(btn.dataset.value);
        btn.classList.toggle("filled", val <= selected);
      });
    }

    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        selected = Number(btn.dataset.value);
        hiddenInput.value = String(selected);
        updateDisplay();
      });
    });

    return {
      get value() {
        return selected;
      },
      reset() {
        selected = 0;
        hiddenInput.value = "";
        updateDisplay();
      },
    };
  }

  starGroups = {
    quality: createStarGroup("star-quality", "quality-value"),
    depth: createStarGroup("star-depth", "depth-value"),
  };

  function resetRatingForm() {
    starGroups.quality.reset();
    starGroups.depth.reset();
    ratingForm.reset();
  }

  // ---- RATING SCREEN: SUBMIT ---------------------------------------------------
  ratingForm.addEventListener("submit", (e) => {
    e.preventDefault();

    if (!starGroups.quality.value) {
      window.alert("Please rate the Quality.");
      return;
    }
    if (!starGroups.depth.value) {
      window.alert("Please rate the Depth.");
      return;
    }

    const payload = {
      timestamp: new Date().toISOString(),
      player_name: session.playerName,
      session_label: session.sessionLabel,
      prompt_id: session.currentPrompt.id,
      prompt_text: session.currentPrompt.text,
      category: "",
      quality: starGroups.quality.value,
      depth: starGroups.depth.value,
      feedback: feedbackInput.value.trim(),
    };

    enqueuePayload(payload);
    flushQueue();

    loadNextPrompt();
  });

  // ---- END SCREEN ---------------------------------------------------------
  btnRestart.addEventListener("click", () => {
    showScreen("start");
  });

  // ---- SUBMISSION QUEUE (localStorage) ---------------------------------------
  function readQueue() {
    try {
      const raw = window.localStorage.getItem(QUEUE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (err) {
      return [];
    }
  }

  function writeQueue(queue) {
    try {
      window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    } catch (err) {
      // localStorage unavailable (e.g. private mode quota) — nothing more we can do.
    }
  }

  function enqueuePayload(payload) {
    const queue = readQueue();
    queue.push(payload);
    writeQueue(queue);
    updateSyncStatus();
  }

  function updateSyncStatus() {
    const count = readQueue().length;
    if (count === 0) {
      syncStatusEl.textContent = "";
      syncStatusEl.className = "sync-status";
    } else {
      syncStatusEl.textContent = `${count} rating${count === 1 ? "" : "s"} syncing…`;
      syncStatusEl.className = "sync-status pending";
    }
  }

  // Sends one payload to the Apps Script Web App.
  //
  // We use mode: "no-cors" with a text/plain body. Apps Script Web Apps do not
  // implement a CORS preflight (OPTIONS) handler, so a normal
  // "Content-Type: application/json" request gets blocked by the browser
  // before it ever reaches the script. text/plain avoids the preflight, and
  // the script still JSON.parses the body fine. Because the response is
  // opaque in no-cors mode, we can't read a real HTTP status back — we treat
  // "the request was sent without a network-level error" as success, and a
  // thrown error (offline, DNS failure, timeout) as failure to be retried.
  function sendPayload(payload) {
    return new Promise((resolve) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      fetch(APPS_SCRIPT_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })
        .then(() => {
          clearTimeout(timeoutId);
          resolve(true);
        })
        .catch(() => {
          clearTimeout(timeoutId);
          resolve(false);
        });
    });
  }

  let flushing = false;
  async function flushQueue() {
    if (flushing) return;
    flushing = true;
    try {
      let queue = readQueue();
      while (queue.length > 0) {
        const ok = await sendPayload(queue[0]);
        if (!ok) break;
        queue.shift();
        writeQueue(queue);
        updateSyncStatus();
      }
    } finally {
      flushing = false;
      updateSyncStatus();
    }
  }

  window.addEventListener("online", flushQueue);
  setInterval(flushQueue, FLUSH_INTERVAL_MS);

  // ---- INIT ---------------------------------------------------------------
  async function init() {
    updateSyncStatus();
    flushQueue();

    try {
      const res = await fetch("prompts.json");
      allPrompts = await res.json();
    } catch (err) {
      allPrompts = [];
      promptTextEl.textContent = "";
      startForm.querySelector("button").disabled = true;
      window.alert("Could not load the prompt deck (prompts.json). Please reload the page.");
    }
  }

  init();
})();
