import type { Material, UpdateMaterialRequest } from "@api";
import { Button, FieldError, Input, Label, Spinner, TextField } from "heroui-native";
import { useState } from "react";
import { Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import {
  changesFrom,
  type DescriptionDraft,
  draftOf,
  fileDate,
  isDescribed,
  LIMITS,
} from "@/lib/material-description";

/**
 * "What Nudge knows" in a file's sheet: the label, date, summary and topics Nudge wrote after
 * reading the file, which it uses to find the file when students ask about "lecture 10" or
 * "yesterday's lecture". The teacher can correct them, or have Nudge write them again.
 */
export function MaterialDescription({
  material,
  editing,
  onEditingChange,
  onSave,
  onRewrite,
  saving = false,
  rewriting = false,
}: {
  material: Material;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  onSave: (changes: UpdateMaterialRequest) => Promise<unknown>;
  onRewrite: () => void;
  saving?: boolean;
  rewriting?: boolean;
}) {
  const [draft, setDraft] = useState<DescriptionDraft>(() => draftOf(material));
  const [error, setError] = useState<string | null>(null);

  // Start from the saved values each time editing opens.
  const startEditing = () => {
    setDraft(draftOf(material));
    setError(null);
    onEditingChange(true);
  };

  const set = (field: keyof DescriptionDraft) => (value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    if (field === "date") setError(null);
  };

  const save = async () => {
    const result = changesFrom(material, draft);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    if (Object.keys(result.changes).length) {
      try {
        await onSave(result.changes);
      } catch {
        return; // the hook shows what went wrong; keep the form open
      }
    }
    onEditingChange(false);
  };

  if (editing) {
    return (
      <View className="gap-3">
        <Text className="text-[13px] font-medium text-muted">What Nudge knows</Text>
        <TextField>
          <Label>What it calls itself</Label>
          <Input
            value={draft.label}
            onChangeText={set("label")}
            placeholder="Lecture 10"
            maxLength={LIMITS.label}
            autoCapitalize="words"
          />
        </TextField>
        <TextField isInvalid={!!error}>
          <Label>Date it was taught or is due</Label>
          <Input
            value={draft.date}
            onChangeText={set("date")}
            placeholder="Nov 4"
            autoCorrect={false}
          />
          {error ? <FieldError>{error}</FieldError> : null}
        </TextField>
        <TextField>
          <Label>What it covers</Label>
          <Input
            value={draft.summary}
            onChangeText={set("summary")}
            placeholder="Slides on augmented BSTs and range queries."
            multiline
            maxLength={LIMITS.summary}
          />
        </TextField>
        <TextField>
          <Label>Topics, separated by commas</Label>
          <Input
            value={draft.topics}
            onChangeText={set("topics")}
            placeholder="Reduced values, range queries"
            multiline
          />
        </TextField>
        <View className="flex-row gap-2">
          <Button
            variant="secondary"
            className="flex-1 rounded-full"
            onPress={() => onEditingChange(false)}
            isDisabled={saving}
          >
            <Button.Label>Cancel</Button.Label>
          </Button>
          <Button className="flex-1 rounded-full" onPress={save} isDisabled={saving}>
            {saving ? (
              <Spinner size="sm" color="accent-foreground" />
            ) : (
              <Button.Label>Save</Button.Label>
            )}
          </Button>
        </View>
      </View>
    );
  }

  const described = isDescribed(material);
  const heading = [material.label, fileDate(material.dateInFile)].filter(Boolean).join(" · ");
  return (
    <View className="gap-2.5">
      <View className="flex-row items-center justify-between">
        <Text className="text-[13px] font-medium text-muted">What Nudge knows</Text>
        <Tappable
          onPress={startEditing}
          disabled={rewriting}
          haptic="tap"
          className="flex-row items-center gap-1"
          accessibilityRole="button"
          accessibilityLabel={described ? "Edit what Nudge knows" : "Describe it yourself"}
        >
          <Icon name="compose" size={12} color="accent" />
          <Text className="text-[14px] font-semibold text-accent">
            {described ? "Edit" : "Write it"}
          </Text>
        </Tappable>
      </View>

      {described ? (
        <View className="gap-2 rounded-2xl bg-surface-secondary px-4 py-3">
          {heading ? (
            <Text className="text-[15px] font-semibold text-foreground">{heading}</Text>
          ) : null}
          {material.summary ? (
            <Text className="text-[14px] leading-[20px] text-foreground">{material.summary}</Text>
          ) : null}
          {material.topics.length ? (
            <View className="flex-row flex-wrap gap-1.5">
              {material.topics.map((topic) => (
                <View key={topic} className="rounded-full bg-background px-2.5 py-1">
                  <Text className="text-[12px] text-foreground">{topic}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : (
        <View className="rounded-2xl bg-surface-secondary px-4 py-3">
          <Text className="text-[14px] leading-[20px] text-muted">
            {"Nudge hasn't described this file yet. A name and a few topics help it find the file " +
              "when students ask about it."}
          </Text>
        </View>
      )}

      <Tappable
        onPress={onRewrite}
        disabled={rewriting}
        haptic="press"
        className="flex-row items-center gap-1.5 self-start"
        accessibilityRole="button"
      >
        {rewriting ? <Spinner size="sm" /> : <Icon name="retry" size={12} color="accent" />}
        <Text className="text-[14px] font-semibold text-accent">
          {rewriting
            ? "Nudge is reading it…"
            : described
              ? "Have Nudge write it again"
              : "Have Nudge describe it"}
        </Text>
      </Tappable>
    </View>
  );
}
