import {
  canvasHost,
  canvasOrigin,
  canvasSettingsUrl,
  looksLikeCanvasToken,
} from "../canvas-connect";

describe("canvas connect helpers", () => {
  it("turns what teachers type into the Canvas address", () => {
    expect(canvasOrigin("canvas.cmu.edu")).toBe("https://canvas.cmu.edu");
    expect(canvasOrigin(" https://Canvas.CMU.edu/courses/123 ")).toBe("https://canvas.cmu.edu");
    expect(canvasOrigin("")).toBe("https://canvas.cmu.edu");
  });

  it("links to the page where tokens are made", () => {
    expect(canvasSettingsUrl("canvas.cmu.edu")).toBe("https://canvas.cmu.edu/profile/settings");
    expect(canvasHost("https://canvas.cmu.edu/profile/settings")).toBe("canvas.cmu.edu");
  });

  it("spots a half-copied token", () => {
    expect(looksLikeCanvasToken("1234~abcdefghijklmnopqrstuvwxyz0123")).toBe(true);
    expect(looksLikeCanvasToken("1234~abcd")).toBe(false);
    expect(looksLikeCanvasToken("hello")).toBe(false);
  });
});
