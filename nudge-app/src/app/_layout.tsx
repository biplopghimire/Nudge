import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { HeroUINativeProvider } from "heroui-native";
import { type ReactNode, useEffect, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";

import { loadAppearance, useAppearanceReady } from "@/lib/appearance";
import { AuthProvider, useAuth } from "@/lib/auth";
import { reportPress } from "@/lib/look-at";

import "../global.css";

SplashScreen.preventAutoHideAsync().catch(() => {});
// Light or dark as chosen in Profile, applied before anything shows.
loadAppearance();

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
      }),
  );

  return (
    <GestureHandlerRootView
      style={{ flex: 1 }}
      // Every touch bubbles up here without being taken, so the axolotl can glance at it.
      onTouchStart={(event) => reportPress(event.nativeEvent.pageX, event.nativeEvent.pageY)}
    >
      <QueryClientProvider client={queryClient}>
        <KeyboardProvider>
          <HeroUINativeProvider config={{ toast: { defaultProps: { placement: "top" } } }}>
            <AuthProvider>
              <Routes />
            </AuthProvider>
          </HeroUINativeProvider>
        </KeyboardProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

/** Each role only sees its own screens; signing in or out swaps them. */
function Routes(): ReactNode {
  const { status, user } = useAuth();
  const themed = useAppearanceReady();
  const loading = status === "loading" || !themed;

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync().catch(() => {});
  }, [loading]);

  if (loading) return null;
  const signedIn = status === "signedIn";

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" options={{ animation: "fade" }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && user?.role === "student"}>
        <Stack.Screen name="(student)" options={{ animation: "fade" }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && user?.role === "teacher"}>
        <Stack.Screen name="(teacher)" options={{ animation: "fade" }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="camera" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
      </Stack.Protected>
    </Stack>
  );
}
