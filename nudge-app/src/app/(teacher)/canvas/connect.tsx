import { useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { Image, type ImageSource } from "expo-image";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Button, Input, Spinner, TextField, useToast } from "heroui-native";
import { useState } from "react";
import { Alert, Modal, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, {
  FadeIn,
  FadeInLeft,
  FadeInRight,
  LinearTransition,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CanvasTile } from "@/components/brand/canvas-logo";
import { Icon, type IconName } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/screen";
import { Tappable } from "@/components/ui/tappable";
import { api, ApiError } from "@/lib/api";
import {
  canvasConnectResume,
  canvasHost,
  canvasSettingsUrl,
  looksLikeCanvasToken,
} from "@/lib/canvas-connect";
import { haptics } from "@/lib/haptics";
import { keys, useCanvasConnection } from "@/lib/queries";

type Shot = { source: ImageSource; ratio: number; alt: string };

type Step = {
  title: string;
  body: string; // **bold** for what to tap
  shot?: Shot;
  tip?: { icon: IconName; text: string };
};

/** The four things to do in Canvas, with screenshots. Nudge's own steps (welcome, paste) wrap them. */
const CANVAS_STEPS: Step[] = [
  {
    title: "Open your Canvas settings",
    body: "In Canvas, tap **Account** in the left sidebar, then **Settings**. Or use the button below to jump straight there.",
    shot: {
      source: require("../../../../assets/images/canvas/step-1-settings.png"),
      ratio: 720 / 585,
      alt: "Canvas Account menu with Settings highlighted",
    },
  },
  {
    title: "Tap “+ New Access Token”",
    body: "Scroll down to **Approved Integrations**. The button is at the bottom of that list.",
    shot: {
      source: require("../../../../assets/images/canvas/step-2-integrations.png"),
      ratio: 900 / 613,
      alt: "Approved Integrations list with the New Access Token button highlighted",
    },
  },
  {
    title: "Fill it in and generate",
    body: "Purpose: type **Nudge**. Expiration: pick the **last day of the semester** and any time. Then tap **Generate Token**.",
    shot: {
      source: require("../../../../assets/images/canvas/step-3-new-token.png"),
      ratio: 900 / 562,
      alt: "New Access Token form with Purpose, Expiration and Generate Token highlighted",
    },
    tip: {
      icon: "calendar",
      text: "Canvas allows up to 90 days. When it runs out, Nudge asks you to connect again.",
    },
  },
  {
    title: "Copy the token",
    body: "Copy the long code next to **Token**. It starts with numbers and a **~**.",
    shot: {
      source: require("../../../../assets/images/canvas/step-4-copy-token.png"),
      ratio: 900 / 730,
      alt: "Access Token Details with the token row highlighted (blacked out here)",
    },
    tip: {
      icon: "warning",
      text: "Canvas shows it only once. If you close the window first, just make a new one.",
    },
  },
];

const TOTAL = CANVAS_STEPS.length + 2; // welcome + 4 Canvas steps + paste
const PASTE = TOTAL - 1;

/** Step-by-step guide to making a Canvas access token, then the form to connect it. */
export default function ConnectCanvas() {
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const { toast } = useToast();
  const current = useCanvasConnection().data?.connection;

  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [typedAddress, setAddress] = useState<string | null>(null);
  const [editingAddress, setEditingAddress] = useState(false);
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [zoomed, setZoomed] = useState<Shot | null>(null);

  const address =
    typedAddress ?? (current?.canvasUrl ? canvasHost(current.canvasUrl) : "canvas.cmu.edu");
  const tokenLooksRight = looksLikeCanvasToken(token);
  const tokenHint =
    token && !tokenLooksRight
      ? "That doesn't look like a whole token. Copy all of it again."
      : null;

  function go(next: number) {
    haptics.tap();
    setDirection(next > step ? 1 : -1);
    setStep(Math.max(0, Math.min(PASTE, next)));
  }

  async function openCanvas() {
    haptics.tap();
    await WebBrowser.openBrowserAsync(canvasSettingsUrl(address), {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    });
  }

  async function paste() {
    const text = (await Clipboard.getStringAsync()).trim();
    if (text) {
      haptics.tap();
      setToken(text);
    }
  }

  async function connect() {
    if (!token.trim() || saving) return;
    haptics.press();
    setSaving(true);
    try {
      const { connection: saved } = await api.connectCanvas({
        canvasUrl: address.trim(),
        token: token.trim(),
      });
      client.setQueryData(keys.canvasConnection, { connection: saved });
      client.invalidateQueries({ queryKey: keys.canvasCourses });
      canvasConnectResume.connected();
      haptics.success();
      toast.show({
        variant: "success",
        label: "Canvas connected",
        description: saved.userName ? `Signed in as ${saved.userName}` : undefined,
      });
      router.back();
    } catch (error) {
      haptics.error();
      setSaving(false);
      toast.show({
        variant: "danger",
        label: "Couldn't connect Canvas",
        description:
          error instanceof ApiError && error.status === 404
            ? "This Nudge server doesn't support Canvas yet. Update the backend, then try again."
            : error instanceof ApiError
              ? error.message
              : "Check your connection and try again.",
      });
    }
  }

  function disconnect() {
    Alert.alert(
      "Disconnect Canvas?",
      "Imported files stay in your courses, but they stop syncing with Canvas.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Disconnect",
          style: "destructive",
          onPress: async () => {
            const { connection: cleared } = await api.disconnectCanvas();
            client.setQueryData(keys.canvasConnection, { connection: cleared });
            client.removeQueries({ queryKey: keys.canvasCourses });
            haptics.success();
          },
        },
      ]
    );
  }

  const entering = (direction === 1 ? FadeInRight : FadeInLeft).duration(220);
  const canvasStep = step >= 1 && step <= CANVAS_STEPS.length ? CANVAS_STEPS[step - 1] : null;

  return (
    <View className="flex-1 bg-background">
      {/* Header: close, progress */}
      <View className="flex-row items-center gap-3 px-5 pb-3" style={{ paddingTop: 16 }}>
        <IconButton icon="close" label="Close" onPress={() => router.back()} />
        <View className="flex-1 flex-row gap-1.5">
          {Array.from({ length: TOTAL }, (_, i) => (
            <Animated.View
              key={i}
              layout={LinearTransition}
              className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-accent" : "bg-surface-secondary"}`}
            />
          ))}
        </View>
        <Text className="w-[52px] text-right text-[13px] font-medium text-muted">
          {step === 0 ? "" : `${step} of ${TOTAL - 1}`}
        </Text>
      </View>

      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 120 }}
        contentContainerClassName="px-5"
        bottomOffset={130}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View key={step} entering={entering}>
          {step === 0 ? (
            <Welcome
              address={address}
              editingAddress={editingAddress}
              onEditAddress={() => setEditingAddress(true)}
              onAddress={setAddress}
              connected={
                current?.connected
                  ? { name: current.userName, host: canvasHost(current.canvasUrl ?? "") }
                  : null
              }
              onDisconnect={disconnect}
            />
          ) : canvasStep ? (
            <>
              <Text className="text-[13px] font-semibold uppercase tracking-wider text-accent">{`In Canvas · Step ${step}`}</Text>
              <Text className="mt-1.5 text-[26px] font-bold leading-8 tracking-tight text-foreground">
                {canvasStep.title}
              </Text>
              <Rich text={canvasStep.body} className="mt-2 text-[16px] leading-6 text-muted" />

              {canvasStep.shot ? (
                <Pressable
                  onPress={() => setZoomed(canvasStep.shot!)}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={`${canvasStep.shot.alt}. Tap to enlarge`}
                  className="mt-5 overflow-hidden rounded-2xl border border-separator bg-surface"
                  style={{
                    shadowColor: "#000",
                    shadowOpacity: 0.08,
                    shadowRadius: 16,
                    shadowOffset: { width: 0, height: 6 },
                  }}
                >
                  <Image
                    source={canvasStep.shot.source}
                    style={{ width: "100%", aspectRatio: canvasStep.shot.ratio }}
                    contentFit="cover"
                  />
                  <View className="absolute left-2.5 top-2.5 h-7 w-7 items-center justify-center rounded-full bg-black/55">
                    <Icon name="search" size={11} color="#ffffff" />
                  </View>
                </Pressable>
              ) : null}

              {canvasStep.tip ? (
                <View className="mt-4 flex-row gap-2.5 rounded-2xl bg-mint-soft px-4 py-3.5">
                  <Icon name={canvasStep.tip.icon} size={14} color="mint-foreground" />
                  <Text className="flex-1 text-[14px] leading-5 text-mint-foreground">
                    {canvasStep.tip.text}
                  </Text>
                </View>
              ) : null}

              {step === 1 ? (
                <Tappable
                  onPress={openCanvas}
                  className="mt-4 flex-row items-center justify-center gap-2 rounded-full border border-separator bg-surface py-3.5"
                  accessibilityRole="link"
                >
                  <Icon name="share" size={13} color="accent" />
                  <Text className="text-[15px] font-semibold text-accent">{`Open ${address} settings`}</Text>
                </Tappable>
              ) : null}
            </>
          ) : (
            <>
              <Text className="text-[13px] font-semibold uppercase tracking-wider text-accent">
                Last step
              </Text>
              <Text className="mt-1.5 text-[26px] font-bold leading-8 tracking-tight text-foreground">
                Paste your token
              </Text>
              <Text className="mt-2 text-[16px] leading-6 text-muted">
                Nudge checks it with Canvas, then stores it encrypted. You won’t see it again.
              </Text>

              <Tappable
                onPress={paste}
                className="mt-6 flex-row items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-accent/40 bg-mint-soft py-5"
                accessibilityRole="button"
              >
                <Icon name="clipboard" size={16} color="mint-foreground" />
                <Text className="text-[16px] font-semibold text-mint-foreground">
                  Paste from clipboard
                </Text>
              </Tappable>

              <Text className="mb-2 mt-5 text-[13px] font-medium text-muted">Or type it</Text>
              <TextField isInvalid={!!tokenHint}>
                <Input
                  value={token}
                  onChangeText={setToken}
                  placeholder="1234~…"
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  textContentType="none"
                />
              </TextField>
              {tokenHint ? (
                <Text className="mt-1.5 text-[13px] text-danger">{tokenHint}</Text>
              ) : tokenLooksRight ? (
                <Animated.View entering={FadeIn} className="mt-2 flex-row items-center gap-1.5">
                  <Icon name="checkCircle" size={13} color="success" />
                  <Text className="text-[13px] font-medium text-success">
                    Looks like a Canvas token
                  </Text>
                </Animated.View>
              ) : null}

              <View className="mt-6 flex-row gap-2.5 rounded-2xl bg-surface-secondary px-4 py-3.5">
                <Icon name="lock" size={14} color="muted" />
                <Text className="flex-1 text-[13px] leading-[18px] text-muted">
                  Nudge only reads your courses, files and deadlines. It never posts, grades or
                  changes anything in Canvas. Disconnect here, or delete the token in Canvas, any
                  time.
                </Text>
              </View>
            </>
          )}
        </Animated.View>
      </KeyboardAwareScrollView>

      {/* Footer: back, next / connect */}
      <View
        className="absolute inset-x-0 bottom-0 flex-row gap-3 border-t border-separator bg-background px-5 pt-3"
        style={{ paddingBottom: insets.bottom + 12 }}
      >
        {step > 0 ? (
          <Button
            size="lg"
            variant="secondary"
            className="rounded-full px-6"
            onPress={() => go(step - 1)}
            isDisabled={saving}
          >
            <Button.Label>Back</Button.Label>
          </Button>
        ) : null}
        <View className="flex-1">
          {step < PASTE ? (
            <Button size="lg" className="rounded-full" onPress={() => go(step + 1)}>
              <Button.Label>
                {step === 0
                  ? current?.connected
                    ? "Use a new token"
                    : "Let’s go"
                  : step === PASTE - 1
                    ? "I copied it"
                    : "Next"}
              </Button.Label>
            </Button>
          ) : (
            <Button
              size="lg"
              className="rounded-full"
              onPress={connect}
              isDisabled={!token.trim() || saving}
            >
              {saving ? (
                <View className="flex-row items-center gap-2">
                  <Spinner size="sm" color="accent-foreground" />
                  <Button.Label>Checking with Canvas…</Button.Label>
                </View>
              ) : (
                <Button.Label>Connect Canvas</Button.Label>
              )}
            </Button>
          )}
        </View>
      </View>

      <Modal
        visible={!!zoomed}
        transparent
        animationType="fade"
        onRequestClose={() => setZoomed(null)}
      >
        <Pressable
          className="flex-1 items-center justify-center bg-black/90 px-3"
          onPress={() => setZoomed(null)}
          accessibilityLabel="Close the enlarged screenshot"
        >
          {zoomed ? (
            <Image
              source={zoomed.source}
              style={{ width: "100%", aspectRatio: zoomed.ratio, borderRadius: 12 }}
              contentFit="contain"
              accessibilityLabel={zoomed.alt}
            />
          ) : null}
          <Text className="mt-4 text-[13px] text-white/70">Tap anywhere to close</Text>
        </Pressable>
      </Modal>
    </View>
  );
}

function Welcome({
  address,
  editingAddress,
  onEditAddress,
  onAddress,
  connected,
  onDisconnect,
}: {
  address: string;
  editingAddress: boolean;
  onEditAddress: () => void;
  onAddress: (value: string) => void;
  connected: { name: string | null; host: string } | null;
  onDisconnect: () => void;
}) {
  const gets: { icon: IconName; title: string; detail: string }[] = [
    { icon: "book", title: "Your syllabus", detail: "So Nudge knows the policies and schedule" },
    { icon: "doc", title: "Slides, notes and homework", detail: "You pick which files" },
    { icon: "calendar", title: "Deadlines", detail: "For students’ Up next and reminders" },
  ];
  return (
    <View>
      <View className="items-center pt-4">
        <CanvasTile size={76} radius={24} />
        <Text className="mt-5 text-center text-[30px] font-bold tracking-tight text-foreground">
          Connect Canvas
        </Text>
        <Text className="mt-2 text-center text-[16px] leading-6 text-muted">
          Bring your course into Nudge in a few taps, and keep it in sync as you add things in
          Canvas.
        </Text>
      </View>

      {connected ? (
        <View className="mt-6 flex-row items-center gap-3 rounded-2xl bg-mint-soft px-4 py-3.5">
          <Icon name="checkCircle" size={20} color="mint-foreground" />
          <View className="flex-1">
            <Text className="text-[15px] font-semibold text-mint-foreground">
              {`Connected${connected.name ? ` as ${connected.name}` : ""}`}
            </Text>
            <Text className="text-[13px] text-mint-foreground">{connected.host}</Text>
          </View>
          <Tappable onPress={onDisconnect} accessibilityRole="button" hitSlop={8}>
            <Text className="text-[14px] font-semibold text-danger">Disconnect</Text>
          </Tappable>
        </View>
      ) : null}

      <View className="mt-6 overflow-hidden rounded-2xl border border-separator bg-surface">
        {gets.map((item, index) => (
          <View
            key={item.title}
            className={`flex-row items-center gap-3 px-4 py-3.5 ${index < gets.length - 1 ? "border-b border-separator" : ""}`}
          >
            <View className="h-9 w-9 items-center justify-center rounded-xl bg-mint-soft">
              <Icon name={item.icon} size={15} color="mint-foreground" />
            </View>
            <View className="flex-1">
              <Text className="text-[15px] font-semibold text-foreground">{item.title}</Text>
              <Text className="text-[13px] text-muted">{item.detail}</Text>
            </View>
          </View>
        ))}
      </View>

      <View className="mt-5 flex-row items-center gap-2 px-1">
        <Icon name="sparkles" size={12} color="muted" />
        <Text className="flex-1 text-[13px] text-muted">
          {connected
            ? "Made a new token? Walk through again to swap it in."
            : "Takes about 2 minutes, once. We’ll show you exactly where to tap."}
        </Text>
      </View>

      <View className="mt-6">
        <Text className="mb-2 text-[13px] font-medium text-muted">Your school’s Canvas</Text>
        {editingAddress ? (
          <TextField>
            <Input
              value={address}
              onChangeText={onAddress}
              placeholder="canvas.cmu.edu"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              autoFocus
            />
          </TextField>
        ) : (
          <View className="flex-row items-center gap-3 rounded-2xl bg-surface-secondary px-4 py-3.5">
            <Icon name="link" size={14} color="muted" />
            <Text className="flex-1 text-[15px] font-medium text-foreground">{address}</Text>
            <Tappable onPress={onEditAddress} accessibilityRole="button" hitSlop={8}>
              <Text className="text-[14px] font-semibold text-accent">Change</Text>
            </Tappable>
          </View>
        )}
      </View>
    </View>
  );
}

/** Text with **bold** spans, for the words a teacher should look for on screen. */
function Rich({ text, className }: { text: string; className: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <Text className={className}>
      {parts.map((part, index) =>
        part.startsWith("**") ? (
          <Text key={index} className="font-semibold text-foreground">
            {part.slice(2, -2)}
          </Text>
        ) : (
          part
        )
      )}
    </Text>
  );
}
