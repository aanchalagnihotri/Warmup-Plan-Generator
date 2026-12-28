(() => {
  const withWindows = (name, windows = []) => ({ name, windows });
  const names = (...entries) => entries.map(name => withWindows(name));
  const engagement = names("Journey Clickers", "Promotional Clickers", "Journey Openers", "Promotional Openers");
  const engagementPriority = [
    ["journey clickers"],
    ["promotional clickers"],
    ["journey openers"],
    ["promotional openers"]
  ];
  function segmentPriority(segment) {
    const name = segment.name.trim().toLowerCase();
    const priority = engagementPriority.findIndex(group => group.some(label => name === label || name.startsWith(label + ":")));
    return priority < 0 ? engagementPriority.length : priority;
  }
  const compareSegments = (left, right) => segmentPriority(left) - segmentPriority(right);
  const industry = (name, segments) => ({ name, segments: segments.sort(compareSegments) });

  window.WarmupConfig = {
    compareSegments,
    // Older names that may still be in a segment library saved in the browser.
    renamed: {
      "New Signups: Welcome / OTP": "New Signups",
      "Purchase Activity / Transacted Users": "Product Purchase",
      "Journey Clickers: Welcome, Cart Abandonment, Restock": "Journey Clickers",
      "Course Purchasers / Enrolled Students": "Course Purchasers",
      "Trial Users / Demo Attendees": "Trial Users",
      "New Signups / Members": "New Signups",
      "Completed Travelers / Stayed Guests": "Completed Travelers",
      "Searchers / Quote Requesters": "Searchers",
      "Portfolio / Alert Clickers": "Journey Clickers"
    },
    industries: [
      industry("E-commerce", [
        withWindows("New Signups"),
        withWindows("Product Purchase", [30, 60, 90]),
        withWindows("Journey Clickers", [30, 60, 90]),
        withWindows("Promotional Clickers", [30, 60, 90]),
        withWindows("Journey Openers", [30, 60, 90]),
        withWindows("Promotional Openers", [30, 60, 90])
      ]),
      industry("FinTech - Banking", [...names("New Account Openings", "First Deposit Completed", "Active Banking Users", "Loan Applicants", "Credit Card Applicants"), ...engagement]),
      industry("FinTech - Insurance", [...names("New Registrations", "Policy Purchasers", "Policy Renewals", "Quote Requesters", "Claims Initiators"), ...engagement]),
      industry("FinTech - Trading / Investments", names("New Signups", "KYC Completed Users", "Funded Accounts", "Active Traders", "Active Investors", "Journey Clickers", "Promotional Clickers", "Journey Openers", "Promotional Openers")),
      industry("Education", [...names("New Signups", "Course Purchasers", "Active Learners", "Course Completers", "Trial Users", "Webinar Attendees"), ...engagement]),
      industry("Travel & Hospitality", [...names("New Signups", "Booked Customers", "Completed Travelers", "Upcoming Trip Holders", "Loyalty Program Active Members", "Searchers", "Abandoned Booking Users"), ...engagement])
    ],
    scoreLabels: ["Highly active users", "Active users", "Moderately active users", "Less active users", "Inactive users"],
    skipBelow: 700,
    schedule: [
      100, 140, 200, 280, 400, 550, 700, 1200, 2400, 4800, 9600, 12000, 19000,
      38000, 50000, 75000, 100000, 150000, 250000, 350000, 600000, 1000000
    ],
    scoreDefaults: [true, true, false, false, false],
    recencyWindows: [30, 60, 90],
    example: {
      counts: ["10000", "5000", "1903", "6563", "86"]
    },
    max: 999999999,
    caveat: "Segment allocations are estimates. Verify audience overlap, deduplicate contacts, and apply the listed exclusions in the sending platform before each send."
  };
})();
