import { act, renderHook } from "@testing-library/react-native";

import { selectCourse, useSelectedCourse } from "../selected-course";

afterEach(() => selectCourse(undefined));

describe("useSelectedCourse", () => {
  it("follows selectCourse from anywhere in the app", async () => {
    const { result } = await renderHook(() => useSelectedCourse());
    expect(result.current).toBeUndefined();
    await act(async () => selectCourse("course-1"));
    expect(result.current).toBe("course-1");
  });
});
