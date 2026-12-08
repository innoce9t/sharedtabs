// What get_changes returns: the lines of page text that came or went since the last read.

/** Lines in after but not before, and in before but not after, each in page order. Repeats count. */
export function diffLines(before, after) {
  const tally = (list) => {
    const m = new Map();
    for (const l of list) m.set(l, (m.get(l) || 0) + 1);
    return m;
  };
  const only = (list, other) => {
    const left = tally(other);
    const out = [];
    for (const l of list) {
      const c = left.get(l);
      if (c) left.set(l, c - 1);
      else out.push(l);
    }
    return out;
  };
  return { added: only(after, before), removed: only(before, after) };
}

const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);

/** The answer to get_changes, given the previous snapshot (or none) and the page text now. */
export function describeChanges(previous, now, maxChars, ago) {
  const [title = '', url = ''] = now.split('\n');
  if (!previous) return `${now}\n\n(First read of this tab: the whole text is above. Later calls return only what changed.)`;
  if (previous.split('\n')[1] !== url) return `${now}\n\n(First read of this address: the whole text is above. Later calls return only what changed.)`;
  const { added, removed } = diffLines(lines(previous), lines(now));
  const when = ago === undefined ? '' : ` (${ago < 10 ? ago.toFixed(1) : Math.round(ago)} s ago)`;
  if (!added.length && !removed.length) return `${title}\n${url}\n\nNothing changed since the last read${when}.`;
  let out = `${title}\n${url}\n\n${added.length} line${added.length === 1 ? '' : 's'} added and ${removed.length} removed since the last read${when}:`;
  let shown = 0;
  for (const l of [...added.map((x) => `+ ${x}`), ...removed.map((x) => `- ${x}`)]) {
    if (out.length + l.length + 1 > maxChars) {
      out += `\n… (${added.length + removed.length - shown} more changed lines; call get_text for the whole page)`;
      break;
    }
    out += `\n${l}`;
    shown++;
  }
  return out;
}
