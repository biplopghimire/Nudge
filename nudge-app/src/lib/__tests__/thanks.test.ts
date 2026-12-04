import { isThanks } from "../thanks";

describe("isThanks", () => {
  it.each([
    "thanks!",
    "Thank you so much",
    "ohh that makes sense, thanks!",
    "thx",
    "ty",
    "I appreciate it",
  ])("celebrates %p", (text) => expect(isThanks(text)).toBe(true));

  it.each([
    "",
    "Why does my factorial overflow?",
    "thanks, but can you also explain how the stack frames get laid out when the function calls itself again?",
    "thanksgiving break reading",
  ])("doesn't celebrate %p", (text) => expect(isThanks(text)).toBe(false));
});
