(() => {
  function forDay(suppress, assignment, history) {
    if (!suppress) return { allowed: () => true, description: "" };
    const bit = 1 << assignment.creative;
    const days = history.map(row => row.day);
    const dayList = (days.length === 1 ? "Day " : "Days ") + days.join(", ");
    return {
      allowed: mask => (mask & bit) === 0,
      description: days.length ? "Exclude " + dayList : ""
    };
  }

  window.WarmupSuppression = { forDay };
})();
