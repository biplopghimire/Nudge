import { render, screen } from "@testing-library/react-native";

import type { HomeMood } from "@/lib/axolotl-mood";

import { HomeHero } from "../home-hero";

// The hero only needs somewhere to draw: stub the animation wrapper, the axolotl,
// the icons and the pressable bubble so the test runs without native modules.
jest.mock("react-native-reanimated", () => {
  // jest.mock factories run before imports, so they have to require what they use.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  return { __esModule: true, default: { View } };
});
jest.mock("@/lib/motion", () => ({ enterUp: () => undefined }));
jest.mock("@/components/brand/pet-axolotl", () => ({
  PetAxolotl: () => null,
  useAxolotlLook: () => ({ look: undefined, handlers: {}, anchor: undefined }),
}));
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/components/ui/tappable", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  return { Tappable: View };
});

const MOOD = { tone: "calm", text: "All caught up", state: "idle" } as unknown as HomeMood;

function renderHero(subtitle?: string) {
  return render(
    <HomeHero
      title="67-272 · Sec 1"
      subtitle={subtitle}
      caption="Fall 2026 · 3 students"
      mood={MOOD}
      accessory={null}
      swimKey="c1"
    />
  );
}

describe("HomeHero", () => {
  it("puts the course name on up to two lines, with the semester on its own line below", async () => {
    await renderHero("Application Design and Development");
    expect(screen.getByText("Application Design and Development").props.numberOfLines).toBe(2);
    expect(screen.getByText("Fall 2026 · 3 students").props.numberOfLines).toBe(1);
  });

  it("leaves the name line out when there is none", async () => {
    await renderHero();
    expect(screen.queryByText("Application Design and Development")).toBeNull();
    expect(screen.getByText("Fall 2026 · 3 students")).toBeTruthy();
  });
});
