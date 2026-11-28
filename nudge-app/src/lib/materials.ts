import type { MaterialKind, UploadFile } from "@api";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";

import type { AttachChoice, AttachOption } from "@/components/chat/attach-sheet";
import type { IconName } from "@/components/ui/icon";

export type PickedFile = UploadFile & { size: number; kind: MaterialKind; restricted: boolean };

// Practice exams, solutions included, are study material, so they're checked before solution keys.
const PRACTICE = /practice|sample[ _-]?(exam|midterm|final|quiz|test)|mock[ _-]?(exam|midterm|final)/i;
const SOLUTION = /solution|answer[ _-]?key|rubric/i;

function tagged(kind: MaterialKind) {
  return { kind, restricted: kind === "solution_key" };
}

/** Guess what a file is from its name, so teachers don't have to tag each one. */
export function guessKind(name: string, mime: string): { kind: MaterialKind; restricted: boolean } {
  if (PRACTICE.test(name)) return tagged("practice");
  if (SOLUTION.test(name)) return tagged("solution_key");
  if (/syllabus/i.test(name)) return tagged("syllabus");
  if (/\b(hw|homework|problem[ _-]?set|ps[ _-]?\d|lab|assignment)/i.test(name)) return tagged("homework");
  if (/lecture|slides?|deck/i.test(name)) return tagged("slides");
  if (mime.startsWith("image/")) return tagged("photo");
  return tagged("notes");
}

/** A file with a different kind; solution keys are hidden from students. */
export function withKind<T extends { kind: MaterialKind; restricted: boolean }>(file: T, kind: MaterialKind): T {
  return { ...file, ...tagged(kind) };
}

export const KIND_LABEL: Record<MaterialKind, string> = {
  slides: "Slides",
  notes: "Notes",
  homework: "Homework",
  practice: "Practice exam",
  syllabus: "Syllabus",
  solution_key: "Solution key",
  photo: "Photo",
  other: "Other",
};

/** What Nudge does with each kind, shown when a teacher picks one. */
export const KIND_DETAIL: Record<MaterialKind, string> = {
  syllabus: "Dates and policies, answered directly",
  slides: "Explained freely and linked",
  notes: "Explained freely and linked",
  practice: "Practice exams and their solutions, shared freely",
  homework: "Graded problems, hints only",
  solution_key: "Only used to check work, never shown",
  photo: "Explained freely and linked",
  other: "Explained freely and linked",
};

/** The kinds a teacher can pick, in the order they're listed. */
export const KIND_ORDER: MaterialKind[] = ["slides", "notes", "homework", "practice", "syllabus", "solution_key", "photo", "other"];

export const KIND_ICON: Record<MaterialKind, IconName> = {
  slides: "doc",
  notes: "doc",
  homework: "doc",
  practice: "doc",
  syllabus: "book",
  solution_key: "lock",
  photo: "photo",
  other: "file",
};

/** The "Add files" menu for course materials. */
export const MATERIAL_SOURCES: AttachOption[] = [
  { choice: "library", icon: "photo", title: "Photo library", detail: "Handouts, whiteboards, worked examples" },
  { choice: "camera", icon: "camera", title: "Camera", detail: "Snap a page or the board" },
  { choice: "files", icon: "file", title: "Files", detail: "PDFs and images" },
];

/** Course files from the Files app, the photo library or the camera (whiteboards, handouts). */
export async function pickMaterials(source: AttachChoice = "files"): Promise<PickedFile[]> {
  if (source === "files") {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/*"],
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (result.canceled) return [];
    return result.assets.map((asset) => {
      const type = asset.mimeType ?? "application/pdf";
      return { uri: asset.uri, name: asset.name, type, size: asset.size ?? 0, ...guessKind(asset.name, type) };
    });
  }

  if (source === "camera") {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) return [];
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.8 };
  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: true, selectionLimit: 20 });
  if (result.canceled) return [];
  const stamp = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return result.assets.map((asset, index) => {
    const type = asset.mimeType ?? "image/jpeg";
    // iOS appends the photo's ID: "Screenshot ... AM-70B62FA5-76AA-41FD-B35E-BB958B925F72.png"
    const picked = asset.fileName?.replace(/-[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}(?=\.\w+$)/i, "");
    const name = picked ?? `Photo ${stamp}${result.assets.length > 1 ? ` (${index + 1})` : ""}.jpg`;
    return { uri: asset.uri, name, type, size: asset.fileSize ?? 0, ...guessKind(name, type) };
  });
}
