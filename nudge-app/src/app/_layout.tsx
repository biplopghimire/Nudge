import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, Stack, type Theme, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { HeroUINativeProvider } from "heroui-native";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useCSSVariable } from "uniwind";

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
      })
  );

  const navigationTheme = useNavigationTheme();

  return (
    <GestureHandlerRootView
      // Painted behind every screen, so a fade between tabs never shows white in dark mode.
      style={{ flex: 1, backgroundColor: navigationTheme.colors.background }}
      // Every touch bubbles up here without being taken, so the axolotl can glance at it.
      onTouchStart={(event) => reportPress(event.nativeEvent.pageX, event.nativeEvent.pageY)}
    >
      <QueryClientProvider client={queryClient}>
        <KeyboardProvider>
          <HeroUINativeProvider config={{ toast: { defaultProps: { placement: "top" } } }}>
            <AuthProvider>
              <ThemeProvider value={navigationTheme}>
                <Routes />
              </ThemeProvider>
            </AuthProvider>
          </HeroUINativeProvider>
        </KeyboardProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

/**
 * React Navigation's colours, taken from the app's own light or dark palette. Without it
 * navigation paints its stock light grey behind screens, which flashes during tab fades.
 */
function useNavigationTheme(): Theme {
  const dark = useColorScheme() === "dark";
  const background = String(useCSSVariable("--background") ?? "");
  const foreground = String(useCSSVariable("--foreground") ?? "");
  const surface = String(useCSSVariable("--surface") ?? "");
  const accent = String(useCSSVariable("--accent") ?? "");
  const border = String(useCSSVariable("--border") ?? "");
  const danger = String(useCSSVariable("--danger") ?? "");

  return useMemo(() => {
    const base = dark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: background || base.colors.background,
        card: surface || base.colors.card,
        text: foreground || base.colors.text,
        primary: accent || base.colors.primary,
        border: border || base.colors.border,
        notification: danger || base.colors.notification,
      },
    };
  }, [dark, background, foreground, surface, accent, border, danger]);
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
        <Stack.Screen
          name="camera"
          options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }}
        />
      </Stack.Protected>
    </Stack>
  );
}
