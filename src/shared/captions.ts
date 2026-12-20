/** Turns transcribed words into caption entries on the timeline. */

/** A transcribed word, timed in seconds of the source media. */
export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

/** A caption, timed in seconds of the timeline. */
export interface Caption {
  text: string;
  start: number;
  end: number;
}

/** The part of the source media a clip plays, and where it sits on the timeline. */
export interface ClipWindow {
  sourceStart: number;
  sourceEnd: number;
  timelineStart: number;
}

export interface GroupingOptions {
  /** Most words in one caption. */
  maxWords: number;
  /** A silence longer than this (seconds) starts a new caption. */
  maxGap: number;
}

export const DEFAULT_GROUPING: GroupingOptions = { maxWords: 6, maxGap: 0.8 };

const SENTENCE_END = /[.!?]["')\]]*$/;

/**
 * Keeps the words the clip plays, moves them to timeline time, and groups
 * them into captions. A caption ends at a sentence end, a long silence, or
 * the word limit.
 */
export function wordsToCaptions(
  words: TimedWord[],
  clip: ClipWindow,
  options: GroupingOptions = DEFAULT_GROUPING,
): Caption[] {
  const offset = clip.timelineStart - clip.sourceStart;
  const visible = words
    .filter((word) => word.text.trim() !== "" && word.end > clip.sourceStart && word.start < clip.sourceEnd)
    .map((word) => ({
      text: word.text.trim(),
      start: round(Math.max(word.start, clip.sourceStart) + offset),
      end: round(Math.min(word.end, clip.sourceEnd) + offset),
    }));

  const captions: Caption[] = [];
  let group: TimedWord[] = [];
  const flush = () => {
    if (group.length === 0) return;
    captions.push({
      text: group.map((word) => word.text).join(" "),
      start: group[0]!.start,
      end: group[group.length - 1]!.end,
    });
    group = [];
  };

  for (const word of visible) {
    const previous = group[group.length - 1];
    if (previous && (word.start - previous.end > options.maxGap || SENTENCE_END.test(previous.text))) flush();
    group.push(word);
    if (group.length >= options.maxWords) flush();
  }
  flush();
  return captions;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Whisper control markers such as [_BEG_] or [_TT_50]. */
const WHISPER_MARKER = /^\[_[A-Z]+_?\d*\]$/;

/**
 * Joins Whisper tokens into words. A token that starts with a space starts a
 * new word; any other token (a word part or punctuation) is added to the word
 * before it.
 */
export function mergeTokensIntoWords(tokens: TimedWord[]): TimedWord[] {
  return dropNonSpeech(joinTokens(tokens));
}

function joinTokens(tokens: TimedWord[]): TimedWord[] {
  const words: TimedWord[] = [];
  for (const token of tokens) {
    if (token.text.trim() === "" || WHISPER_MARKER.test(token.text.trim())) continue;
    const previous = words[words.length - 1];
    if (previous && !/^\s/.test(token.text)) {
      previous.text += token.text;
      previous.end = Math.max(previous.end, token.end);
    } else {
      words.push({ text: token.text.trim(), start: token.start, end: token.end });
    }
  }
  return words;
}

/** Removes non-speech tags such as "(eerie music)" or "[MUSIC]", which can span several words. */
function dropNonSpeech(words: TimedWord[]): TimedWord[] {
  const kept: TimedWord[] = [];
  let closing: string | undefined;
  for (const word of words) {
    if (!closing && /^[([]/.test(word.text)) closing = word.text.startsWith("(") ? ")" : "]";
    if (!closing) kept.push(word);
    else if (word.text.includes(closing)) closing = undefined;
  }
  return kept;
}
