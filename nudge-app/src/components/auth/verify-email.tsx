/**
 * The second step of signing up: enter the 6-digit code from the email.
 * The last digit sends the code; Resend unlocks once the wait is over.
 */
import { Button, Spinner } from "heroui-native";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { CodeInput, type CodeInputHandle } from "@/components/ui/code-input";
import { Tappable } from "@/components/ui/tappable";
import { ApiError } from "@/lib/api";
import { haptics } from "@/lib/haptics";

type Props = {
  email: string;
  /** Seconds until another code can be sent. */
  resendIn: number;
  onVerify: (code: string) => Promise<unknown>;
  /** Sends a new code and returns the seconds until the next one. */
  onResend: () => Promise<number>;
  onBack: () => void;
};

const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : "Something went wrong. Try again.";

export function VerifyEmail({ email, resendIn, onVerify, onResend, onBack }: Props) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"verify" | "resend" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wait, setWait] = useCountdown(resendIn);
  const input = useRef<CodeInputHandle>(null);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  useEffect(() => {
    const timer = setTimeout(() => input.current?.focus(), 450);
    return () => clearTimeout(timer);
  }, []);

  function fail(e: unknown) {
    haptics.error();
    setError(messageOf(e));
    shake.set(withSequence(...[-10, 10, -8, 8, -4, 0].map((x) => withTiming(x, { duration: 55 }))));
  }

  async function verify(value = code) {
    if (busy || value.length < 6) return;
    setBusy("verify");
    setError(null);
    setNotice(null);
    haptics.press();
    try {
      await onVerify(value);
    } catch (e) {
      fail(e);
      // Offline or a server problem: keep the code so they can just try again.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) setCode("");
      input.current?.focus();
    } finally {
      setBusy(null);
    }
  }

  async function resend() {
    if (busy || wait > 0) return;
    setBusy("resend");
    setError(null);
    setNotice(null);
    try {
      setWait(await onResend());
      setCode("");
      setNotice("We sent a new code. The old one no longer works.");
      input.current?.focus();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View>
      <Text className="text-[26px] font-bold tracking-tight text-foreground">Check your email</Text>
      <Text className="mt-2 text-[16px] leading-6 text-muted">
        Enter the 6-digit code we sent to{" "}
        <Text className="font-semibold text-foreground">{email}</Text>.
        {" It lasts 10 minutes. If you don't see it, check your spam folder."}
      </Text>

      <Animated.View style={shakeStyle} className="mt-8">
        <CodeInput
          ref={input}
          kind="digits"
          label="Email code"
          value={code}
          onChange={(value) => {
            setCode(value);
            if (value) setError(null);
          }}
          onComplete={verify}
          invalid={!!error}
        />
      </Animated.View>

      {error ? (
        <Animated.Text
          entering={FadeInDown}
          accessibilityRole="alert"
          className="mt-3 text-[14px] font-medium text-danger"
        >
          {error}
        </Animated.Text>
      ) : notice ? (
        <Text className="mt-3 text-[14px] font-medium text-muted">{notice}</Text>
      ) : null}

      <Button
        size="lg"
        className="mt-6 rounded-full"
        onPress={() => verify()}
        isDisabled={code.length < 6 || !!busy}
      >
        {busy === "verify" ? (
          <Spinner color="accent-foreground" />
        ) : (
          <Button.Label>Verify</Button.Label>
        )}
      </Button>

      <View className="mt-5 flex-row items-center justify-between">
        <Tappable onPress={onBack} accessibilityRole="button" className="py-2">
          <Text className="text-[15px] font-semibold text-muted">Back</Text>
        </Tappable>
        <Tappable
          onPress={resend}
          disabled={wait > 0 || !!busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: wait > 0 || !!busy }}
          className="py-2"
        >
          <Text
            className={`text-[15px] font-semibold ${wait > 0 || busy ? "text-muted" : "text-accent"}`}
          >
            {wait > 0 ? `Resend in ${wait}s` : "Resend"}
          </Text>
        </Tappable>
      </View>
    </View>
  );
}

/** Seconds left, counted from a finish time so it stays right after the app was in the background. */
function useCountdown(seconds: number): [number, (seconds: number) => void] {
  const [endsAt, setEndsAt] = useState(() => Date.now() + seconds * 1000);
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    const timer = setInterval(() => {
      const next = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setLeft(next);
      if (next === 0) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [endsAt]);

  function restart(next: number) {
    setEndsAt(Date.now() + next * 1000);
    setLeft(next);
  }
  return [left, restart];
}
