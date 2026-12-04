const SMALLEST = 76;
const LARGEST = 124;

/** Trending bubble sizes by how many students asked: the most-asked topic is the biggest. */
export function bubbleSizes(counts: number[]) {
  const max = Math.max(...counts);
  const min = Math.min(...counts);
  return counts.map((count) =>
    max === min
      ? (SMALLEST + LARGEST) / 2
      : Math.round(SMALLEST + ((count - min) / (max - min)) * (LARGEST - SMALLEST))
  );
}
