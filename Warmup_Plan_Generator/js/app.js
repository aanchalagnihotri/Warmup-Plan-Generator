(() => {
  const $ = selector => document.querySelector(selector);
  const config = WarmupConfig;
  const copy = value => JSON.parse(JSON.stringify(value));
  const number = value => value.toLocaleString("en-US");
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const icons = {
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
    settings: '<path d="M4 7h16M4 17h16M9 4v6m6 4v6"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    flask: '<path d="M9 3h6m-5 0v6l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 14h8"/>',
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    back: '<path d="M20 12H5m6-6-6 6 6 6"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2"/>',
    industry: '<rect x="4" y="7" width="16" height="14" rx="2"/><path d="M9 7V4h6v3M4 12h16m-9 0v3h2v-3"/>',
    group: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-15a3 3 0 0 1 0 6m2 3a4 4 0 0 1 3 4v2"/>',
    chart: '<path d="M4 20V4m0 16h16m-13-4 4-6 4 2 5-7"/>',
    download: '<path d="M12 3v13m-5-5 5 5 5-5M4 18v3h16v-3"/>'
  };
  const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + '</svg>';
  document.querySelectorAll("[data-icon]").forEach(node => { node.innerHTML = icon(node.dataset.icon); });

  const steps = [
    ["Account details", "Set the sending context for this warm-up.", "Sending information", "Use the domain or subdomain that will send these emails.", "user"],
    ["Audience and creatives", "Set up the audience and creatives for this plan.", "Audience setup", "Choose an industry and indicate which audience data is available.", "group"],
    ["Generated plan", "", "", "", "chart"]
  ];
  const resultStep = steps.length - 1;
  const audienceStep = resultStep - 1;
  const key = suffix => "email-warmup-v1-" + suffix;
  const read = (name, fallback) => {
    try { return JSON.parse(localStorage.getItem(key(name))) ?? fallback; }
    catch { return fallback; }
  };
  const write = (name, value) => {
    try { localStorage.setItem(key(name), JSON.stringify(value)); }
    catch { throw new Error("Browser storage is unavailable or full. Use Excel or PDF to keep a copy."); }
  };
  let industries = read("industries", copy(config.industries)).map(industry => ({
    ...industry, segments: industry.segments.map(segment => ({ ...segment, name: config.renamed[segment.name] ?? segment.name }))
      .sort(config.compareSegments)
  }));
    let saved = read("plans", []).map(entry => {
    const { account, domain, audience } = entry.inputs;
    if (account === "MailScore Reference" && domain === "email.example.com" && audience === "score") {
      return { ...entry, inputs: { ...entry.inputs, account: "Mailscoring Reference" } };
    }
    return entry;
  });
  let libraryDraft;
  let libraryIndex = 0;
  let step = 0;
  let unlocked = 0;
  let inputs = empty();
  let industrySnapshot = null;
  let plan = null;
  let currentId = null;
  let toastTimer;

  function empty() {
    return {
      account: "", domain: "", status: "fresh",
      industry: "", audience: "", counts: {}, custom: [], score: config.scoreLabels.map(() => ""),
      scoreSelected: [...config.scoreDefaults], startVolume: "", recency: "cumulative",
      creativeCount: "", accountType: "", endVolume: ""
    };
  }

  const selectedIndustry = () => industrySnapshot || industries.find(industry => industry.name === inputs.industry);
  const isCpaas = () => inputs.audience === "score" && inputs.accountType === "cpaas";
  const creativeAudience = () => isCpaas() ? "cpaas" : inputs.audience;
  const heading = (title, description, glyph) =>
    '<div class="card-heading"><span class="tile-icon">' + icon(glyph) + '</span><div><h2>' + escape(title) +
    '</h2><p>' + escape(description) + '</p></div></div>';
  const button = (label, action, style = "secondary", glyph = "", attrs = "") =>
    '<button class="button ' + style + '" type="button" data-action="' + action + '" ' + attrs + '>' +
    (glyph ? icon(glyph) : "") + escape(label) + '</button>';
  const input = (path, value, label, options = {}) => {
    const { placeholder = "", mode = "", max = 120 } = options;
    return '<input data-field="' + escape(path) + '" value="' + escape(value) + '" aria-label="' + escape(label) +
      '" placeholder="' + escape(placeholder) + '" maxlength="' + max + '"' + (mode ? ' inputmode="' + mode + '"' : "") + '>';
  };
  const numeric = (path, value, label, placeholder = "0") => input(path, value, label, { placeholder, mode: "numeric", max: 9 });
  const select = (path, value, label, options) =>
    '<select data-field="' + escape(path) + '" aria-label="' + escape(label) + '">' + options.map(([option, text]) =>
      '<option value="' + escape(option) + '"' + (String(option) === value ? " selected" : "") + '>' + escape(text) + '</option>').join("") + '</select>';
  const field = (label, control, options = {}) =>
    '<label class="field' + (options.full ? ' full' : '') + '"><span>' + escape(label) + '</span>' + control +
    (options.hint ? '<span class="hint">' + escape(options.hint) + '</span>' : "") + '</label>';
  const choices = (path, label, options) =>
    '<fieldset class="full"><legend>' + escape(label) + '</legend><div class="choice-row">' + options.map(([value, text]) =>
      '<label class="choice"><input type="radio" name="' + path + '" data-field="' + path + '" value="' + value + '"' +
      (inputs[path] === value ? " checked" : "") + '> ' + escape(text) + '</label>').join("") + '</div></fieldset>';
  const note = (text, warning = false) => '<div class="callout' + (warning ? ' warning' : '') + '">' + escape(text) + '</div>';

  function account() {
    return '<div class="form-grid">' +
      field("Account name", input("account", inputs.account, "Account name", { placeholder: "e.g. Acme Commerce" })) +
      field("Sending domain or subdomain", input("domain", inputs.domain, "Sending domain or subdomain", { placeholder: "e.g. email.example.com", max: 253 })) +
      choices("status", "Domain status", [["fresh", "Fresh domain"], ["existing", "Existing domain"]]) + '</div>';
  }

  function industry() {
    const chosen = selectedIndustry();
    return '<div class="stack">' +
      field("Industry", select("industry", inputs.industry, "Industry", [["", "Select an industry"], ...industries.map(entry => [entry.name, entry.name])])) +
      (chosen ? '<p class="hint">' + chosen.segments.length + ' suggested segments. You can add custom segments when you enter counts.</p>' : "") + '</div>';
  }

  function availability() {
    return '<div class="stack">' + choices("audience", "Are audience segments available?", [
      ["segments", "Segments are available"], ["score", "Segments are not available"]
    ]) + (inputs.audience === "score"
      ? choices("accountType", "Is it a CE account or a CPaaS account?", [["ce", "CE"], ["cpaas", "CPaaS"]])
      : "") + '</div>';
  }

  function audience() {
    if (isCpaas()) {
      return '<div class="form-grid">' +
        field("Active database size", numeric("endVolume", inputs.endVolume, "Active database size", "e.g. 10000")) +
        startField() + creativeFields() + '</div>';
    }
    if (inputs.audience === "score") {
      return '<div class="stack"><div class="callout"><h2>Mailscoring: Database Requirement</h2>' +
        '<p>Please upload the complete database as a list so I can run Mailscoring and prepare the engagement segments for the warm-up.</p>' +
        '<p>Mailscoring is an internal tool of Netcore that helps assess the quality and engagement potential of email addresses in your database. It helps identify contacts who are more likely to engage with your emails and those who may carry a higher delivery risk. Based on the results, I can prioritise the database and gradually increase sending volumes while protecting domain reputation.</p>' +
        '<p>The warm-up will follow this engagement hierarchy:</p>' +
        '<ol>' + selectedScores().map(index => '<li>' + escape(config.scoreLabels[index]) + ' (P' + index + ')</li>').join("") + '</ol>' +
        '<p>I will start with the most engaged contacts and gradually move towards less engaged segments based on campaign performance and domain health.</p></div>' +
        '<p>Run Mailscoring in the Netcore panel, tick the segments to warm up, and enter their counts.</p>' +
        '<table><thead><tr><th scope="col" style="width:1%">Include</th><th scope="col">Engagement category</th><th scope="col">Segment</th><th scope="col">Count</th></tr></thead><tbody>' +
        config.scoreLabels.map((label, index) => '<tr><td><input type="checkbox" data-field="scoreSelected.' + index +
          '" aria-label="Include P' + index + '"' + (inputs.scoreSelected[index] ? " checked" : "") + '></td><th scope="row">' + escape(label) + '</th><td>P' + index +
          '</td><td>' + numeric("score." + index, inputs.score[index], "P" + index + " count", "") + '</td></tr>').join("") +
        '</tbody></table>' + note("Only ticked segments with a count are included, in P0 to P4 order.") + startField() + creativeFields() + '</div>';
    }
    return '<div class="stack">' + industryCounts() +
      '<div>' + button("Add custom segment", "custom-add") + '</div>' + startField() + creativeFields() + '</div>';
  }

  function industryCounts() {
    const windows = config.recencyWindows;
    const hasCount = value => String(value ?? "").trim() !== "";
    const cells = (name, pathFor, valueFor) => windows.map(days =>
      '<td>' + numeric(pathFor(days), valueFor(days), name + " · Last " + days + " days", "") + '</td>').join("");
    const savedCount = (label, value) => '<span class="hint legacy-count">' + escape(label + " " + value) + '</span>';
    const rows = selectedIndustry().segments.map((segment, index) => {
      const read = days => inputs.counts[index + ":" + days];
      const legacy = segment.windows.filter(days => !windows.includes(days) && hasCount(read(days)));
      const details = legacy.map(days => savedCount("Saved " + days + "-day count", read(days))).join("") ||
        (!windows.some(days => hasCount(read(days))) && hasCount(read(0)) ? savedCount("Saved total", read(0)) : "");
      return '<tr><th scope="row">' + escape(segment.name) + details + '</th>' +
        cells(segment.name, days => "counts." + index + ":" + days, read) + '</tr>';
    });
    const custom = inputs.custom.map((segment, index) => {
      const name = "Custom segment " + (index + 1);
      const read = days => segment.counts?.[days];
      return '<tr><th scope="row"><div class="segment-name-controls">' +
        input("custom." + index + ".name", segment.name, name + " name", { placeholder: "Segment name" }) +
        button("Remove", "custom-remove", "quiet", "", 'data-index="' + index + '" aria-label="Remove ' + name + '"') +
        '</div>' + (!windows.some(days => hasCount(read(days))) && hasCount(segment.count) ? savedCount("Saved total", segment.count) : "") +
        '</th>' + cells(name, days => "custom." + index + ".counts." + days, read) + '</tr>';
    });
    return '<p class="hint">Enter ' + (inputs.recency === "bands" ? "counts for each separate age band" : "cumulative counts") +
      ' for the segments you have. Leave unavailable counts blank or enter zero.</p>' +
      '<div class="table-scroll audience-grid" tabindex="0"><table aria-label="Audience segment counts"><thead><tr>' +
      '<th scope="col">Segment name</th>' + windows.map(days => '<th scope="col">Last ' + days + ' days</th>').join("") +
      '</tr></thead><tbody>' + [...rows, ...custom].join("") + '</tbody></table></div>';
  }

  const selectedScores = () => inputs.scoreSelected.flatMap((selected, index) => selected ? [index] : []);
  const startField = () => field("Start volume", numeric("startVolume", inputs.startVolume, "Start volume", "e.g. 500"),
    { hint: "Day 1 volume. Below " + number(config.skipBelow) + ", the next planned step is skipped. Leave blank to start at " + number(config.schedule[0]) + "." });

  function creativeFields() {
    const available = WarmupCreative.groupsFor(creativeAudience());
    const selected = Number(inputs.creativeCount);
    const groups = available.map(counts => '<optgroup label="' +
      counts[0] + "–" + counts.at(-1) + ' creatives">' + counts.map(count => {
        const text = count + " creatives";
        return '<option value="' + count + '"' + (selected === count ? " selected" : "") + '>' + text + '</option>';
      }).join("") + '</optgroup>').join("");
    const hint = isCpaas()
      ? "5–7 creatives are required for CPaaS. If the client cannot create them, we can help."
      : inputs.audience === "segments"
        ? "5–7 creatives are required when segments are available. If the client cannot create them, we can help."
        : "";
    return field("Available creatives", '<select data-field="creativeCount"><option value="" disabled' +
      (available.some(counts => counts.includes(selected)) ? "" : " selected") + '>Select a count</option>' + groups + '</select>', { hint });
  }

  function audienceAndCreatives() {
    const audienceReady = selectedIndustry() &&
      (inputs.audience === "segments" || (inputs.audience === "score" && inputs.accountType));
    return '<div class="stack">' + industry() + availability() +
      (audienceReady ? '<div class="audience-inputs">' + audience() + '</div>' : "") + '</div>';
  }

  const panels = [account, audienceAndCreatives];

  function render(focus = false) {
    const [title, description, cardTitle, cardDescription, glyph] = steps[step];
    $("#steps").innerHTML = steps.map(([name], index) =>
      '<button type="button" class="step-button" data-step="' + index + '"' + (index === step ? ' aria-current="step"' : '') +
      (index > unlocked ? " disabled" : "") + '><span class="step-number">' + (index < step ? icon("check") : index + 1) +
      '</span>' + escape(name) + '</button>').join("");
    $("#page").innerHTML =
      '<header class="page-heading"><p class="eyebrow">Step ' + (step + 1) + ' of ' + steps.length + '</p><h1 tabindex="-1">' + escape(title) + '</h1>' +
      '<p class="page-intro">' + (step === resultStep ? escape(inputs.account) + ' · ' + escape(inputs.domain) : escape(description)) + '</p>' +
      '<div class="progress-track" role="progressbar" aria-label="Plan progress" aria-valuemin="0" aria-valuemax="' + steps.length +
      '" aria-valuenow="' + (step + 1) + '"><div class="progress-fill" style="width:' + ((step + 1) / steps.length * 100) + '%"></div></div></header>' +
      (step === resultStep ? results() : '<form id="wizard" class="card" novalidate><div class="card-body">' + heading(cardTitle, cardDescription, glyph) +
        panels[step]() + '<p class="error" id="error" role="alert"></p></div><footer class="card-footer"><div>' +
        (step ? button("Back", "back", "quiet", "back") : "") + '</div><button class="button primary" type="submit">' +
        (step === audienceStep ? "Generate plan" : "Continue") + icon("arrow") + '</button></footer></form>');
    if (focus) {
      $("#page h1").focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  function validateAccount() {
    if (!inputs.account.trim()) throw new Error("Enter the account name.");
    const domain = inputs.domain.trim();
    const labels = domain.split(".");
    if (domain.length > 253 || labels.length < 2 || !labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
        !/[a-z]/i.test(labels.at(-1))) {
      throw new Error("Enter a sending domain such as email.example.com. For an international domain, use its ASCII hostname.");
    }
  }

  function calculate() {
    validateAccount();
    const industry = selectedIndustry();
    if (!industry) throw new Error("Select an industry.");
    if (!inputs.audience) throw new Error("Select whether audience segments are available.");
    if (inputs.audience === "score" && !inputs.accountType) throw new Error("Select CE or CPaaS.");
    const generic = isCpaas();
    const segments = generic ? [] : WarmupAudience.segmentsFrom(inputs, industry);
    if (inputs.audience === "score" && !generic && !segments.length) {
      throw new Error("Tick at least one Mailscoring segment.");
    }
    if (!generic && !segments.some(segment => segment.count > 0)) {
      if (inputs.audience === "score") return { rows: [], blocked: false };
      throw new Error("Enter a count greater than zero for at least one segment.");
    }
    const creativeCount = Number(inputs.creativeCount);
    const days = WarmupVolume.rampFrom(inputs.startVolume);
    const start = WarmupAudience.count(inputs.startVolume);
    if (start) {
      const limit = WarmupVolume.audienceLimit(generic ? WarmupAudience.count(inputs.endVolume)
        : segments.reduce((total, segment) => total + segment.count, 0));
      if (limit && start > limit) {
        throw new Error("The start volume is higher than the maximum daily volume of " + number(limit) + " for this audience.");
      }
    }
    if (generic) {
      return WarmupEngine.generateGeneric(WarmupVolume.genericSchedule(inputs.endVolume, days), creativeCount);
    }
    return WarmupEngine.generate({ segments, days, creativeCount, audience: inputs.audience });
  }

  function advance() {
    if (step === 0) validateAccount();
    if (step === audienceStep) plan = calculate();
    step++;
    unlocked = Math.max(unlocked, step);
    render(true);
  }

  function changeStep(index) {
    if (index > unlocked) return;
    step = index;
    render(true);
  }

  function results() {
    if (!plan.rows.length) {
      return '<div class="review-actions">' + button("Audience and creatives", "back", "quiet", "back") +
        button("Save plan", "save") + '</div>' +
        note("A positive count for at least one ticked segment is needed to schedule onboarding sends.");
    }
    const headings = WarmupExports.columns(plan);
    const rows = WarmupExports.planRows(plan).map(values => '<tr>' + values.map(value =>
      '<td>' + escape(typeof value === "number" ? number(value) : value) + '</td>').join("") + '</tr>').join("");
    const lastVolume = plan.rows.at(-1).volume;
    const exceedsSchedule = plan.generic && Number(inputs.endVolume) > config.schedule.at(-1);
    const uncounted = inputs.audience === "score" && !plan.generic
      ? selectedScores().filter(index => !Number(inputs.score[index])).map(index => "P" + index) : [];
    return '<div class="review-actions">' + button("Audience and creatives", "back", "quiet", "back") + '<div class="actions">' +
      button("Save plan", "save") + button("Excel", "xlsx", "secondary", "download") +
      button("PDF", "pdf", "primary", "download") + '</div></div>' +
      (plan.blocked ? note("The plan ends at the last volume that could be reached while keeping every introduced segment eligible.", true) : "") +
      (uncounted.length ? note("Ticked but not included because no count was entered: " + uncounted.join(", ") + ".", true) : "") +
      (exceedsSchedule ? note("The ramp ends at " + number(lastVolume) + " sends per day. The active database is larger than that.", true) : "") +
      '<section class="card table-card" aria-label="Day-wise plan"><div class="table-scroll" tabindex="0">' +
      '<table class="plan-table"><thead><tr>' + headings.map(label => '<th scope="col">' + label + '</th>').join("") +
      '</tr></thead><tbody>' + rows + '</tbody></table></div></section>';
  }

  function displayDialog(title, contents) {
    const dialog = $("#dialog");
    dialog.innerHTML = '<header class="dialog-head"><h2 id="dialog-title">' + escape(title) + '</h2>' +
      button("Close", "close-dialog", "quiet") + '</header><div class="dialog-body stack">' + contents +
      '<p id="dialog-error" class="error" role="alert"></p></div>';
    if (!dialog.open) dialog.showModal();
  }

  function showLibrary() {
    const entry = libraryDraft[libraryIndex];
    displayDialog("Segment library",
      '<p class="hint">Clickers come first, then openers, then other segments. You can reorder segments within the same priority. Changes are saved in this browser.</p>' +
      field("Industry", select("libraryIndex", String(libraryIndex), "Library industry", libraryDraft.map((item, index) => [index, item.name]))) +
      entry.segments.map((segment, index) => '<div class="library-row">' +
        field("Segment name", input("library." + index + ".name", segment.name, "Segment " + (index + 1) + " name")) +
        '<div class="actions">' +
        button("↑", "library-up", "secondary", "", 'aria-label="Move segment up" data-index="' + index + '"' + (canMoveSegment(entry.segments, index, -1) ? "" : " disabled")) +
        button("↓", "library-down", "secondary", "", 'aria-label="Move segment down" data-index="' + index + '"' + (canMoveSegment(entry.segments, index, 1) ? "" : " disabled")) +
        button("Remove", "library-remove", "quiet", "", 'data-index="' + index + '"') + '</div></div>').join("") +
      '<div class="actions">' + button("Add segment", "library-add") + button("Save library", "library-save", "primary") + '</div>');
  }

  function remapIndustryCounts(orderedSegments) {
    const counts = {};
    orderedSegments.forEach((segment, index) => {
      for (const window of new Set([0, ...config.recencyWindows, ...segment.windows])) {
        const oldCount = inputs.counts[segment.oldIndex + ":" + window];
        if (oldCount !== undefined) counts[index + ":" + window] = oldCount;
      }
    });
    inputs.counts = counts;
  }

  function saveLibrary() {
    const ordered = libraryDraft.map(entry => {
      const names = new Set();
      const segments = entry.segments.map(segment => {
        const name = segment.name.trim();
        if (!name || names.has(name.toLowerCase())) throw new Error("Enter unique names for all segments in " + entry.name + ".");
        names.add(name.toLowerCase());
        return { name, windows: segment.windows, oldIndex: segment.oldIndex };
      });
      return { name: entry.name, segments: segments.sort(config.compareSegments) };
    });
    const next = ordered.map(entry => ({
      name: entry.name, segments: entry.segments.map(({ name, windows }) => ({ name, windows }))
    }));
    write("industries", next);
    if (!industrySnapshot && selectedIndustry()) {
      const changed = ordered.find(entry => entry.name === inputs.industry);
      const core = next.find(entry => entry.name === inputs.industry);
      remapIndustryCounts(changed.segments);
      if (JSON.stringify(core) !== JSON.stringify(selectedIndustry()) && inputs.audience === "segments") {
        if (step > audienceStep) step = audienceStep;
        unlocked = Math.min(unlocked, audienceStep);
      }
    }
    industries = next;
    $("#dialog").close();
    render();
    notify("Segment library saved.");
  }

  function showSaved() {
    displayDialog("Saved plans", '<p class="hint">Plans are saved in this browser on this device.</p>' +
      (saved.length ? saved.map(entry => '<div class="saved-row"><div><strong>' + escape(entry.inputs.account) + '</strong><div class="hint">' +
        escape(entry.inputs.domain) + ' · ' + entry.plan.rows.length + ' days</div></div>' +
        button("Open plan", "open-saved", "secondary", "", 'data-id="' + escape(entry.id) + '"') + '</div>').join("") :
        '<p>No saved plans yet.</p>') + '<div>' + button("Start a new plan", "new-plan", "primary") + '</div>');
  }

  function savePlan() {
    const entry = { id: currentId || id(), inputs: copy(inputs), industry: copy(selectedIndustry()), plan: copy(plan) };
    const next = [entry, ...saved.filter(item => item.id !== entry.id)];
    write("plans", next);
    saved = next;
    currentId = entry.id;
    notify("Plan saved in this browser.");
  }

  function loadSample() {
    inputs = { ...empty(), account: "Mailscoring Reference", domain: "email.example.com",
      industry: "E-commerce", audience: "score", accountType: "ce", score: [...config.example.counts], creativeCount: "3" };
    industrySnapshot = null;
    currentId = null;
    step = 0;
    unlocked = audienceStep;
    render(true);
    notify("Sample loaded. Open Audience and creatives to generate the plan.");
  }

  function newPlan() {
    inputs = empty();
    industrySnapshot = null;
    currentId = null;
    plan = null;
    unlocked = step = 0;
    $("#dialog").close();
    render(true);
  }

  function id() { return globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + "-" + Math.random().toString(36).slice(2); }
  function notify(message) {
    clearTimeout(toastTimer);
    $("#toast").textContent = message;
    toastTimer = setTimeout(() => { $("#toast").textContent = ""; }, 4200);
  }
  function showError(error) {
    const node = $("#dialog").open ? $("#dialog-error") : $("#error");
    if (node) {
      node.textContent = error.message;
      node.scrollIntoView({ block: "nearest" });
    } else notify(error.message);
  }

  function update(path, value) {
    const parts = path.split(".");
    if (parts[0] === "library") {
      libraryDraft[libraryIndex].segments[parts[1]][parts[2]] = value;
      return;
    }
    let target = inputs;
    for (const part of parts.slice(0, -1)) target = target[part];
    if (target[parts.at(-1)] === value) return;
    target[parts.at(-1)] = value;
    unlocked = Math.min(unlocked, step);
    if (path === "industry") {
      inputs.counts = {};
      industrySnapshot = null;
    }
    if ((path === "audience" || path === "accountType") &&
        !WarmupCreative.groupsFor(creativeAudience()).some(group => group.includes(Number(inputs.creativeCount)))) {
      inputs.creativeCount = "";
    }
  }

  document.addEventListener("input", event => {
    const control = event.target;
    const path = control.dataset.field;
    if (path && (control.matches("textarea") || control.matches("input:not([type=radio]):not([type=checkbox])"))) {
      update(path, control.value);
      $("#steps").querySelectorAll("button").forEach(node => { node.disabled = Number(node.dataset.step) > unlocked; });
    }
  });
  document.addEventListener("change", event => {
    const control = event.target;
    const path = control.dataset.field;
    if (!path || !control.matches("select, input[type=radio], input[type=checkbox]")) return;
    if (path === "libraryIndex") { libraryIndex = +control.value; showLibrary(); return; }
    update(path, control.type === "checkbox" ? control.checked : control.value);
    render();
    const replacement = [...document.querySelectorAll("[data-field]")].find(node =>
      node.dataset.field === path && (node.type !== "radio" || node.checked));
    replacement?.focus({ preventScroll: true });
  });

  document.addEventListener("submit", event => {
    if (event.target.id !== "wizard") return;
    event.preventDefault();
    try { advance(); } catch (error) { showError(error); }
  });

  const actions = {
    back: () => changeStep(step - 1),
    "custom-add": () => { inputs.custom.push({ name: "", counts: {} }); render(); $("[data-field='custom." + (inputs.custom.length - 1) + ".name']").focus(); },
    "custom-remove": target => { inputs.custom.splice(+target.dataset.index, 1); unlocked = Math.min(unlocked, step); render(); },
    "close-dialog": () => $("#dialog").close(),
    "new-plan": newPlan,
    "library-add": () => { libraryDraft[libraryIndex].segments.push({ name: "", windows: [] }); showLibrary(); },
    "library-remove": target => { libraryDraft[libraryIndex].segments.splice(+target.dataset.index, 1); showLibrary(); },
    "library-up": target => moveSegment(+target.dataset.index, -1),
    "library-down": target => moveSegment(+target.dataset.index, 1),
    "library-save": saveLibrary,
    "open-saved": target => {
      const entry = saved.find(item => item.id === target.dataset.id);
      inputs = { ...empty(), ...copy(entry.inputs) };
      if (inputs.audience === "score" && !inputs.accountType) inputs.accountType = "ce";
      inputs.score = inputs.score.slice(0, config.scoreLabels.length);
      inputs.custom.forEach(segment => { segment.counts ??= {}; });
      const ordered = entry.industry.segments.map((segment, oldIndex) => ({ ...segment, oldIndex })).sort(config.compareSegments);
      remapIndustryCounts(ordered);
      industrySnapshot = { ...entry.industry, segments: ordered.map(({ name, windows }) => ({ name, windows })) };
      currentId = entry.id;
      plan = copy(entry.plan);
      unlocked = step = resultStep;
      $("#dialog").close();
      // Plans saved before segment checkboxes existed always targeted P0 and P1.
      if (!entry.inputs.scoreSelected && inputs.audience === "score" && !isCpaas() && plan.rows.some(row => row.allocation.some(segment => /^P[234]$/.test(segment.name)))) {
        try {
          plan = calculate();
          notify("Updated the saved plan preview to target P0 and P1.");
        } catch (error) {
          unlocked = step = audienceStep;
          render(true);
          throw error;
        }
      }
      render(true);
    },
    save: savePlan,
    xlsx: () => WarmupExports.download("xlsx", inputs, plan),
    pdf: () => WarmupExports.download("pdf", inputs, plan)
  };

  function canMoveSegment(segments, index, direction) {
    const neighbor = segments[index + direction];
    return neighbor && config.compareSegments(segments[index], neighbor) === 0;
  }

  function moveSegment(index, direction) {
    const entries = libraryDraft[libraryIndex].segments;
    if (!canMoveSegment(entries, index, direction)) return;
    const other = index + direction;
    [entries[index], entries[other]] = [entries[other], entries[index]];
    showLibrary();
  }

  document.addEventListener("click", event => {
    const target = event.target.closest("button");
    if (!target) return;
    try {
      if (target.dataset.step !== undefined) changeStep(+target.dataset.step);
      if (target.dataset.action) actions[target.dataset.action](target);
      if (target.id === "sample-button") loadSample();
      if (target.id === "saved-button") showSaved();
      if (target.id === "library-button") {
        libraryDraft = copy(industries);
        libraryDraft.forEach(entry => entry.segments.forEach((segment, index) => { segment.oldIndex = index; }));
        libraryIndex = Math.max(0, libraryDraft.findIndex(entry => entry.name === inputs.industry));
        showLibrary();
      }
    } catch (error) { showError(error); }
  });

  render();
})();
