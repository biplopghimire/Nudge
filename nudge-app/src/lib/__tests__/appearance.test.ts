import * as SecureStore from "expo-secure-store";
import { Uniwind } from "uniwind";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock("uniwind", () => ({ Uniwind: { setTheme: jest.fn() } }));

const store = jest.mocked(SecureStore);
const setTheme = jest.mocked(Uniwind.setTheme);

// The store keeps the choice at module level, so each test starts from a fresh copy.
function fresh(): typeof import("../appearance") {
  let mod!: typeof import("../appearance");
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require("../appearance");
  });
  return mod;
}

beforeEach(() => jest.clearAllMocks());

describe("parseAppearance", () => {
  it("keeps the three choices", () => {
    const { parseAppearance } = fresh();
    expect(parseAppearance("light")).toBe("light");
    expect(parseAppearance("dark")).toBe("dark");
    expect(parseAppearance("system")).toBe("system");
  });

  it("falls back to System for nothing saved or anything unknown", () => {
    const { parseAppearance } = fresh();
    expect(parseAppearance(null)).toBe("system");
    expect(parseAppearance(undefined)).toBe("system");
    expect(parseAppearance("sepia")).toBe("system");
  });
});

describe("loadAppearance", () => {
  it("applies a saved Dark at launch", async () => {
    store.getItemAsync.mockResolvedValue("dark");
    const { loadAppearance } = fresh();
    await loadAppearance();
    expect(setTheme).toHaveBeenCalledWith("dark");
  });

  it("leaves the phone in charge when nothing is saved", async () => {
    store.getItemAsync.mockResolvedValue(null);
    const { loadAppearance } = fresh();
    await loadAppearance();
    expect(setTheme).not.toHaveBeenCalled();
  });

  it("keeps following the phone when storage can't be read", async () => {
    store.getItemAsync.mockRejectedValue(new Error("locked"));
    const { loadAppearance } = fresh();
    await expect(loadAppearance()).resolves.toBeUndefined();
    expect(setTheme).not.toHaveBeenCalled();
  });
});

describe("setAppearance", () => {
  it("switches the app and remembers the choice", () => {
    const { setAppearance } = fresh();
    setAppearance("light");
    expect(setTheme).toHaveBeenCalledWith("light");
    expect(store.setItemAsync).toHaveBeenCalledWith("nudge.appearance", "light");
  });

  it("can go back to System", () => {
    const { setAppearance } = fresh();
    setAppearance("dark");
    setAppearance("system");
    expect(setTheme).toHaveBeenLastCalledWith("system");
    expect(store.setItemAsync).toHaveBeenLastCalledWith("nudge.appearance", "system");
  });

  it("does nothing when the choice hasn't changed", () => {
    const { setAppearance } = fresh();
    setAppearance("system");
    expect(setTheme).not.toHaveBeenCalled();
    expect(store.setItemAsync).not.toHaveBeenCalled();
  });
});
