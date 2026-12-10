/* LostLink AI — API-backed demo client.
 * Every score, code and dashboard row below comes from the live backend.
 * No demo answers, no hard-coded percentages, no fixed pickup code.
 */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const pageNames = ["home", "found", "lost", "matches", "verify", "admin", "evaluation"];
  const CLAIMANT_KEY = "lostlink.claimantId";
  const ADMIN_KEY = "lostlink.adminKey";
  const DESK = "Main Security Desk";

  const state = {
    claimantId: localStorage.getItem(CLAIMANT_KEY) || "demo-claimant",
    adminKey: sessionStorage.getItem(ADMIN_KEY) || "",
    meta: null,
    health: false,
    stats: null,
    matches: [],
    selected: null,
    session: null,
    questions: [],
    qi: 0,
    answers: [],
    dashboard: null,
    journey: 0
  };

  /* ── tiny helpers ─────────────────────────────────────────────────────── */
  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));

  const pct = (value) => `${Math.round(Number(value || 0) * 100)}%`;
  const num = (value) => (value === null || value === undefined ? "—" : Number(value).toFixed(2));

  function fmtDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "unknown";
    return date.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function relative(iso) {
    const date = new Date(iso).getTime();
    if (!Number.isFinite(date)) return "unknown";
    const minutes = Math.round((Date.now() - date) / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 48) return `${hours} h ago`;
    return `${Math.round(hours / 24)} d ago`;
  }

  let toastTimer;
  function toast(message, bad = false) {
    const el = $("toast");
    el.textContent = message;
    el.style.background = bad ? "var(--red)" : "";
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  }

  function setJourney(step) {
    state.journey = Math.max(state.journey, step);
    [1, 2, 3, 4].forEach((i) => {
      const el = $(`j${i}`);
      if (!el) return;
      el.classList.toggle("done", i <= state.journey);
      el.classList.toggle("now", i === state.journey + 1);
    });
  }

  function countUp() {
    document.querySelectorAll("[data-count]").forEach((el) => {
      const target = Number(el.dataset.count || 0);
      if (!Number.isFinite(target) || target === 0) {
        el.textContent = String(target || 0);
        return;
      }
      let start = null;
      const step = (ts) => {
        if (!start) start = ts;
        const progress = Math.min((ts - start) / 900, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = String(Math.round(target * eased));
        if (progress < 1) requestAnimationFrame(step);
        else el.textContent = String(target);
      };
      requestAnimationFrame(step);
    });
  }

  function animateBars(root) {
    root.querySelectorAll("[data-w]").forEach((bar) => {
      bar.style.width = "0";
      requestAnimationFrame(() => {
        setTimeout(() => { bar.style.width = `${Number(bar.dataset.w || 0)}%`; }, 60);
      });
    });
  }

  /* ── API layer ────────────────────────────────────────────────────────── */
  async function api(path, options = {}) {
    const headers = { "x-claimant-id": state.claimantId };
    if (options.admin) headers["x-admin-key"] = state.adminKey || options.admin;
    let body = options.body;
    if (body && !(body instanceof FormData)) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(body);
    }
    const response = await fetch(`/api${path}`, {
      method: options.method || (body ? "POST" : "GET"),
      headers,
      body,
      credentials: "same-origin"
    });
    const text = await response.text();
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch { payload = { raw: text }; }
    if (!response.ok) {
      const error = new Error(payload?.error?.message || `Request failed (${response.status})`);
      error.code = payload?.error?.code;
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  /* ── navigation ───────────────────────────────────────────────────────── */
  function openPage(name) {
    if (!pageNames.includes(name)) name = "home";
    document.querySelectorAll(".page").forEach((page) => {
      page.classList.toggle("active", page.id === `page-${name}`);
    });
    document.querySelectorAll("#nav button").forEach((button) => {
      button.classList.toggle("active", button.dataset.page === name);
    });
    $("nav").classList.remove("open");
    window.scrollTo({ top: 0, behavior: "smooth" });
    history.replaceState(null, "", `#${name}`);
    const page = $(`page-${name}`);
    if (!page) return;

    if (name === "home") {
      countUp();
      animateBars(page);
      loadStats();
    }
    if (name === "matches") {
      animateBars(page);
      loadMatches();
    }
    if (name === "admin") {
      if (state.adminKey) loadDashboard();
      else setTimeout(() => $("adminKey")?.focus(), 250);
    }
    if (name === "evaluation") {
      renderReadiness();
    }
  }

  document.addEventListener("click", (event) => {
    const pageButton = event.target.closest("[data-page]");
    if (pageButton) openPage(pageButton.dataset.page);

    const actionButton = event.target.closest("[data-action]");
    if (!actionButton) return;
    const action = actionButton.dataset.action;
    if (action === "verify") startVerify(actionButton.dataset.matchId);
    if (action === "review") reviewMatch(actionButton.dataset.matchId, actionButton.dataset.decision);
  });

  $("menu").addEventListener("click", () => $("nav").classList.toggle("open"));
  $("theme").addEventListener("click", () => {
    document.body.classList.toggle("dark");
    const dark = document.body.classList.contains("dark");
    localStorage.setItem("lostlink.theme", dark ? "dark" : "light");
    toast(dark ? "Dark mode on" : "Light mode on");
  });
  if (localStorage.getItem("lostlink.theme") === "dark") document.body.classList.add("dark");

  /* ── home + stats ─────────────────────────────────────────────────────── */
  async function loadMeta() {
    try {
      state.meta = await api("/meta");
      const scoring = state.meta.scoring || {};
      const line = `Supervisor applies ${scoring.autoThreshold} / ${scoring.reviewThreshold} thresholds`;
      if ($("cline4")) $("cline4").textContent = line;
      if ($("adminHint")) {
        $("adminHint").textContent = state.meta.environment === "production"
          ? "Admin calls are authorised server-side with x-admin-key."
          : "Enter x-admin-key to open the desk. In development it comes from ADMIN_KEY in your environment.";
      }
    } catch {
      /* meta is optional for rendering */
    }
  }

  async function loadStats() {
    try {
      state.stats = await api("/stats");
      setCount("statFound", state.stats.openFound);
      setCount("statLost", state.stats.openLost);
      setCount("statMatches", state.stats.activeMatches);
      setCount("homeRecovered", state.stats.recovered);
    } catch {
      /* the hero state already reports an offline API */
    }
  }

  function setCount(id, value) {
    const el = $(id);
    if (!el) return;
    el.dataset.count = String(value ?? 0);
    el.textContent = String(value ?? 0);
  }

  /* ── matches ──────────────────────────────────────────────────────────── */
  async function loadMatches() {
    try {
      const payload = await api(`/matches?claimantId=${encodeURIComponent(state.claimantId)}`);
      state.matches = (payload.matches || []).filter((match) => match.band !== "hidden");
      renderMatches();
      if (state.matches.length > 0) updateHero(state.matches[0]);
      else updateHero(null);
    } catch (error) {
      toast(error.message, true);
    }
  }

  function updateHero(match) {
    if (!match) {
      $("heroCase").textContent = "No match for this claimant yet";
      $("heroTitle").textContent = "Waiting for a match";
      $("heroScore").textContent = "—";
      $("heroSub").textContent = "Submit a lost report to see live ranked candidates.";
      $("heroBand").textContent = "Live";
      $("heroBand").className = "badge b-info";
      ["Image", "Text", "Location", "Time"].forEach((key) => {
        $(`sig${key}`).textContent = "—";
        $(`bar${key}`).dataset.w = "0";
        $(`bar${key}`).style.width = "0%";
      });
      return;
    }
    $("journeyCase").textContent = `Case ${match.caseId}`;
    $("heroCase").textContent = `${match.caseId} · ${match.item.title} · ${match.item.location}`;
    $("heroTitle").textContent = match.item.title;
    $("heroScore").textContent = `${match.percent}%`;
    $("heroSub").textContent = match.rationale;
    $("heroBand").textContent = match.band === "auto" ? `● ${match.percent}% auto-match` : `${match.percent}% admin review`;
    $("heroBand").className = `badge ${match.band === "auto" ? "b-good" : "b-warn"}`;
    const signals = match.signals || {};
    const mapping = { Image: "image", Text: "text", Location: "location", Time: "time" };
    Object.entries(mapping).forEach(([label, key]) => {
      const value = signals[key];
      $(`sig${label}`).textContent = num(value);
      const width = value === null || value === undefined ? 0 : Math.round(value * 100);
      $(`bar${label}`).dataset.w = String(width);
      $(`bar${label}`).style.width = `${width}%`;
    });
    $("cline1").textContent = `${match.item.privateDetailCount} owner-only details held for verification`;
    $("cline2").textContent = `Text ${num(signals.text)} · location ${num(signals.location)} · time ${num(signals.time)}`;
    $("cline3").textContent = `${match.item.category} · ${match.item.dropOffDesk}`;
    $("cline4").textContent = match.rationale;
    setJourney(2);
  }

  function bandBadge(match) {
    if (match.verification?.status === "passed") return '<span class="badge b-good">Verified</span>';
    if (match.verification?.status === "flagged") return '<span class="badge b-bad">Locked</span>';
    if (match.band === "auto") return '<span class="badge b-good">Auto-match</span>';
    if (match.reviewStatus === "approved") return '<span class="badge b-good">Approved</span>';
    if (match.reviewStatus === "rejected") return '<span class="badge b-bad">Rejected</span>';
    return '<span class="badge b-warn">Admin review</span>';
  }

  function actionFor(match) {
    if (match.canVerify) {
      return `<button class="btn gold" data-action="verify" data-match-id="${esc(match.id)}" style="margin-top:12px;padding:10px 14px">Prove it's mine</button>`;
    }
    if (match.verification?.status === "passed") {
      return '<button class="btn outline" disabled style="margin-top:12px;padding:10px 14px">Pickup code issued</button>';
    }
    if (match.verification?.status === "flagged") {
      return '<button class="btn danger" disabled style="margin-top:12px;padding:10px 14px">Claim locked</button>';
    }
    return '<button class="btn outline" disabled style="margin-top:12px;padding:10px 14px">Awaiting review</button>';
  }

  function signalRow(label, value) {
    const width = value === null || value === undefined ? 0 : Math.round(value * 100);
    return `<div class="sig">${label}<b>${num(value)}</b><div class="bar"><i data-w="${width}"></i></div></div>`;
  }

  function renderMatches() {
    const list = $("matchList");
    const empty = $("matchEmpty");
    if (!list || !empty) return;
    if (state.matches.length === 0) {
      list.innerHTML = "";
      empty.classList.remove("hidden");
      return;
    }
    empty.classList.add("hidden");
    list.innerHTML = state.matches.map((match, index) => `
      <article class="mcard ${index === 0 && match.band === "auto" ? "top" : ""}">
        <div class="pimg">${match.item.hasImage ? "🔒 Protected photo" : "No photo on file"}</div>
        <div>
          <h3>${esc(match.item.title)}</h3>
          <p>${esc(match.item.location)} · found ${esc(relative(match.item.foundAt))} · ${esc(match.item.dropOffDesk)}</p>
          <div class="signals">
            ${signalRow("Image", match.signals.image)}
            ${signalRow("Text", match.signals.text)}
            ${signalRow("Location", match.signals.location)}
            ${signalRow("Time", match.signals.time)}
          </div>
          <div class="why">Supervisor: ${esc(match.rationale)}</div>
          <div class="small-note">Case ${esc(match.caseId)} · ${esc(match.item.category)} · ${esc(match.item.publicTraits.slice(0, 6).join(" · "))}</div>
        </div>
        <div class="mscore"><strong class="${match.band === "auto" ? "" : "amber"}">${match.percent}%</strong>${bandBadge(match)}<br>${actionFor(match)}</div>
      </article>
    `).join("");
    animateBars(list);
  }

  /* ── found intake ─────────────────────────────────────────────────────── */
  function isoFromInput(id) {
    const value = $(id)?.value;
    if (!value) return undefined;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }

  async function withProgress(progressId, statusId, traceId, steps, task) {
    const progress = $(progressId);
    const status = $(statusId);
    const trace = $(traceId);
    progress?.classList.add("on");
    const bar = progress?.querySelector("i");
    const rows = trace ? [...trace.querySelectorAll(".ts")] : [];
    let index = 0;
    if (status && steps[0]) status.textContent = steps[0];
    if (bar) bar.style.width = "8%";
    rows.forEach((row) => row.classList.remove("on"));
    const timer = setInterval(() => {
      index = Math.min(index + 1, steps.length - 1);
      if (status) status.textContent = steps[index];
      if (bar) bar.style.width = `${Math.round(((index + 1) / steps.length) * 88)}%`;
      if (rows[index]) rows[index].classList.add("on");
    }, 420);
    try {
      const result = await task();
      clearInterval(timer);
      if (status) status.textContent = "Done.";
      if (bar) bar.style.width = "100%";
      rows.forEach((row) => row.classList.add("on"));
      return result;
    } catch (error) {
      clearInterval(timer);
      if (status) status.textContent = "Request failed.";
      if (progress) progress.classList.remove("on");
      throw error;
    }
  }

  $("foundForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const notes = $("fnotes").value.trim();
    if (notes.length < 5) return toast("Add a short description of what you found.", true);
    const file = $("foundPhoto").files[0];
    if (file && file.size > 5 * 1024 * 1024) return toast("Photo must be under 5 MB.", true);

    const form = new FormData();
    form.append("category", $("fcat").value);
    form.append("location", $("floc").value);
    form.append("dropOffDesk", $("fdesk").value);
    form.append("notes", notes);
    const when = isoFromInput("ftime");
    if (when) form.append("foundAt", when);
    if (file) form.append("photo", file);

    try {
      const result = await withProgress("foundProgress", "foundStatus", "foundTrace", [
        "Validating secure image upload…",
        "Intake Agent reading photo and notes…",
        "Separating public traits from private details…",
        "Supervisor re-running matching…"
      ], () => api("/found", { method: "POST", body: form }));

      $("foundResult").classList.remove("hidden");
      $("foundBadge").textContent = `Found item registered · ${result.item.caseId}`;
      $("foundTitle").textContent = result.item.title;
      $("foundChips").innerHTML = [...result.item.publicTraits, result.item.location]
        .map((trait) => `<span class="chip">${esc(trait)}</span>`).join("");
      $("foundLocked").textContent = `🔒 ${result.item.privateDetailCount} private details stored for ownership verification. Never shown publicly.`;
      setJourney(1);
      toast(`Found item ${result.item.caseId} registered.`);
      loadStats();
      loadMatches();
    } catch (error) {
      toast(error.message, true);
    }
  });

  /* ── lost report ──────────────────────────────────────────────────────── */
  $("lostForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const description = $("ldesc").value.trim();
    const contact = $("lmail").value.trim();
    if (description.length < 10) return toast("Describe the item in a little more detail.", true);
    if (contact.length < 3) return toast("Add a contact so the finder can reach you.", true);

    const body = {
      description,
      category: $("lcat").value,
      location: $("lloc").value,
      contact,
      claimantId: state.claimantId
    };
    const lostAt = isoFromInput("ltime");
    if (lostAt) body.lostAt = lostAt;

    try {
      const result = await withProgress("lostProgress", "lostStatus", "lostTrace", [
        "Normalising lost report…",
        "Scoring open found items…",
        "Computing campus distance and time decay…",
        "Applying confidence thresholds…"
      ], () => api("/lost", { method: "POST", body }));

      state.matches = (result.matches || []).filter((match) => match.band !== "hidden");
      setJourney(2);
      openPage("matches");
      renderMatches();
      if (state.matches.length > 0) {
        updateHero(state.matches[0]);
        toast(`Top match ${state.matches[0].percent}% (${state.matches[0].band}).`);
      } else {
        updateHero(null);
        toast("Report saved. No match above the threshold yet — we will keep watching.");
      }
      loadStats();
    } catch (error) {
      toast(error.message, true);
    }
  });

  /* ── verification ─────────────────────────────────────────────────────── */
  function resetVerifyView() {
    $("quizCard").classList.remove("hidden");
    $("successCard").classList.add("hidden");
    $("flagCard").classList.add("hidden");
    $("proofImage").classList.add("hidden");
    $("proofImage").removeAttribute("src");
    $("pickupCodeDisplay").textContent = "—";
  }

  async function startVerify(matchId) {
    const match = state.matches.find((candidate) => candidate.id === matchId);
    if (!match) return toast("Match not found. Refresh the matches list.", true);
    state.selected = match;
    state.qi = 0;
    state.answers = [];
    resetVerifyView();
    openPage("verify");
    $("verifyCase").textContent = `${match.caseId} · ${match.item.title} · ${match.percent}% match`;
    $("question").textContent = "Opening a privacy-preserving session…";
    $("answer").disabled = true;
    $("nextQuestion").disabled = true;
    $("simFraud").disabled = true;

    try {
      const result = await api("/verify/start", { method: "POST", body: { matchId } });
      state.session = result.session;
      state.questions = result.questions || [];
      if (state.questions.length === 0) {
        $("question").textContent = "This case has no online questions. Visit the security desk.";
        return;
      }
      $("attempts").textContent = `${result.session.attemptsRemaining} of 2 attempts remaining.`;
      $("simFraud").disabled = false;
      renderQuestion();
    } catch (error) {
      $("question").textContent = error.message;
      $("attempts").textContent = "";
      toast(error.message, true);
    }
  }

  function renderQuestion() {
    const question = state.questions[state.qi];
    if (!question) return;
    $("quizStep").textContent = `Question ${state.qi + 1} of ${state.questions.length}`;
    $("question").textContent = question.prompt;
    $("answer").value = "";
    $("answer").disabled = false;
    $("nextQuestion").disabled = false;
    $("nextQuestion").textContent = state.qi === state.questions.length - 1 ? "Verify ownership" : "Continue →";
    ["bar1", "bar2", "bar3"].forEach((id, index) => $(id).classList.toggle("on", index <= state.qi));
    $("answer").focus();
  }

  async function submitAnswers(answers) {
    if (!state.session) throw new Error("No active verification session");
    return api(`/verify/${encodeURIComponent(state.session.id)}/answers`, {
      method: "POST",
      body: { answers }
    });
  }

  $("nextQuestion").addEventListener("click", async () => {
    const value = $("answer").value.trim();
    if (!value) return toast("Enter an answer to continue.", true);
    const question = state.questions[state.qi];
    state.answers.push({ questionId: question.id, answer: value });
    if (state.qi < state.questions.length - 1) {
      state.qi += 1;
      renderQuestion();
      return;
    }
    $("nextQuestion").disabled = true;
    $("answer").disabled = true;
    try {
      const result = await submitAnswers(state.answers);
      handleAnswerResult(result);
    } catch (error) {
      $("nextQuestion").disabled = false;
      $("answer").disabled = false;
      toast(error.message, true);
    }
  });

  $("answer").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      $("nextQuestion").click();
    }
  });

  function handleAnswerResult(result) {
    state.session.attemptsRemaining = result.attemptsRemaining;
    if (result.passed) {
      $("quizCard").classList.add("hidden");
      $("flagCard").classList.add("hidden");
      $("successCard").classList.remove("hidden");
      $("successText").textContent = `${result.correctCount} of ${result.total} answers matched the hidden attributes. The Notification Agent alerted the finder and the security desk.`;
      $("pickupCodeDisplay").textContent = result.pickupCode || "—";
      $("handoverHint").textContent = `Show this single-use code at ${state.selected?.item.dropOffDesk || DESK}. It expires ${fmtDate(result.pickupExpiresAt)}.`;
      renderQr(result.pickupCode || "");
      if (result.imageUrl) {
        $("proofImage").src = result.imageUrl;
        $("proofImage").classList.remove("hidden");
      }
      setJourney(4);
      toast(`Ownership verified: ${result.correctCount}/${result.total}. Pickup code issued.`);
      loadStats();
      if (state.adminKey) loadDashboard();
      return;
    }

    if (result.flagged) {
      $("quizCard").classList.add("hidden");
      $("successCard").classList.add("hidden");
      $("flagCard").classList.remove("hidden");
      setJourney(3);
      toast("Second failure. Claim flagged and locked for the security desk.", true);
      loadMatches();
      if (state.adminKey) loadDashboard();
      return;
    }

    state.qi = 0;
    state.answers = [];
    $("attempts").textContent = `That attempt did not pass: ${result.correctCount}/${result.total} correct. ${result.attemptsRemaining} attempt remaining.`;
    renderQuestion();
    toast(`That does not match our records. ${result.correctCount}/${result.total} correct.`, true);
    loadMatches();
  }

  $("simFraud").addEventListener("click", async () => {
    if (!state.session || state.questions.length === 0) return toast("Start a verification session first.", true);
    const wrong = state.questions.map((question) => ({ questionId: question.id, answer: "not the right answer" }));
    $("simFraud").disabled = true;
    $("nextQuestion").disabled = true;
    $("answer").disabled = true;
    try {
      let result = await submitAnswers(wrong);
      if (!result.passed && !result.flagged) result = await submitAnswers(wrong);
      handleAnswerResult(result);
    } catch (error) {
      toast(error.message, true);
      $("simFraud").disabled = false;
    }
  });

  function renderQr(code) {
    const grid = $("qr");
    if (!grid) return;
    grid.innerHTML = "";
    const seed = code || "LOSTLINK";
    for (let i = 0; i < 64; i += 1) {
      const cell = (seed.charCodeAt(i % seed.length) * (i + 7) + i * 13) % 5;
      const dot = document.createElement("i");
      if (cell < 2) dot.className = "w";
      grid.appendChild(dot);
    }
  }

  /* ── handover ─────────────────────────────────────────────────────────── */
  $("handoverForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const code = $("pickupCode").value.trim().toUpperCase();
    if (code.length < 4) return toast("Enter a valid pickup code.", true);
    try {
      const result = await api("/handover", { method: "POST", body: { code, desk: DESK } });
      $("pickupCode").value = "";
      toast(`Handover complete: ${result.handover.itemTitle} (${result.handover.caseId}).`);
      setJourney(4);
      loadStats();
      loadMatches();
      if (state.adminKey) loadDashboard();
    } catch (error) {
      toast(error.message, true);
    }
  });

  /* ── admin dashboard ──────────────────────────────────────────────────── */
  $("adminAuthForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const key = $("adminKey").value.trim();
    if (!key) return toast("Enter the admin key.", true);
    state.adminKey = key;
    sessionStorage.setItem(ADMIN_KEY, key);
    loadDashboard();
  });

  async function loadDashboard() {
    if (!state.adminKey) {
      toast("Enter the admin key to load the security desk.", true);
      return;
    }
    try {
      const dashboard = await api("/admin/dashboard", { admin: state.adminKey });
      state.dashboard = dashboard;
      renderDashboard(dashboard);
      toast("Dashboard loaded from the live API.");
    } catch (error) {
      toast(error.status === 401 ? "Invalid admin key." : error.message, true);
    }
  }

  function caseRow(title, meta, badge, actions = "") {
    return `<div class="case"><b>${esc(title)}</b><p>${esc(meta)}</p>${badge}${actions}</div>`;
  }

  function renderDashboard(dashboard) {
    $("openCount").textContent = dashboard.counts.openFound;
    $("reviewCount").textContent = dashboard.counts.needsReview;
    $("pendingCount").textContent = dashboard.counts.handoverPending;
    $("recoveredCount").textContent = dashboard.counts.recovered;

    $("openList").innerHTML = dashboard.openFound.length
      ? dashboard.openFound.slice(0, 6).map((item) =>
          caseRow(item.title, `${item.location} · ${item.caseId} · ${item.privateDetailCount} private details`,
            `<span class="badge ${item.status === "review" ? "b-warn" : "b-info"}">${esc(item.status)}</span>`)
        ).join("")
      : '<div class="empty">No open items.</div>';

    $("reviewList").innerHTML = dashboard.needsReview.length
      ? dashboard.needsReview.map((entry) => {
          const meta = entry.percent === null
            ? `${entry.caseId} · ${entry.reason}`
            : `${entry.caseId} · ${entry.percent}% · ${entry.reason}`;
          const actions = entry.kind === "match" && entry.matchId
            ? `<div class="case-actions">
                 <button class="btn gold" data-action="review" data-match-id="${esc(entry.matchId)}" data-decision="approved">Approve</button>
                 <button class="btn outline" data-action="review" data-match-id="${esc(entry.matchId)}" data-decision="rejected">Reject</button>
               </div>`
            : "";
          return caseRow(entry.title, meta, '<span class="badge b-warn">Review</span>', actions);
        }).join("")
      : '<div class="empty">Review queue is clear.</div>';

    $("pendingList").innerHTML = dashboard.handoverPending.length
      ? dashboard.handoverPending.map((entry) =>
          caseRow(entry.itemTitle, `${entry.caseId} · claimant ${entry.claimantId} · expires ${fmtDate(entry.expiresAt)}`,
            '<span class="badge b-good">Ready</span>')
        ).join("")
      : '<div class="empty">No verified claims awaiting handover.</div>';

    $("closedCases").innerHTML = dashboard.recovered.length
      ? dashboard.recovered.map((entry) =>
          caseRow(entry.title, `${entry.caseId} · recovered ${relative(entry.recoveredAt)}`,
            '<span class="badge b-good">Closed</span>')
        ).join("")
      : '<div class="empty">No recovered cases yet.</div>';

    $("fraudList").innerHTML = dashboard.fraudFlags.length
      ? dashboard.fraudFlags.map((flag) =>
          `<div class="frow"><span><b>${esc(flag.caseId)} · claimant ${esc(flag.claimantId)}</b><br>${flag.correctCount}/3 correct · ${esc(relative(flag.createdAt))}</span><span class="badge b-bad">Flagged</span></div>`
        ).join("")
      : '<div class="empty">No flagged claims.</div>';
  }

  async function reviewMatch(matchId, decision) {
    if (!matchId || !decision) return;
    try {
      await api(`/admin/matches/${encodeURIComponent(matchId)}/review`, {
        method: "POST",
        admin: state.adminKey,
        body: { decision }
      });
      toast(`Match ${decision}.`);
      loadDashboard();
      loadMatches();
    } catch (error) {
      toast(error.message, true);
    }
  }

  $("resetDemo").addEventListener("click", () => resetDemo());

  async function resetDemo() {
    if (!state.adminKey) {
      openPage("admin");
      toast("Enter the admin key, then reseed.", true);
      return;
    }
    try {
      const result = await api("/admin/reset", { method: "POST", admin: state.adminKey });
      state.dashboard = result.dashboard;
      renderDashboard(result.dashboard);
      state.session = null;
      state.questions = [];
      state.selected = null;
      resetVerifyView();
      setJourney(0);
      $("journeyCase").textContent = "No case selected";
      $("verifyCase").textContent = "No case selected";
      $("question").textContent = "Pick an auto-match to begin ownership verification.";
      $("answer").disabled = true;
      $("nextQuestion").disabled = true;
      $("simFraud").disabled = true;
      $("attempts").textContent = "Answers are graded against private details that never appear in the listing.";
      state.journey = 0;
      setJourney(0);
      await loadMatches();
      await loadStats();
      toast("Demo data reseeded and matches recomputed.");
    } catch (error) {
      toast(error.message, true);
    }
  }

  $("resetFlag").addEventListener("click", () => resetDemo());

  /* ── readiness indicator ──────────────────────────────────────────────── */
  function renderReadiness() {
    const checks = [state.health, Boolean(state.meta), Boolean(state.stats), state.matches.length > 0];
    const percent = Math.round((checks.filter(Boolean).length / checks.length) * 100);
    const ring = $("cring");
    if (!ring) return;
    let value = 0;
    const timer = setInterval(() => {
      value = Math.min(percent, value + 4);
      ring.style.setProperty("--p", `${value}%`);
      $("cringVal").textContent = `${value}%`;
      if (value >= percent) clearInterval(timer);
    }, 18);
  }

  /* ── boot ─────────────────────────────────────────────────────────────── */
  async function boot() {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    const localIso = now.toISOString().slice(0, 16);
    if ($("ftime")) $("ftime").value = localIso;
    if ($("ltime")) $("ltime").value = localIso;

    if ($("lmail")) $("lmail").value = "";
    if (state.adminKey) $("adminKey").value = state.adminKey;

    try {
      const health = await api("/health");
      state.health = health.status === "ok";
    } catch {
      state.health = false;
      toast("Backend unreachable. Start the server with npm run dev.", true);
    }

    await Promise.all([loadMeta(), loadStats(), loadMatches()]);
    if (state.health) {
      const vision = state.meta?.vision?.configured ? "Gemini vision online" : "offline vision fallback";
      $("heroCase").textContent = `${state.claimantId} · ${vision}`;
    }
    const hash = location.hash.replace("#", "");
    openPage(pageNames.includes(hash) ? hash : "home");
    renderQr("LOSTLINK");
  }

  boot();
})();
