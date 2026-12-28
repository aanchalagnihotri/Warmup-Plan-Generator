(() => {
  const ranges = {
    low: [3, 4],
    high: [5, 6, 7]
  };
  const groupsFor = audience => audience === "score" ? [ranges.low, ranges.high] : [ranges.high];

  function forDay(index, count, rotationStart) {
    let creative = index % count;
    if (rotationStart === null) creative = 0;
    else if (rotationStart !== undefined) creative = (index - rotationStart + 1) % count;
    return { creative, name: "Creative " + (creative + 1) };
  }

  window.WarmupCreative = { ranges, groupsFor, forDay };
})();
