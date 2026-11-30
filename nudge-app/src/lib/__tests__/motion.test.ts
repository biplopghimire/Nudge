// A stand-in for Reanimated whose builders record every setting applied to them, so the test can check the
// spring each entrance actually runs on. jest.mock factories have to require what they use.
jest.mock("react-native-reanimated", () => {
  type MockBuilder = { name: string; settings: Record<string, number | boolean> } & Record<
    string,
    unknown
  >;
  const make = (name: string): MockBuilder => {
    const self: MockBuilder = { name, settings: {} };
    for (const step of ["delay", "duration", "damping", "stiffness", "mass"]) {
      self[step] = (value: number) => {
        self.settings[step] = value;
        return self;
      };
    }
    self.springify = () => {
      self.settings.springify = true;
      return self;
    };
    return self;
  };
  const builder = (name: string) => ({
    delay: (ms: number) => (make(name).delay as (ms: number) => MockBuilder)(ms),
    duration: (ms: number) => (make(name).duration as (ms: number) => MockBuilder)(ms),
  });
  return {
    Easing: { out: () => () => 0, cubic: () => 0, exp: () => 0 },
    FadeIn: builder("FadeIn"),
    FadeInDown: builder("FadeInDown"),
    FadeOut: builder("FadeOut"),
    ZoomIn: builder("ZoomIn"),
    LinearTransition: function LinearTransition() {
      return make("LinearTransition");
    },
  };
});

import { enterPop, enterRow, enterUp, layoutSpring, springs } from "../motion";

type Recorded = {
  name: string;
  settings: {
    damping: number;
    stiffness: number;
    mass: number;
    delay?: number;
    springify?: boolean;
  };
};

/** 1 settles without overshoot; below 1 the spring overshoots, more the lower it goes. */
const dampingRatio = ({
  damping,
  stiffness,
  mass,
}: {
  damping: number;
  stiffness: number;
  mass: number;
}) => damping / (2 * Math.sqrt(stiffness * mass));

describe("motion springs", () => {
  it("keeps every named spring at its intended liveliness", () => {
    expect(dampingRatio(springs.smooth)).toBeGreaterThanOrEqual(0.95);
    expect(dampingRatio(springs.snappy)).toBeGreaterThanOrEqual(0.65);
    // A little bounce, not a wobble.
    expect(dampingRatio(springs.bouncy)).toBeGreaterThanOrEqual(0.45);
  });

  it.each([
    ["enterUp", enterUp(120), "FadeInDown"],
    ["enterRow", enterRow(3), "FadeInDown"],
    ["enterPop", enterPop(260), "ZoomIn"],
    ["layoutSpring", layoutSpring, "LinearTransition"],
  ])(
    "%s sets damping, stiffness and mass so Reanimated's mass-4 default never leaks in (#68)",
    (_, animation, name) => {
      const { name: builtName, settings } = animation as unknown as Recorded;
      expect(builtName).toBe(name);
      expect(settings.springify).toBe(true);
      expect(settings).toMatchObject({
        damping: springs.smooth.damping,
        stiffness: springs.smooth.stiffness,
        mass: springs.smooth.mass,
      });
      expect(dampingRatio(settings)).toBeGreaterThanOrEqual(0.95);
    }
  );

  it("keeps the requested delays", () => {
    expect((enterUp(180) as unknown as Recorded).settings.delay).toBe(180);
    expect((enterPop(330) as unknown as Recorded).settings.delay).toBe(330);
    expect((enterRow(20) as unknown as Recorded).settings.delay).toBe(8 * 45);
  });

  it("lets a pop opt into the bouncy spring", () => {
    const { settings } = enterPop(0, springs.bouncy) as unknown as Recorded;
    expect(settings).toMatchObject(springs.bouncy);
  });
});
