(() => {
  function generate({ segments, days, creativeCount, audience }) {
    if (!WarmupCreative.groupsFor(audience).some(group => group.includes(creativeCount))) {
      throw new Error(audience === "score" ? "Choose 3–7 creatives for Mailscoring." : "Choose 5, 6, or 7 creatives for available segments.");
    }
    const pool = WarmupAudience.makePool(segments);
    const limit = WarmupVolume.audienceLimit(pool.reduce((total, segment) => total + Number(segment.count), 0));
    const p0Count = audience === "score" ? Number(segments.find(segment => segment.name === "P0")?.count ?? 0) : 0;
    const rows = [];
    let introduced = 0;
    let blocked = false;
    let cumulative = 0;
    let rotationStart = p0Count > 0 && WarmupCreative.ranges.low.includes(creativeCount) ? null : undefined;
    for (const [index, scheduled] of days.entries()) {
      const volume = Math.min(scheduled, limit);
      // If even the first send exceeds P0, there is no suppression phase: rotate normally from Creative 1.
      if (rotationStart === null && cumulative + volume > p0Count) rotationStart = index || undefined;
      const assignment = WarmupCreative.forDay(index, creativeCount, rotationStart);
      const rule = WarmupSuppression.forDay(rotationStart === null, assignment, rows);
      const requiredSegments = volume === limit ? pool.length : introduced;
      const allocation = WarmupAudience.allocate(pool, volume, assignment.creative, rule.allowed, requiredSegments);
      if (!allocation) {
        blocked = true;
        break;
      }
      introduced = allocation.length;
      cumulative += volume;
      rows.push({
        day: index + 1, volume, allocation, creative: assignment.creative,
        creativeName: assignment.name, suppression: rule.description
      });
      if (volume === limit) break;
    }
    if (!rows.length) throw new Error("The first scheduled volume cannot be allocated to the eligible audience.");
    return { rows, blocked };
  }

  function generateGeneric(days, creativeCount) {
    if (!WarmupCreative.ranges.high.includes(creativeCount)) {
      throw new Error("Choose 5, 6, or 7 creatives for CPaaS.");
    }
    return {
      generic: true,
      rows: days.map((volume, index) => ({
        day: index + 1,
        volume,
        creativeName: WarmupCreative.forDay(index, creativeCount).name
      }))
    };
  }

  window.WarmupEngine = { generate, generateGeneric };
})();
