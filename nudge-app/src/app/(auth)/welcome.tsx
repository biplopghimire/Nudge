import type { Role, User } from "@api";
import { router } from "expo-router";
import { Button, FieldError, Input, type InputRef, Label, Spinner, TextField, useToast } from "heroui-native";
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { VerifyEmail } from "@/components/auth/verify-email";
import { NudgeAvatar } from "@/components/brand/nudge-avatar";
import { Icon } from "@/components/ui/icon";
import { Segmented } from "@/components/ui/segmented";
import { Tappable } from "@/components/ui/tappable";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { haptics } from "@/lib/haptics";
import { enterUp, layoutSpring } from "@/lib/motion";
import { type AuthFields, type AuthMode, MIN_PASSWORD, validateAuth } from "@/lib/validation";

type Mode = AuthMode;

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const { signIn, signUp, verifyEmail } = useAuth();
  const { toast } = useToast();
  const [mode, setMode] = useState<Mode>("signIn");
  const [role, setRole] = useState<Role>("student");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  // Set once a code has been emailed: the form gives way to entering it.
  const [codeSent, setCodeSent] = useState<{ email: string; resendInSeconds: number } | null>(null);
  // A field shows its error once the person has left it, or after they try to submit.
  const [touched, setTouched] = useState<Partial<Record<keyof AuthFields, boolean>>>({});
  const [attempted, setAttempted] = useState(false);
  // Return on one field moves to the next, so nobody has to tap down the form.
  const emailRef = useRef<InputRef>(null);
  const passwordRef = useRef<InputRef>(null);

  const errors = validateAuth(mode, { name, email, password }, role);
  const errorFor = (field: keyof AuthFields) => (attempted || touched[field] ? errors[field] : undefined);
  const touch = (field: keyof AuthFields) => () => setTouched((t) => ({ ...t, [field]: true }));

  function changeMode(next: Mode) {
    setMode(next);
    setTouched({});
    setAttempted(false);
  }

  function enter(user: User) {
    haptics.success();
    router.replace(user.role === "teacher" ? "/courses" : "/home");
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
      if (mode === "signUp") setCodeSent(await signUp(name, email, password, role));
      else enter(await signIn(email, password));
    } catch (error) {
      // They signed up but never entered the code, so pick up from there.
      if (error instanceof ApiError && error.code === "email_not_verified") {
        setCodeSent({ email: email.trim().toLowerCase(), resendInSeconds: 0 });
        return;
      }
      haptics.error();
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
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24 }}
      contentContainerClassName="px-6"
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
    >
      <Animated.View entering={enterUp()} className="items-center">
        {/* Just the axolotl, no tile behind it. */}
        <NudgeAvatar size={120} />
        <Text className="mt-1 text-[34px] font-bold tracking-tight text-foreground">Nudge</Text>
        <Text className="mt-2 text-center text-[16px] leading-6 text-muted">
          Help from your own course materials,{"\n"}not the whole internet.
        </Text>
      </Animated.View>

      {codeSent ? (
        <Animated.View entering={enterUp()} className="mt-10">
          <VerifyEmail
            email={codeSent.email}
            resendIn={codeSent.resendInSeconds}
            onVerify={async (code) => enter(await verifyEmail(codeSent.email, password, code))}
            onResend={async () => (await api.resendCode(codeSent.email, password)).resendInSeconds}
            onBack={() => setCodeSent(null)}
          />
        </Animated.View>
      ) : (
        <>
          <Animated.View entering={enterUp(120)} className="mt-10">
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
                    onChangeText={setName}
                    onBlur={touch("name")}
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
                  onChangeText={setEmail}
                  onBlur={touch("email")}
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
                  onBlur={touch("password")}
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
        </>
      )}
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
