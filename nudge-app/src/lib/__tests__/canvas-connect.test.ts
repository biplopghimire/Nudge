import {
  canvasConnectResume,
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

describe("picking up after connecting Canvas", () => {
  beforeEach(() => canvasConnectResume.take());

  it("reopens the picker once, after setup started from it succeeds", () => {
    canvasConnectResume.start();
    canvasConnectResume.connected();
    expect(canvasConnectResume.take()).toBe(true);
    expect(canvasConnectResume.take()).toBe(false);
  });

  it("doesn't reopen when the teacher closes setup without connecting", () => {
    canvasConnectResume.start();
    expect(canvasConnectResume.take()).toBe(false);
  });

  it("doesn't reopen a picker for setup opened from Profile", () => {
    canvasConnectResume.connected();
    expect(canvasConnectResume.take()).toBe(false);
  });
});
