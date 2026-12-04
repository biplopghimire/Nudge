/** Whether a message is mostly a thank-you, so Nudge's answer to it can celebrate. */
const THANKS =
  /\b(thanks?|thank\s*(you|u)|thx|ty|tysm|appreciate (it|that|you)|you'?re the best)\b/i;
/** Long messages that say thanks in passing are questions, not thank-yous. */
const MAX_WORDS = 12;

export function isThanks(text: string): boolean {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.length > 0 && words.length <= MAX_WORDS && THANKS.test(text);
}
