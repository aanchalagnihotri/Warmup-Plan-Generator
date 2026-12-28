(() => {
  // Nearest 10 below 1,000, nearest 100 below 10,000, nearest 1,000 from there.
  const step = volume => volume < 1000 ? 10 : volume < 10000 ? 100 : 1000;

  // Audience caps round down so a send never exceeds the contacts available.
  function audienceLimit(count) {
    return Math.floor(count / step(count)) * step(count) || count;
  }

  // A start volume becomes Day 1. Below skipBelow, the next planned step is skipped.
  function rampFrom(startValue) {
    const schedule = WarmupConfig.schedule;
    const entered = String(startValue ?? "").trim();
    if (!entered) return [...schedule];
    const start = WarmupAudience.count(entered);
    if (!start) throw new Error("Enter a positive whole number for the start volume, or leave it blank.");
    const max = schedule[schedule.length - 1];
    if (start > max) throw new Error("The start volume is higher than the maximum of " + max.toLocaleString("en-US") + ".");
    const higher = schedule.filter(volume => volume > start);
    return [start, ...(start < WarmupConfig.skipBelow ? higher.slice(1) : higher)];
  }

  function genericSchedule(endValue, reference) {
    const entered = WarmupAudience.count(endValue);
    if (!entered) throw new Error("Enter a positive whole number for the active database size.");
    const end = audienceLimit(entered);
    const days = [];
    for (const volume of reference) {
      days.push(Math.min(volume, end));
      if (volume >= end) break;
    }
    return days;
  }

  window.WarmupVolume = { audienceLimit, rampFrom, genericSchedule };
})();
