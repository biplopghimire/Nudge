/**
 * The course a chat is in, so anything inside it (code cards, the empty state, the glow) can take
 * on the course's colours without passing the code down through every message.
 */
import { createContext, useContext } from "react";

import { useCourseLook } from "@/components/ui/course-glass";

export const ChatCourse = createContext("");

export function useChatLook() {
  return useCourseLook(useContext(ChatCourse));
}
