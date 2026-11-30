/**
 * Nudge's motion system. Every animation in the app uses these, so the whole
 * feel can be retuned here. Springs follow iOS conventions: no overshoot for
 * layout, a little bounce for things the user "throws" or celebrates.
 */
import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  type WithSpringConfig,
  type WithTimingConfig,
  ZoomIn,
} from "react-native-reanimated";

export const springs = {
  /** Buttons, toggles, press feedback. */
  snappy: { damping: 22, stiffness: 340, mass: 0.7 } satisfies WithSpringConfig,
  /** Sheets, cards, layout shifts. */
  smooth: { damping: 28, stiffness: 200, mass: 1 } satisfies WithSpringConfig,
  /** Celebrations and things that land (sent message, joined course). */
  bouncy: { damping: 13, stiffness: 190, mass: 0.8 } satisfies WithSpringConfig,
};

export const timings = {
  fast: { duration: 160, easing: Easing.out(Easing.cubic) } satisfies WithTimingConfig,
  base: { duration: 260, easing: Easing.out(Easing.cubic) } satisfies WithTimingConfig,
  slow: { duration: 420, easing: Easing.out(Easing.exp) } satisfies WithTimingConfig,
};

/** How much a pressable shrinks while held. */
export const pressScale = 0.965;

type Spring = { damping: number; stiffness: number; mass: number };
/** Any Reanimated builder instance that can run on a spring (entering, exiting, layout). */
type Springable<T> = { springify(): T; damping(value: number): T; stiffness(value: number): T; mass(value: number): T };

/**
 * Turns an entering, exiting or layout builder into one of our springs. Always use this instead of
 * `.springify().damping(...)`: Reanimated 4's default spring has mass 4 and stiffness 900, so a builder that
 * sets only damping (or damping and stiffness) keeps that mass and wobbles far more than the config says (#68).
 */
export function spring<T extends Springable<T>>(builder: T, config: Spring = springs.smooth): T {
  return builder.springify().damping(config.damping).stiffness(config.stiffness).mass(config.mass);
}

/** Rises into place and settles without overshoot. */
export const enterUp = (delay = 0) => spring(FadeInDown.delay(delay));

/** Scales into place. Settles without overshoot unless given a livelier spring. */
export const enterPop = (delay = 0, config: Spring = springs.smooth) => spring(ZoomIn.delay(delay), config);

/** Staggered entrance for list rows: index 0 first, capped so long lists don't drag. */
export const enterRow = (index: number) => enterUp(Math.min(index, 8) * 45);

export const enterFade = FadeIn.duration(timings.base.duration);
export const exitFade = FadeOut.duration(timings.fast.duration);
export const layoutSpring = spring(new LinearTransition());
