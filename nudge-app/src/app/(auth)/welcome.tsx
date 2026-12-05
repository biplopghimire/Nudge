import type { Role } from "@api";
import { router } from "expo-router";
import { Button, FieldError, Input, type InputRef, Label, Spinner, TextField, useToast } from "heroui-native";
import { memo, type RefObject, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { AvatarAccessory, AvatarState } from "@/components/brand/nudge-avatar";
import { PetAxolotl, useAxolotlLook } from "@/components/brand/pet-axolotl";
import { Icon } from "@/components/ui/icon";
import { Segmented } from "@/components/ui/segmented";
import { Tappable } from "@/components/ui/tappable";
import { ApiError } from "@/lib/api";
import { accessoryFor } from "@/lib/axolotl-mood";
import { useAuth } from "@/lib/auth";
import { haptics } from "@/lib/haptics";
import { enterUp, layoutSpring } from "@/lib/motion";
import { type AuthFields, type AuthMode, MIN_PASSWORD, validateAuth } from "@/lib/validation";

type Mode = AuthMode;
type Field = "name" | "email" | "password";

/** Its size, and the mint tile it sits on (the app icon's). */
const MASCOT = 196;
const TILE = 228;

/** How long the axolotl's reaction to a sign-in result lasts. */
const MOMENT_MS = 1600;
/** Long enough for its hop to land before Home takes over. */
const HOP_MS = 360;
/** About how many characters fill the field, for its eyes reading along. */
const FIELD_CHARS = 26;

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const { signIn, signUp } = useAuth();
  const { toast } = useToast();
  const [mode, setMode] = useState<Mode>("signIn");
  const [role, setRole] = useState<Role>("student");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  // A field shows its error once the person has left it, or after they try to submit.
  const [touched, setTouched] = useState<Partial<Record<keyof AuthFields, boolean>>>({});
  const [attempted, setAttempted] = useState(false);
  // Return on one field moves to the next, so nobody has to tap down the form.
  const emailRef = useRef<InputRef>(null);
  const passwordRef = useRef<InputRef>(null);

  // The axolotl watches the form: it reads along as a name or email is typed, shuts its
  // eyes for the password, thinks while signing in, hops when it works and startles when it doesn't.
  const gazeRef = useRef<Gaze | null>(null);
  const [focus, setFocus] = useState<Field | null>(null);
  const [moment, setMoment] = useState<AvatarState | null>(null);
  const momentTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(momentTimer.current), []);
  function react(next: AvatarState) {
    clearTimeout(momentTimer.current);
    setMoment(next);
    momentTimer.current = setTimeout(() => setMoment(null), MOMENT_MS);
  }
  // Down at the field, left to right as the text grows. Called from the field's own handlers,
  // not an effect, so typing never re-renders the axolotl.
  const readAlong = (text: string) =>
    gazeRef.current?.hold(-0.7 + Math.min(1, text.length / FIELD_CHARS) * 1.4, 0.9);
  function focusOn(field: Field, text?: string) {
    setFocus(field);
    if (text === undefined) gazeRef.current?.release();
    else readAlong(text);
  }
  const avatarState: AvatarState = busy
    ? "thinking"
    : (moment ?? (focus === "password" ? "shy" : "idle"));
  const blur = (field: Field) => () => {
    setTouched((t) => ({ ...t, [field]: true }));
    setFocus((current) => (current === field ? null : current));
    gazeRef.current?.release();
  };

  const errors = validateAuth(mode, { name, email, password });
  const errorFor = (field: keyof AuthFields) => (attempted || touched[field] ? errors[field] : undefined);

  function changeMode(next: Mode) {
    setMode(next);
    if (next === "signUp") react("happy");
    setTouched({});
    setAttempted(false);
  }

  async function submit() {
    if (busy) return;
    if (Object.keys(errors).length > 0) {
      setAttempted(true);
      haptics.error();
      return;
    }
    setBusy(true);
    haptics.press();
    try {
      const user = mode === "signIn" ? await signIn(email, password) : await signUp(name, email, password, role);
      haptics.success();
      setBusy(false);
      react("happy");
      momentTimer.current = setTimeout(
        () => router.replace(user.role === "teacher" ? "/courses" : "/home"),
        HOP_MS
      );
    } catch (error) {
      haptics.error();
      react("alert");
      toast.show({
        variant: "danger",
        label: mode === "signIn" ? "Couldn't sign in" : "Couldn't create your account",
        description: error instanceof ApiError ? error.message : "Something went wrong. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}
      contentContainerClassName="px-6"
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
    >
      <Animated.View entering={enterUp()} className="items-center">
        <Mascot
          state={avatarState}
          accessory={accessoryFor(new Date())}
          gazeRef={gazeRef}
        />
        <Text className="mt-4 text-[24px] font-bold tracking-tight text-foreground">Nudge</Text>
        <Text className="mt-1 text-center text-[15px] text-muted">
          Help from your course, not the internet.
        </Text>
      </Animated.View>

      <Animated.View entering={enterUp(120)} className="mt-6">
        <Segmented
          value={mode}
          onChange={changeMode}
          options={[
            { value: "signIn", label: "Sign in" },
            { value: "signUp", label: "Create account" },
          ]}
        />
      </Animated.View>

      <Animated.View layout={layoutSpring} className="mt-6 gap-4">
        {mode === "signUp" ? (
          <Animated.View entering={enterUp()} layout={layoutSpring} className="gap-4">
            <View className="flex-row gap-3">
              <RoleCard role="student" selected={role === "student"} onPress={() => setRole("student")} />
              <RoleCard role="teacher" selected={role === "teacher"} onPress={() => setRole("teacher")} />
            </View>
            <TextField isInvalid={!!errorFor("name")}>
              <Label>Name</Label>
              <Input
                value={name}
                onChangeText={(text) => {
                  setName(text);
                  readAlong(text);
                }}
                onFocus={() => focusOn("name", name)}
                onBlur={blur("name")}
                placeholder="Sam Lee"
                autoComplete="name"
                textContentType="name"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => emailRef.current?.focus()}
              />
              <FieldError>{errorFor("name")}</FieldError>
            </TextField>
          </Animated.View>
        ) : null}

        <Animated.View layout={layoutSpring}>
          <TextField isInvalid={!!errorFor("email")}>
            <Label>Email</Label>
            <Input
              ref={emailRef}
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                readAlong(text);
              }}
              onFocus={() => focusOn("email", email)}
              onBlur={blur("email")}
              placeholder="you@andrew.cmu.edu"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <FieldError>{errorFor("email")}</FieldError>
          </TextField>
        </Animated.View>

        <Animated.View layout={layoutSpring}>
          <TextField isInvalid={!!errorFor("password")}>
            <Label>Password</Label>
            <Input
              ref={passwordRef}
              value={password}
              onChangeText={setPassword}
              onFocus={() => focusOn("password")}
              onBlur={blur("password")}
              placeholder={mode === "signUp" ? `At least ${MIN_PASSWORD} characters` : "Your password"}
              secureTextEntry
              autoComplete={mode === "signUp" ? "new-password" : "current-password"}
              textContentType={mode === "signUp" ? "newPassword" : "password"}
              returnKeyType="go"
              onSubmitEditing={submit}
            />
            <FieldError>{errorFor("password")}</FieldError>
          </TextField>
        </Animated.View>

        <Animated.View layout={layoutSpring} className="mt-2">
          <Button size="lg" className="rounded-full" onPress={submit} isDisabled={busy}>
            {busy ? <Spinner color="accent-foreground" /> : <Button.Label>{mode === "signIn" ? "Sign in" : "Create account"}</Button.Label>}
          </Button>
        </Animated.View>
      </Animated.View>
    </KeyboardAwareScrollView>
  );
}

function RoleCard({ role, selected, onPress }: { role: Role; selected: boolean; onPress: () => void }) {
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      className={`flex-1 rounded-2xl border-2 p-4 ${selected ? "border-accent bg-mint-soft" : "border-transparent bg-surface-secondary"}`}
      style={{ borderCurve: "continuous" }}
    >
      <Icon name={role === "student" ? "book" : "courses"} size={20} color={selected ? "accent" : "muted"} />
      <Text className="mt-3 text-[16px] font-semibold text-foreground">{role === "student" ? "Student" : "Teacher"}</Text>
      <Text className="mt-0.5 text-[12px] text-muted">{role === "student" ? "Ask about your courses" : "Set up your course"}</Text>
    </Tappable>
  );
}

type Gaze = { hold: (x: number, y: number) => void; release: () => void };

/**
 * The axolotl above the form. Memoized and steered through `gazeRef`, so typing in a field
 * (which re-renders the form on every key) never re-renders it; only a change of state does.
 */
const Mascot = memo(function Mascot({
  state,
  accessory,
  gazeRef,
}: {
  state: AvatarState;
  accessory: AvatarAccessory | null;
  gazeRef: RefObject<Gaze | null>;
}) {
  const { look, handlers, anchor, hold, release } = useAxolotlLook();
  useEffect(() => {
    gazeRef.current = { hold, release };
  });
  return (
    <View
      {...handlers}
      className="items-center justify-center bg-mint-soft"
      style={{ width: TILE, height: TILE, borderRadius: TILE * 0.28, borderCurve: "continuous" }}
    >
      <PetAxolotl size={MASCOT} state={state} accessory={accessory} look={look} anchor={anchor} />
    </View>
  );
});
