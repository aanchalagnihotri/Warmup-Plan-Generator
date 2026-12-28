(() => {
  const count = value => {
    const input = String(value ?? "").trim();
    const number = /^\d+$/.test(input) ? Number(input) : NaN;
    return Number.isSafeInteger(number) && number <= WarmupConfig.max ? number : null;
  };

  function segmentsFrom(inputs, industry) {
    if (inputs.audience === "score") {
      const selected = inputs.scoreSelected ?? WarmupConfig.scoreDefaults;
      return WarmupConfig.scoreLabels.flatMap((_, index) => {
        if (!selected[index]) return [];
        const name = "P" + index;
        return [{ name, count: optional(inputs.score[index], name) }];
      });
    }

    const configured = industry.segments.flatMap((segment, index) => recencySegments(segment.name,
      [...new Set([...WarmupConfig.recencyWindows, ...segment.windows])],
      days => inputs.counts[index + ":" + days], inputs.recency));
    const custom = inputs.custom.flatMap(segment => {
      const name = segment.name.trim();
      const read = days => days ? segment.counts?.[days] : segment.count;
      if (!name && ![0, ...WarmupConfig.recencyWindows].some(days => String(read(days) ?? "").trim())) return [];
      if (!name) throw new Error("Enter a name for each custom segment with a count.");
      return recencySegments(name, WarmupConfig.recencyWindows, read, inputs.recency);
    });
    const all = [...configured, ...custom];
    const unique = new Set();
    for (const segment of all.filter(segment => segment.count > 0)) {
      const key = segment.name.toLowerCase();
      if (unique.has(key)) throw new Error("Use distinct names for segments with counts.");
      unique.add(key);
    }
    return all;
  }

  function recencySegments(name, windows, read, format) {
    const enteredWindows = windows.filter(days => String(read(days) ?? "").trim()).sort((a, b) => a - b);
    if (!enteredWindows.length) return [{ name, count: optional(read(0), name) }];
    let previousCount = 0;
    let previousWindow = 0;
    return enteredWindows.map(days => {
      const entered = optional(read(days), name);
      if (format === "bands") return { name: name + " · " + days + "-day band", count: entered };
      if (entered < previousCount) throw new Error(name + " counts must increase or stay the same across cumulative windows.");
      const result = { name: name + " · " + (previousWindow ? previousWindow + 1 : 0) + "–" + days + " days", count: entered - previousCount };
      previousCount = entered;
      previousWindow = days;
      return result;
    });
  }

  function optional(value, label) {
    if (!String(value ?? "").trim()) return 0;
    const parsed = count(value);
    if (parsed === null) throw new Error("Enter a valid whole-number count for " + label + ".");
    return parsed;
  }

  function makePool(segments) {
    if (!segments.length || segments.some(segment => count(segment.count) === null)) {
      throw new Error("Supply valid audience segment counts.");
    }
    const pool = segments.filter(segment => segment.count > 0).map(segment => ({
      ...segment, cohorts: new Map([[0, Number(segment.count)]])
    }));
    if (!pool.length) throw new Error("Enter a count greater than zero for at least one segment.");
    return pool;
  }

  function allocate(pool, requested, creative, allowed, introduced) {
    const active = [];
    let capacity = 0;
    for (const segment of pool) {
      if (active.length >= introduced && capacity >= requested) break;
      const eligible = [...segment.cohorts].filter(([mask, size]) => size && allowed(mask));
      const count = eligible.reduce((total, [, size]) => total + size, 0);
      if (!count) return null;
      active.push({ segment, eligible, count });
      capacity += count;
    }
    if (capacity < requested || active.length > requested) return null;

    let unassigned = requested - active.length;
    return active.map(({ segment, eligible, count }) => {
      const assigned = 1 + Math.min(unassigned, count - 1);
      unassigned -= assigned - 1;
      let remaining = assigned;
      const exposure = 1 << creative;
      const next = new Map();
      for (const [mask, size] of eligible) {
        if (!remaining) break;
        const used = Math.min(remaining, size);
        const updated = mask | exposure;
        segment.cohorts.set(mask, size - used);
        next.set(updated, (next.get(updated) || 0) + used);
        remaining -= used;
      }
      for (const [mask, size] of next) {
        segment.cohorts.set(mask, (segment.cohorts.get(mask) || 0) + size);
      }
      return { name: segment.name, count: assigned };
    });
  }

  window.WarmupAudience = { count, segmentsFrom, makePool, allocate };
})();
