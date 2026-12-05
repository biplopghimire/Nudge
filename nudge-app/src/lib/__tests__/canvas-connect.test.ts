import {
  canvasConnectResume,
  canvasHost,
  canvasOrigin,
  canvasSettingsUrl,
  looksLikeCanvasToken,
  nudgeCourseName,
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

describe("nudgeCourseName", () => {
  it("drops the course number Canvas puts in front of the name", () => {
    expect(nudgeCourseName("67272 Application Design and Development")).toBe(
      "Application Design and Development"
    );
    expect(nudgeCourseName("67-272: Application Design and Development")).toBe(
      "Application Design and Development"
    );
    expect(nudgeCourseName("F26 15213 Introduction to Computer Systems")).toBe(
      "Introduction to Computer Systems"
    );
  });

  it("keeps names without a leading number, tidying spaces", () => {
    expect(nudgeCourseName("  Mobile   App Design ")).toBe("Mobile App Design");
    expect(nudgeCourseName("Applied Calculus 2")).toBe("Applied Calculus 2");
  });

  it("keeps the whole name when it is only a number", () => {
    expect(nudgeCourseName("67272")).toBe("67272");
  });
});
