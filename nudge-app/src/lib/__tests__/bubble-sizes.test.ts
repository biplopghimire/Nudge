import { bubbleSizes } from "../bubble-sizes";

describe("trending bubble sizes", () => {
  it("makes the most-asked topic the biggest and the least-asked the smallest", () => {
    expect(bubbleSizes([9, 5, 2])).toEqual([124, 97, 76]);
  });

  it("makes them all one size when every topic was asked as often", () => {
    expect(bubbleSizes([3, 3])).toEqual([100, 100]);
  });
});
