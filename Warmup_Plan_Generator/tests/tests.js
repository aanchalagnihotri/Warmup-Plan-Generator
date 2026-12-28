(() => {
  const results = [];
  const output = document.querySelector("#results");

  function test(name, callback) {
    return Promise.resolve().then(callback).then(
      () => results.push("PASS " + name),
      error => results.push("FAIL " + name + " — " + error.message)
    );
  }

  function assert(condition, message = "Assertion failed") {
    if (!condition) throw new Error(message);
  }

  function equal(actual, expected) {
    assert(JSON.stringify(actual) === JSON.stringify(expected), JSON.stringify(actual) + " != " + JSON.stringify(expected));
  }

  function throws(callback, pattern) {
    try { callback(); }
    catch (error) {
      assert(pattern.test(error.message), error.message);
      return;
    }
    throw new Error("Expected validation error");
  }

  const segments = [
    { name: "Recent clickers", count: 3500 },
    { name: "Older clickers", count: 4500 },
    { name: "Active users", count: 3400 }
  ];
  const days = [100, 1000, 3500, 5000, 8000, 10000, 12000, 15000];
  const generate = overrides => WarmupEngine.generate({ segments, days, creativeCount: 7, audience: "segments", ...overrides });
  const exactPlan = generate();
  const suppressedPlan = generate({ segments: [{ name: "P0", count: 2000 }],
    days: [100, 200, 300], creativeCount: 3, audience: "score" });

  const checks = [
    test("The warm-up schedule matches the specified days, with start volume and seven-creative rotation", () => {
      const days = WarmupVolume.rampFrom("");
      equal(days, [100, 140, 200, 280, 400, 550, 700, 1200, 2400, 4800, 9600, 12000, 19000,
        38000, 50000, 75000, 100000, 150000, 250000, 350000, 600000, 1000000]);
      equal(WarmupVolume.rampFrom("500").slice(0, 4), [500, 700, 1200, 2400]);
      equal(WarmupVolume.rampFrom("1000").slice(0, 3), [1000, 1200, 2400]);
      equal(WarmupVolume.rampFrom("699").slice(0, 2), [699, 1200]);
      equal(WarmupVolume.rampFrom("700").slice(0, 3), [700, 1200, 2400]);
      equal(WarmupVolume.rampFrom("100").slice(0, 3), [100, 200, 280]);
      equal(WarmupVolume.rampFrom("600000"), [600000, 1000000]);
      for (const bad of ["0", "2000000"]) throws(() => WarmupVolume.rampFrom(bad), /start volume/);
      equal([457, 11400].map(WarmupVolume.audienceLimit), [450, 11000]);
      const plan = generate({ days, segments: [{ name: "Large base", count: 2000000 }] });
      equal(plan.rows.map(row => row.volume), days);
      equal(plan.rows.map(row => row.creativeName), days.map((_, index) => "Creative " + (index % 7 + 1)));
    }),
    test("A custom day list scales through an 11,400-contact base and ends at 11,000", () => {
      equal(exactPlan.rows.map(row => row.volume), [100, 1000, 3500, 5000, 8000, 10000, 11000]);
      equal(exactPlan.rows.map(row => row.allocation.map(segment => segment.name)), [
        ["Recent clickers"], ["Recent clickers"], ["Recent clickers"],
        ["Recent clickers", "Older clickers"], ["Recent clickers", "Older clickers"],
        ["Recent clickers", "Older clickers", "Active users"], ["Recent clickers", "Older clickers", "Active users"]
      ]);
      exactPlan.rows.forEach(row => {
        equal(row.allocation.reduce((total, segment) => total + segment.count, 0), row.volume);
        assert(row.allocation.every(segment => segment.count > 0));
      });
    }),
    test("Small audiences can finish within their base and a prior send never causes a smaller ending day", () => {
      const small = generate({ segments: [{ name: "Small", count: 450 }], days: [100, 200, 900] });
      equal(small.rows.map(row => row.volume), [100, 200, 450]);
      const plan = generate({ segments: [{ name: "Base", count: 11600 }], days: [10000, 11500, 13000] });
      equal(plan.rows.map(row => row.volume), [10000, 11000]);
    }),
    test("The final send includes a small last segment even when rounding drops below earlier segment capacity", () => {
      const plan = generate({ segments: [{ name: "First", count: 11050 }, { name: "Second", count: 350 }],
        days: [9000, 12000] });
      equal(plan.rows[0].allocation.map(segment => segment.name), ["First"]);
      equal(plan.rows[1].allocation.map(segment => segment.name), ["First", "Second"]);
      equal(plan.rows[1].volume, 11000);
    }),
    test("Three or four creatives require Mailscoring and suppress only through the initial P0 phase", () => {
      equal(suppressedPlan.rows.map(row => row.creativeName), ["Creative 1", "Creative 1", "Creative 1"]);
      equal(suppressedPlan.rows.map(row => row.suppression), ["", "Exclude Day 1", "Exclude Days 1, 2"]);
      for (const count of [1, 2]) {
        throws(() => generate({ creativeCount: count, audience: "score" }), /Choose 3–7 creatives/);
      }
      for (const count of [3, 4]) {
        throws(() => generate({ creativeCount: count }), /Choose 5, 6, or 7/);
        const plan = generate({ creativeCount: count, audience: "score", days: [100, 200, 300, 400, 500, 600],
          segments: [{ name: "P0", count: 300 }, { name: "P1", count: 3000 }] });
        equal(plan.rows.slice(0, 2).map(row => row.creative), [0, 0]);
        equal(plan.rows.slice(2).map(row => row.creative), [1, 2, 3, 4].map(index => index % count));
        equal(plan.rows[1].suppression, "Exclude Day 1");
        assert(plan.rows.slice(2).every(row => row.suppression === ""));
        assert(!plan.blocked);
      }
      const noP0 = generate({ creativeCount: 3, audience: "score", days: [100, 140],
        segments: [{ name: "P0", count: 0 }, { name: "P1", count: 1000 }] });
      equal(noP0.rows.map(row => [row.creative, row.suppression]), [[0, ""], [1, ""]]);
    }),
    test("The Mailscoring sample reaches P0 and P1 at the 15,000-send audience limit", () => {
      const eligible = WarmupAudience.segmentsFrom({ audience: "score", score: WarmupConfig.example.counts });
      for (const status of ["fresh", "existing"]) {
        const plan = generate({ creativeCount: 3, audience: "score", segments: eligible,
          days: WarmupVolume.rampFrom("") });
        assert(plan.rows.slice(0, 9).every(row => row.creative === 0));
        equal(plan.rows[8].suppression, "Exclude Days 1, 2, 3, 4, 5, 6, 7, 8");
        equal(plan.rows[9].creativeName, "Creative 2");
        assert(plan.rows.slice(9).every(row => row.suppression === ""));
        equal(plan.rows.at(-1).volume, 15000);
        equal(plan.rows.at(-1).allocation.map(segment => segment.name), ["P0", "P1"]);
        assert(!plan.blocked);
      }
    }),
    test("Five through seven creatives rotate from Day 1 without suppression or a Suppression column", () => {
      for (const audience of ["segments", "score"]) {
        for (const creativeCount of [5, 6, 7]) {
          const plan = generate({ creativeCount, audience, days: Array(10).fill(1000),
            segments: [{ name: "P0", count: 10000 }] });
          equal(plan.rows.map(row => row.creative), plan.rows.map((_, index) => index % creativeCount));
          equal(WarmupExports.columns(plan), ["Day", "Volume", "Segment", "Creative"]);
        }
      }
    }),
    test("Mailscoring accepts partial counts and defaults to P0 and P1", () => {
      const score = { audience: "score", score: ["100", "200", "300", "400", "500"] };
      equal(WarmupAudience.segmentsFrom(score).map(entry => entry.name), ["P0", "P1"]);
      score.score[1] = "";
      equal(WarmupAudience.segmentsFrom(score).map(entry => entry.count), [100, 0]);
      score.score = ["", "200"];
      equal(WarmupAudience.segmentsFrom(score).map(entry => entry.count), [0, 200]);
      score.score = ["", "", "", "400"];
      equal(WarmupAudience.segmentsFrom(score).map(entry => entry.count), [0, 0]);
      score.score[3] = "-1";
      equal(WarmupAudience.segmentsFrom(score).length, 2);
      score.scoreSelected = [true, true, true, true, true];
      throws(() => WarmupAudience.segmentsFrom(score), /whole-number count for P3/);
    }),
    test("Every industry targets journey and promotional clickers, then openers, then its other segments", () => {
      for (const industry of WarmupConfig.industries) {
        const expected = ["Journey Clickers", "Promotional Clickers", "Journey Openers", "Promotional Openers"];
        industry.segments.slice(0, 4).forEach((segment, index) => {
          assert(segment.name.startsWith(expected[index]), industry.name + " at priority " + (index + 1));
        });
        const counts = Object.fromEntries(industry.segments.slice(0, 5).map((_, index) => [index + ":30", "100"]));
        const segments = WarmupAudience.segmentsFrom({ audience: "segments", counts, custom: [], recency: "cumulative" }, industry);
        const plan = generate({ segments, days: [100, 200, 300, 400, 500] });
        const orderedNames = industry.segments.slice(0, 5).map(segment => segment.name + " · 0–30 days");
        equal(plan.rows.map(row => row.allocation.map(segment => segment.name)),
          orderedNames.map((_, index) => orderedNames.slice(0, index + 1)));
      }
    }),
    test("CPaaS follows the ramp to the rounded database size", async () => {
      const ramp = WarmupVolume.rampFrom("");
      const volumes = WarmupVolume.genericSchedule("2550", ramp);
      equal(volumes, [100, 140, 200, 280, 400, 550, 700, 1200, 2400, 2500]);
      equal(WarmupVolume.genericSchedule("50", ramp), [50]);
      throws(() => WarmupVolume.genericSchedule("", ramp), /active database size/);
      throws(() => WarmupEngine.generateGeneric(volumes, 4), /Choose 5, 6, or 7/);
      const genericPlan = WarmupEngine.generateGeneric(volumes, 5);
      equal(WarmupExports.columns(genericPlan), ["Day", "Volume", "Creative"]);
      equal(WarmupExports.planRows(genericPlan)[5], [6, 550, "Creative 1"]);
      const inputs = { account: "CPaaS test", domain: "mail.example.com", status: "existing", industry: "Education" };
      const workbook = await WarmupExports.excel(inputs, genericPlan).text();
      assert(workbook.includes(">Creative<") && !workbook.includes(">Segment<"));
      equal(await WarmupExports.pdf(inputs, genericPlan).slice(0, 8).text(), "%PDF-1.4");
    }),
    test("Industry recency counts are converted to distinct bands", () => {
      const industry = { segments: [{ name: "Clickers", windows: [20, 60] }] };
      const inputs = { audience: "segments", recency: "cumulative", counts: { "0:20": "5", "0:60": "12" }, custom: [] };
      equal(WarmupAudience.segmentsFrom(inputs, industry).map(entry => entry.count), [5, 7]);
    }),
    test("All industries support the fixed windows and older saved totals remain usable", () => {
      const industry = { segments: [{ name: "Signups", windows: [] }, { name: "Clickers", windows: [] }] };
      const inputs = { audience: "segments", recency: "cumulative", counts: {
        "0:30": "100", "0:60": "150", "0:90": "200", "1:0": "50"
      }, custom: [{ name: "VIP", counts: {30: "10", 90: "25"} }, { name: "Legacy VIP", count: "5" }] };
      equal(WarmupAudience.segmentsFrom(inputs, industry).map(entry => entry.count), [100, 50, 50, 50, 10, 15, 5]);
      equal(WarmupAudience.segmentsFrom({ ...inputs, recency: "bands" }, industry).slice(0, 3).map(entry => entry.count), [100, 150, 200]);
    }),
    test("Excel, PDF and the table share the same simple columns", async () => {
      equal(WarmupExports.columns(exactPlan), ["Day", "Volume", "Segment", "Creative"]);
      equal(WarmupExports.columns(suppressedPlan), ["Day", "Volume", "Segment", "Suppression", "Creative"]);
      equal(WarmupExports.planRows(suppressedPlan)[0][3], "-");
      const savedPlan = { rows: [{ ...suppressedPlan.rows[1], suppression: "Exclude recipients assigned Creative 1 on Day 1" }] };
      equal(WarmupExports.planRows(savedPlan)[0][3], "Exclude Day 1");
      const recencyPlan = { rows: [{ ...exactPlan.rows[0], allocation: [
        { name: "Clickers · 0–30 days" }, { name: "Clickers · 0–60 days" },
        { name: "Openers · 61–90 days" }, { name: "Buyers · 60-day band" }, { name: "P0" }
      ] }] };
      equal(WarmupExports.planRows(recencyPlan)[0][2],
        "Clickers · L30\nClickers · L60\nOpeners · L90\nBuyers · L60\nP0");
      const inputs = { account: "São Paulo Δ", domain: "email.example.com", status: "fresh", industry: "Education" };
      const workbook = await WarmupExports.excel(inputs, exactPlan).arrayBuffer();
      equal([...new Uint8Array(workbook.slice(0, 4))], [80, 75, 3, 4]);
      const workbookText = new TextDecoder().decode(workbook);
      assert(workbookText.includes("Recent clickers"));
      assert(!/Cumulative Volume|Remaining Audience|Suppression/.test(workbookText));
      const report = WarmupExports.pdf(inputs, suppressedPlan);
      equal(await report.slice(0, 8).text(), "%PDF-1.4");
      assert((await report.slice(-100).text()).includes("%%EOF"));
    })
  ];

  checks.push(
    test("Segment names are short in every industry", () => {
      equal(WarmupConfig.industries[0].segments.map(segment => segment.name), ["Journey Clickers",
        "Promotional Clickers", "Journey Openers", "Promotional Openers", "New Signups", "Product Purchase"]);
      assert(WarmupConfig.industries.every(industry => industry.segments.every(segment => !/[:\/]/.test(segment.name))));
    }),
    test("All five ticked Mailscoring segments are warmed up", () => {
      const eligible = WarmupAudience.segmentsFrom({ audience: "score", score: WarmupConfig.example.counts,
        scoreSelected: [true, true, true, true, true] });
      for (const creativeCount of [3, 5]) {
        const plan = generate({ creativeCount, audience: "score", segments: eligible,
          days: WarmupVolume.rampFrom("500") });
        equal(plan.rows[0].volume, 500);
        equal(plan.rows.at(-1).volume, 23000);
        equal(plan.rows.at(-1).allocation.map(entry => entry.name), ["P0", "P1", "P2", "P3", "P4"]);
        assert(!plan.blocked);
      }
    }),
    test("A first send larger than P0 starts rotation at Creative 1", () => {
      const plan = generate({ creativeCount: 3, audience: "score", days: [1000, 1400],
        segments: [{ name: "P0", count: 500 }, { name: "P1", count: 5000 }] });
      equal(plan.rows.map(row => [row.creative, row.suppression]), [[0, ""], [1, ""]]);
    })
  );

  const frame = document.querySelector("#app");
  checks.push(test("The three-tab wizard supports industry, CE, and CPaaS plans", () => new Promise((resolve, reject) => {
    frame.addEventListener("load", () => {
      const stored = new Map();
      let storage;
      try {
        const doc = frame.contentDocument;
        assert(doc, "Run UI tests over HTTP or use Chrome with --allow-file-access-from-files.");
        storage = frame.contentWindow.localStorage;
        for (const suffix of ["plans"]) {
          const key = "email-warmup-v1-" + suffix;
          stored.set(key, storage.getItem(key));
        }
        const find = selector => doc.querySelector(selector);
        const click = selector => {
          const element = find(selector);
          assert(element, "Missing " + selector);
          element.click();
        };
        const change = (field, value) => {
          const element = find('[data-field="' + field + '"]');
          assert(element, "Missing " + field);
          element.value = value;
          const event = element.tagName === "SELECT" ? "change" : "input";
          element.dispatchEvent(new frame.contentWindow.Event(event, { bubbles: true }));
        };
        const proceed = () => click("#wizard button[type=submit]");
        proceed();
        assert(find("#error").textContent.includes("account name"));
        assert(!find('[data-field="platform"]'));
        assert(!find('[data-field="kind"]'));
        equal([...doc.querySelectorAll("#steps button")].map(button => button.textContent.slice(1)),
          ["Account details", "Audience and creatives", "Generated plan"]);
        equal(doc.title, "Email Warmup Planner");
        equal(find(".brand").textContent.trim(), "Email Warmup Planner");
        assert(!find(".brand small"));
        assert(!find("#rules-button"));
        change("account", "Industry workflow QA");
        change("domain", "sending.example.com");
        click('input[value="existing"]');
        proceed();
        equal(find("#page h1").textContent, "Audience and creatives");
        change("industry", "Education");
        click('input[value="segments"]');
        equal([...doc.querySelectorAll(".audience-grid thead th")].map(th => th.textContent),
          ["Segment name", "Last 30 days", "Last 60 days", "Last 90 days"]);
        equal([...doc.querySelectorAll(".audience-grid tbody th")].slice(0, 4).map(th => th.textContent),
          ["Journey Clickers", "Promotional Clickers", "Journey Openers", "Promotional Openers"]);
        assert(!find('[data-field="recency"]'));
        change("counts.0:30", "700");
        change("counts.1:30", "2000");
        click('[data-action="custom-add"]');
        change("custom.0.name", "Custom readers");
        change("custom.0.counts.90", "100");
        equal([...doc.querySelectorAll('[data-field="creativeCount"] option:not(:disabled)')].map(option => option.value), ["5", "6", "7"]);
        assert(find('[data-field="creativeCount"]').parentElement.textContent.includes("If the client cannot create them, we can help."));
        change("creativeCount", "5");
        proceed();
        equal([...doc.querySelectorAll(".plan-table th")].map(th => th.textContent), ["Day", "Volume", "Segment", "Creative"]);
        equal(frame.contentWindow.getComputedStyle(find(".plan-table tbody td")).textAlign, "center");
        equal([...doc.querySelectorAll(".plan-table tbody tr")].map(row => row.cells[1].textContent), ["100", "140", "200", "280", "400", "550", "700", "1,200", "2,400", "2,800"]);
        assert(find(".plan-table tbody tr:first-child").textContent.includes("Journey Clickers"));
        assert(find(".plan-table tbody tr:last-child").textContent.includes("Promotional Clickers"));
        click('[data-action="save"]');
        click("#saved-button");
        click('[data-action="open-saved"]');
        equal(doc.querySelectorAll(".plan-table tbody tr").length, 10);
        click('[data-action="back"]');
        click('input[value="score"]');
        proceed();
        assert(find("#error").textContent.includes("Select CE or CPaaS."));
        click('input[value="ce"]');
        equal([...doc.querySelectorAll('#wizard tbody tr th + td')].map(cell => cell.textContent), ["P0", "P1", "P2", "P3", "P4"]);
        equal([0, 1, 2, 3, 4].map(i => find('[data-field="scoreSelected.' + i + '"]').checked), [true, true, false, false, false]);
        ["700", "2000"].forEach((count, index) => change("score." + index, count));
        change("score.3", "10000");
        equal([...doc.querySelectorAll('[data-field="creativeCount"] optgroup')].map(group => group.label), ["3–4 creatives", "5–7 creatives"]);
        assert(!find('[data-field="creativeCount"]').parentElement.querySelector(".hint"));
        change("creativeCount", "4");
        proceed();
        equal([...doc.querySelectorAll(".plan-table th")].map(th => th.textContent),
          ["Day", "Volume", "Segment", "Suppression", "Creative"]);
        equal(find(".plan-table tbody tr:nth-child(2) td:nth-child(4)").textContent,
          "Exclude Day 1");
        equal(find(".plan-table tbody tr:nth-child(4) td:nth-child(4)").textContent, "-");
        assert(find(".plan-table tbody tr:nth-child(4) td:last-child").textContent.includes("Creative 2"));
        click('[data-action="back"]');
        change("score.0", "");
        change("score.1", "");
        proceed();
        assert(find("#page").textContent.includes("A positive count for at least one ticked segment"));
        assert(!find(".plan-table"));
        click('[data-action="back"]');
        click('input[value="segments"]');
        equal(find('[data-field="creativeCount"]').value, "");
        click("#sample-button");
        equal(find('[data-field="account"]').value, "Mailscoring Reference");
        click('[data-step="1"]');
        equal(find("#page h1").textContent, "Audience and creatives");
        assert(find("#page .callout h2").textContent.includes("Mailscoring"));
        equal(find('[data-field="score.0"]').value, "10000");
        equal(find('[data-field="score.1"]').value, "5000");
        click('input[value="cpaas"]');
        assert(!find('[data-field="score.0"]'));
        equal([...doc.querySelectorAll('[data-field="creativeCount"] option:not(:disabled)')].map(option => option.value), ["5", "6", "7"]);
        const hint = find('[data-field="creativeCount"]').parentElement.textContent;
        assert(hint.includes("5–7 creatives are required for CPaaS."));
        assert(hint.includes("If the client cannot create them, we can help."));
        equal(find('[data-field="startVolume"]').value, "");
        equal(find('[data-field="endVolume"]').getAttribute("aria-label"), "Active database size");
        change("endVolume", "700");
        proceed();
        assert(find("#error").textContent.includes("Choose 5, 6, or 7 creatives for CPaaS."));
        change("creativeCount", "5");
        proceed();
        equal([...doc.querySelectorAll(".plan-table th")].map(th => th.textContent), ["Day", "Volume", "Creative"]);
        equal([...doc.querySelectorAll(".plan-table tbody tr")].map(row => row.cells[1].textContent), ["100", "140", "200", "280", "400", "550", "700"]);
        click('[data-action="save"]');
        click("#saved-button");
        click('[data-action="open-saved"]');
        equal(find(".plan-table th:last-child").textContent, "Creative");
        click('[data-action="back"]');
        equal(find('[data-field="endVolume"]').value, "700");
        equal(find('[data-field="creativeCount"]').value, "5");
        change("endVolume", "1000");
        proceed();
        equal(find(".plan-table tbody tr:last-child").cells[1].textContent, "1,000");
        click('[data-action="back"]');
        click("#sample-button");
        click('[data-step="1"]');
        [2, 3, 4].forEach(index => click('[data-field="scoreSelected.' + index + '"]'));
        [0, 1, 2, 3, 4].forEach(index => change("score." + index, "100"));
        change("startVolume", "200");
        proceed();
        equal(find(".plan-table tbody tr:first-child").cells[1].textContent, "200");
        assert(find(".plan-table tbody tr:last-child").textContent.includes("P4"));
        click('[data-action="save"]');
        click("#saved-button");
        click('[data-action="open-saved"]');
        assert(find(".plan-table tbody tr:last-child").textContent.includes("P4"));
        click('[data-action="back"]');
        equal(find('[data-field="startVolume"]').value, "200");
        assert(find('[data-field="scoreSelected.4"]').checked);
        assert(!find('[data-field="ramp"]'));
        resolve();
      } catch (error) { reject(error); }
      finally {
        for (const [key, value] of stored) {
          if (value === null) storage.removeItem(key);
          else storage.setItem(key, value);
        }
      }
    }, { once: true });
    frame.src = "../index.html";
  })));

  Promise.all(checks).then(() => {
    output.textContent = results.join("\n");
    document.body.dataset.result = results.some(result => result.startsWith("FAIL")) ? "failed" : "passed";
  });
})();
