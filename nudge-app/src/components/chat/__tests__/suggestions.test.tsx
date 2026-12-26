import { fireEvent, render, screen } from "@testing-library/react-native";

import { GENERIC_SUGGESTIONS } from "@/lib/chat-suggestions";
import type { Palette } from "@/lib/course-look";

import { Suggestions } from "../suggestions";

// Stub the animation wrapper and the pressable so the test runs without native modules.
jest.mock("react-native-reanimated", () => {
  // jest.mock factories run before imports, so they have to require what they use.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  const springy = { delay: () => ({ springify: () => undefined }) };
  return { __esModule: true, default: { View }, FadeInDown: springy };
});
jest.mock("@/components/ui/tappable", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable } = require("react-native");
  return { Tappable: Pressable };
});

const mockCourse = jest.fn();
const mockCourses = jest.fn();
jest.mock("@/lib/queries", () => ({
  useStudentCourse: (id: string | undefined) => mockCourse(id),
  useStudentCourses: () => mockCourses(),
}));

const PALETTE: Palette = { glow: "", haze: "", ink: "", inkSoft: "", strong: "" };

const LECTURE = {
  id: "m1",
  courseId: "c1",
  title: "Lecture 10.pdf",
  kind: "slides",
  sizeBytes: 1,
  restricted: false,
  helpLevel: "learning",
  status: "ready",
  progress: 100,
  stage: null,
  etaSeconds: null,
  error: null,
  label: "Lecture 10",
  summary: null,
  topics: ["integration by parts"],
  dateInFile: null,
  courseContent: true,
  thumbnailPath: null,
  filePath: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockCourse.mockReturnValue({ isPending: false, data: { course: {}, materials: [LECTURE] } });
  mockCourses.mockReturnValue({
    data: { upNext: null, courses: [{ id: "c1", currentAssignmentTitle: "Problem Set 4" }] },
  });
});

describe("Suggestions", () => {
  it("names the class's lecture, topic and assignment for a student, and sends one when tapped", async () => {
    const onPick = jest.fn();
    await render(<Suggestions student courseId="c1" palette={PALETTE} onPick={onPick} />);
    expect(screen.getByText("Explain the main idea from Lecture 10")).toBeTruthy();
    expect(screen.getByText("Help me understand integration by parts")).toBeTruthy();
    await fireEvent.press(screen.getByText("I'm stuck on Problem Set 4. Can you give me a hint?"));
    expect(onPick).toHaveBeenCalledWith("I'm stuck on Problem Set 4. Can you give me a hint?");
  });

  it("cuts a long question off on the card only, and sends all of it", async () => {
    const topics = ["Application Programming Interfaces (APIs) and the many ways to design them"];
    const materials = [{ ...LECTURE, topics }];
    mockCourse.mockReturnValue({ isPending: false, data: { course: {}, materials } });
    const onPick = jest.fn();
    await render(<Suggestions student courseId="c1" palette={PALETTE} onPick={onPick} />);
    const card = screen.getByText(/^Help me understand/);
    expect(card.props.numberOfLines).toBe(2);
    await fireEvent.press(card);
    expect(onPick).toHaveBeenCalledWith(`Help me understand ${topics[0]}`);
  });

  it("uses the assignment the chat was started from", async () => {
    await render(
      <Suggestions
        student
        courseId="c1"
        assignmentTitle="PS 5"
        palette={PALETTE}
        onPick={jest.fn()}
      />
    );
    expect(screen.getByText("I'm stuck on PS 5. Can you give me a hint?")).toBeTruthy();
  });

  it("waits for the class's files instead of showing questions that then change", async () => {
    mockCourse.mockReturnValue({ isPending: true, data: undefined });
    await render(<Suggestions student courseId="c1" palette={PALETTE} onPick={jest.fn()} />);
    expect(screen.queryByText(GENERIC_SUGGESTIONS[0])).toBeNull();
    expect(screen.queryByText("Explain the main idea from Lecture 10")).toBeNull();
  });

  it("shows general questions to anyone who isn't a student, without loading student data", async () => {
    await render(
      <Suggestions student={false} courseId="c1" palette={PALETTE} onPick={jest.fn()} />
    );
    for (const suggestion of GENERIC_SUGGESTIONS) expect(screen.getByText(suggestion)).toBeTruthy();
    expect(mockCourse).not.toHaveBeenCalled();
  });
});
