export interface DictationInsert {
  text: string;
  cursor: number;
  /** Words that didn't fit in `maxLength`, or '' when everything did. */
  leftOut: string;
}

/**
 * Puts dictated words into `text` at `cursor`, adding the spaces needed to
 * keep them apart from their neighbours. With a `maxLength`, keeps as many
 * whole words as fit.
 */
export function insertDictation(text: string, cursor: number, spoken: string, maxLength?: number): DictationInsert {
  const at = Math.max(0, Math.min(cursor, text.length));
  const before = text.slice(0, at);
  const after = text.slice(at);
  const lead = before && !/\s$/.test(before) ? ' ' : '';
  const trail = after && !/^[\s.,!?;:)\]]/.test(after) ? ' ' : '';

  let words = spoken.trim();
  let leftOut = '';
  const room = maxLength === undefined ? Infinity : maxLength - text.length - lead.length - trail.length;
  if (words.length > room) {
    const cut = room > 0 ? words.slice(0, room + 1).search(/\s\S*$/) : -1;
    leftOut = words.slice(Math.max(cut, 0)).trim();
    words = cut > 0 ? words.slice(0, cut).trimEnd() : '';
  }
  if (!words) return { text, cursor: at, leftOut };
  const head = before + lead + words;
  return { text: head + trail + after, cursor: head.length, leftOut };
}
