/**
 * The course a chat is in, so anything inside it (the glow, the class pill, the
 * empty state) can take on the course's colours without passing the code down.
 */
import { createContext, useContext } from "react";
import { useColorScheme } from "react-native";

import { coursePalette } from "@/lib/course-look";

export const ChatCourse = createContext("");

/** The open chat's course colours, for the current light or dark mode. */
export function useChatLook() {
  const dark = useColorScheme() === "dark";
  return { dark, palette: coursePalette(useContext(ChatCourse), dark) };
}

/** A course's colours, for the current light or dark mode. */
export function useCoursePalette(code: string) {
  return coursePalette(code, useColorScheme() === "dark");
}
