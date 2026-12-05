/**
 * The axolotl: the wireframe artwork, with gills, eyes and moods that move on their own.
 *
 * - idle: gills sway, it breathes and blinks
 * - thinking: all of that, quicker; with `effects`, thought bubbles rise beside its head
 * - happy: one hop; with `effects`, sparkles pop around it
 * - still: only blinks
 * - alert: eyes wide, and a bead of sweat (with `effects`)
 * - sleepy: eyes shut, slow breaths, head nodding; with `effects`, z's drift up
 * - reading: reading glasses on, eyes running along a line
 * - shy: eyes shut tight, still breathing; for when someone types a password
 *
 * An `accessory` dresses it for the time of day or season, and `look` turns its eyes
 * (-1 … 1 on each axis). Under Reduce Motion it holds the state's face and stays still.
 *
 * Never scale a view that holds it: iOS draws the SVG once and stretches that picture, so
 * the line art goes soft (#76, #104, #105, #107). It breathes by scaling inside the drawing,
 * and `zoom` grows the artwork the same way.
 */
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Ellipse, G, Path, Text as SvgText } from "react-native-svg";

import { springs } from "@/lib/motion";

export type AvatarState =
  "idle" | "thinking" | "happy" | "still" | "alert" | "sleepy" | "reading" | "shy";
export type AvatarAccessory = "coffee" | "nightcap" | "scarf" | "shades";
/** Where the eyes look: -1 … 1 across and down. */
export type AvatarLook = { x: SharedValue<number>; y: SharedValue<number> };

const AnimatedG = Animated.createAnimatedComponent(G);
const INK = "#2B2867";
const EYE_Y = 554.5;
const LEFT_EYE = 399.5;
const RIGHT_EYE = 623.6;
/** The middle of the viewBox, which the artwork breathes and zooms around. */
const MID_X = 512;
const MID_Y = 512;

type Props = {
  size?: number;
  state?: AvatarState;
  accessory?: AvatarAccessory | null;
  /** Draw the extras around it (thought bubbles, sparkles, sweat, z's). Off for small avatars. */
  effects?: boolean;
  look?: AvatarLook;
  /**
   * Scales the artwork inside its box (1 fills it), drawn sharp at every size. Use it instead of a
   * scale transform on a parent view; give the avatar the largest size it grows to.
   */
  zoom?: SharedValue<number>;
};

const smoothstep = (a: number, b: number, v: number) => {
  "worklet";
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How fast each state breathes, sways and blinks, and how long its loop of extras runs. */
const PACE: Partial<
  Record<AvatarState, { sway: number; breathe: number; blink: number; cycle?: number }>
> = {
  thinking: { sway: 520, breathe: 700, blink: 1400, cycle: 2600 },
  alert: { sway: 700, breathe: 900, blink: 4200, cycle: 1700 },
  sleepy: { sway: 2600, breathe: 3200, blink: 0, cycle: 3000 },
  reading: { sway: 1600, breathe: 2200, blink: 3600, cycle: 2400 },
};
const CALM = { sway: 1600, breathe: 2200, blink: 3200 };

/** One eye: it follows `look` (and runs along a line while reading), widening when startled. */
function useEye(
  cx: number,
  look: AvatarLook | undefined,
  cycle: SharedValue<number>,
  scanning: boolean,
  widen: SharedValue<number>
) {
  return useAnimatedProps(() => {
    const scan = scanning ? Math.sin(cycle.value * Math.PI * 2) * 0.8 : 0;
    const lx = Math.max(-1, Math.min(1, (look ? look.x.value : 0) + scan));
    const ly = Math.max(-1, Math.min(1, look ? look.y.value : 0)) + (scanning ? 0.35 : 0);
    return {
      transform: [
        { translateX: cx + lx * 17 },
        { translateY: EYE_Y + ly * 13 },
        { scale: widen.value },
        { translateX: -cx },
        { translateY: -EYE_Y },
      ],
    };
  });
}

/** The glint slides a little further than the eye, so the look reads at small sizes. */
function useGlint(look: AvatarLook | undefined) {
  return useAnimatedProps(() => ({
    transform: [
      { translateX: (look ? look.x.value : 0) * 6 },
      { translateY: (look ? look.y.value : 0) * 5 },
    ],
  }));
}

export function NudgeAvatar({
  size = 40,
  state = "idle",
  accessory = null,
  effects = false,
  look,
  zoom,
}: Props) {
  const reduceMotion = useReducedMotion();
  const sway = useSharedValue(0);
  const breathe = useSharedValue(0);
  const blink = useSharedValue(1);
  const bounce = useSharedValue(0);
  const cycle = useSharedValue(0);
  const sparkle = useSharedValue(0);
  const widen = useSharedValue(1);

  useEffect(() => {
    // Start each state from the original artwork, including reduced motion.
    sway.value = 0;
    breathe.value = 0;
    bounce.value = 0;
    cycle.value = 0;
    sparkle.value = 0;
    const shut = state === "sleepy" || state === "shy";
    blink.value = shut ? 0.1 : 1;
    widen.value = state === "alert" ? 1.16 : 1;
    if (reduceMotion) return;
    const pace = PACE[state] ?? CALM;
    const ease = Easing.inOut(Easing.sin);
    if (state === "alert")
      widen.value = withSequence(
        withTiming(1.3, { duration: 120 }),
        withSpring(1.16, springs.bouncy)
      );
    if (state !== "still") {
      sway.value = withRepeat(withTiming(1, { duration: pace.sway, easing: ease }), -1, true);
      breathe.value = withRepeat(withTiming(1, { duration: pace.breathe, easing: ease }), -1, true);
    }
    if (!shut) {
      blink.value = withRepeat(
        withSequence(
          withDelay(pace.blink, withTiming(0.1, { duration: 90 })),
          withTiming(1, { duration: 120 })
        ),
        -1
      );
    }
    if (state === "happy") {
      // A quick hop: up and straight back down, so it never hangs in the air.
      bounce.value = withSequence(
        withTiming(-0.16, { duration: 170, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 190, easing: Easing.in(Easing.quad) })
      );
      if (effects) sparkle.value = withRepeat(withTiming(1, { duration: 1100 }), 2, false);
    }
    const loop = PACE[state]?.cycle ?? (accessory === "coffee" ? 2400 : undefined);
    if (loop && (effects || state === "reading" || accessory === "coffee")) {
      cycle.value = withRepeat(withTiming(1, { duration: loop, easing: Easing.linear }), -1, false);
    }
    return () => {
      for (const value of [sway, breathe, blink, bounce, cycle, sparkle, widen])
        cancelAnimation(value);
    };
  }, [
    state,
    reduceMotion,
    effects,
    accessory,
    sway,
    breathe,
    blink,
    bounce,
    cycle,
    sparkle,
    widen,
  ]);

  const body = useAnimatedStyle(() => ({
    transform: [
      {
        translateY:
          (bounce.value +
            (state === "thinking" ? -0.03 * breathe.value : 0) +
            (state === "sleepy" ? 0.025 * breathe.value : 0)) *
          size,
      },
      { rotate: `${state === "sleepy" ? -5 + 3 * breathe.value : 0}deg` },
    ],
  }));
  // Breathing and zoom scale the drawing, not the view, so the lines are redrawn at each size.
  const grow = useAnimatedProps(() => ({
    transform: [
      { translateX: MID_X },
      { translateY: MID_Y },
      { scale: (zoom ? zoom.value : 1) * (1 + 0.025 * breathe.value) },
      { translateX: -MID_X },
      { translateY: -MID_Y },
    ],
  }));

  // Roots stay under the head; highlights move with their outer gill paths.
  const leftGills = useAnimatedProps(() => ({
    transform: [
      { translateX: 350 },
      { translateY: 555 },
      { rotate: `${3 * sway.value}deg` },
      { translateX: -350 },
      { translateY: -555 },
    ],
  }));
  const rightGills = useAnimatedProps(() => ({
    transform: [
      { translateX: 673 },
      { translateY: 555 },
      { rotate: `${-3 * sway.value}deg` },
      { translateX: -673 },
      { translateY: -555 },
    ],
  }));
  // Swap the entire eye group (including glints) for closed lids at blink apex.
  const openEyes = useAnimatedProps(() => ({ opacity: blink.value > 0.3 ? 1 : 0 }));
  const closedEyes = useAnimatedProps(() => ({ opacity: blink.value <= 0.3 ? 1 : 0 }));
  const reading = state === "reading";
  const leftEye = useEye(LEFT_EYE, look, cycle, reading, widen);
  const rightEye = useEye(RIGHT_EYE, look, cycle, reading, widen);
  const leftGlint = useGlint(look);
  const rightGlint = useGlint(look);

  return (
    <View
      style={{ width: size, height: size * (100 / 120) }}
      accessibilityRole="image"
      accessibilityLabel="Nudge"
    >
      <Animated.View style={[{ flex: 1 }, body]}>
        <Svg width="100%" height="100%" viewBox="32 112 960 800" fill="none">
          {/* The source tile/background belongs to NudgeMark, not the character. */}
          <AnimatedG animatedProps={grow}>
            <AnimatedG animatedProps={rightGills}>
              <Path
                d="M968.366 410.378C964.378 411.137 952.034 414.303 944.311 414.809C936.588 415.315 931.144 415.569 922.155 413.543C913.166 411.517 901.075 406.137 890.504 402.782C879.932 399.427 869.424 395.945 858.853 393.286C848.281 390.628 837.773 388.222 827.201 386.956C816.63 385.69 806.122 385.184 795.55 385.69C784.979 386.197 774.471 388.096 763.899 390.121C753.328 392.147 742.819 394.742 732.248 397.718C721.676 400.693 709.016 403.541 700.597 407.846C692.177 412.15 687.936 416.835 681.606 423.671C675.276 430.508 668.629 441.079 662.615 448.992C656.601 456.904 649.512 466.083 645.524 471.147C641.535 476.211 639.7 477.984 638.56 479.376L653.12 505.963L675.276 534.449L671.583 587.938L684.771 574.751L703.129 553.439C703.002 552.046 701.356 549.958 702.496 545.21C703.635 540.462 706.167 530.461 710.092 524.953C714.017 519.446 719.081 516.281 725.918 512.293C732.754 508.305 741.743 503.937 751.239 500.899C760.734 497.86 772.318 496.025 782.89 493.936C793.461 491.847 803.463 489.695 814.541 488.239C825.619 486.783 838.279 486.34 849.357 485.074C860.435 483.808 871.007 483.808 881.009 480.642C891.01 477.477 901.582 471.654 909.495 466.083C917.407 460.513 922.661 453.613 928.485 447.093C934.309 440.573 937.664 432.976 944.311 426.836C950.958 420.696 964.378 413.1 968.366 410.378Z"
                fill="#F4799C"
              />
              <Path
                d="M852.522 437.598C860.752 438.864 872.589 440.256 876.577 440.763C874.678 441.839 872.336 445.51 865.183 447.093C858.03 448.675 844.103 449.435 833.532 450.258C822.96 451.081 812.452 451.967 801.88 452.157C791.309 452.347 779.725 450.448 770.229 451.524C760.734 452.6 752.315 455.195 744.908 458.487C737.502 461.779 731.741 465.893 725.918 471.147C720.094 476.401 715.916 484.314 710.092 490.138C704.268 495.961 696.925 501.975 691.101 505.963C685.401 509.867 668.642 518.642 665.441 520.318L665.253 520.417L653.12 499.633C654.196 499.19 654.702 499.76 659.45 497.101C664.198 494.442 674.769 488.682 681.606 483.808C688.443 478.933 693.76 473.806 700.597 467.982C707.433 462.159 714.333 454.246 722.752 448.992C731.172 443.738 742.25 439.497 751.239 436.332C760.227 433.166 768.14 431.077 776.56 430.001C784.979 428.925 793.461 429.495 801.88 430.001C810.3 430.508 818.782 431.9 827.201 433.166C835.621 434.432 844.293 436.332 852.522 437.598Z"
                fill="#FFDAE3"
              />
              <Path
                d="M930.384 491.193C928.485 492.775 925.13 496.763 918.99 500.688C912.85 504.613 902.088 511.259 893.669 514.614C885.25 517.969 877.337 519.488 868.348 520.944C859.359 522.4 849.357 523.476 839.862 523.476C830.367 523.476 820.871 522.4 811.376 520.944C801.88 519.488 793.461 516.387 782.89 514.614C772.318 512.842 758.645 510.31 748.073 510.183C737.502 510.057 726.677 512.399 719.587 513.981C712.497 515.564 708.003 518.729 705.661 519.678L693 535.504L678.441 567.154V605.135L684.771 625.392L710.092 622.227C711.168 622.227 711.675 621.404 716.422 622.227C721.17 623.05 730.159 625.392 738.578 627.291C746.997 629.19 758.075 632.038 767.064 633.621C776.053 635.203 783.966 636.786 792.385 636.786C800.804 636.786 809.287 635.71 817.706 633.621C826.125 631.532 835.621 628.367 843.027 624.126C850.433 619.885 855.688 614.631 862.018 608.3C868.348 601.97 875.185 594.058 881.009 586.145C886.832 578.232 891.58 569.813 896.834 560.824C902.088 551.835 908.102 541.327 912.66 532.339C917.217 523.35 921.079 513.855 924.054 507.018C927.029 500.182 929.308 493.851 930.384 491.193Z"
                fill="#F4799C"
              />
              <Path
                d="M862.018 557.659C868.854 555.317 875.185 549.747 877.843 548.164C875.754 550.823 869.931 558.735 865.183 563.989C860.435 569.243 856.194 575.574 849.357 579.815C842.521 584.056 832.456 587.284 824.036 589.31C815.617 591.336 808.211 591.715 798.715 591.842C789.22 591.969 777.636 591.209 767.064 589.943C756.493 588.677 744.402 585.828 735.413 584.246C726.424 582.663 720.663 580.954 713.257 580.448C705.851 579.941 694.773 580.954 691.101 581.081V555.76C694.773 555.95 704.838 556.52 713.257 557.026C721.676 557.533 731.741 557.786 741.743 558.925C751.745 560.065 762.823 562.723 773.394 563.989C783.966 565.255 794.474 566.838 805.046 566.521C815.617 566.205 827.201 563.546 836.697 562.09C846.192 560.634 855.181 560.001 862.018 557.659Z"
                fill="#FFDAE3"
              />
              <Path
                d="M919.966 608.967C918.368 611.508 914.362 619.637 910.517 624.096C906.673 628.555 903.015 632.267 896.9 635.722C890.786 639.176 882.114 642.048 873.967 644.707C865.819 647.366 856.559 650.445 848.027 651.55C839.494 652.655 831.581 652.348 822.635 651.451C813.689 650.555 803.562 647.724 794.486 646.056C785.41 644.387 777.057 643.22 768.181 641.44C759.304 639.66 749.953 637.462 741.344 635.513C732.735 633.564 700.513 601.958 692.5 600.5C684.487 599.042 689.002 624.483 685.104 623.985L680.347 644.035L649.166 670.361L633.418 675.468C635.49 675.758 652.622 679.946 658.378 681.035C664.134 682.125 672.418 684.175 680.216 685.933C688.015 687.692 696.891 689.471 705.16 691.711C713.429 693.951 721.726 696.638 729.954 699.382C738.183 702.127 746.455 705.129 754.649 708.316C762.843 711.502 771.481 716.311 779.244 718.511C787.008 720.711 794.076 721.269 801.232 721.516C808.388 721.763 815.811 721.841 822.306 720.004C828.801 718.167 833.848 714.564 840.191 710.62C846.535 706.676 854.732 700.973 860.368 696.337C866.004 691.702 869.448 688.291 874.134 682.819C878.821 677.347 884.176 669.832 888.349 663.621C892.522 657.41 895.655 651.498 899.309 645.436C902.962 639.375 906.804 633.328 910.268 627.252C913.732 621.175 918.329 612.013 919.966 608.967Z"
                fill="#F4799C"
              />
              <Path
                d="M840.023 672.508C845.435 670.712 851.145 665.956 853.342 664.669C851.565 667.069 846.665 675.254 842.681 679.067C838.697 682.88 835.318 685.471 829.313 687.537C823.308 689.603 815.823 691.108 806.777 691.474C797.732 691.84 785.628 691.52 775.174 689.616C764.72 687.711 753.461 683.14 744.169 680.185C734.877 677.229 727.703 673.996 719.424 671.882C711.146 669.769 702.759 668.218 694.381 667.366L693.949 667.323L693.949 667.323C685.671 666.481 676.18 665.515 669.039 666.637C661.773 667.778 653.753 672.86 650.672 674.078L690.261 639.102C694.44 640.067 707.451 642.554 715.205 644.88C722.959 647.206 728.635 649.305 736.794 652.933C744.953 656.562 755.064 662.82 764.296 666.533C773.528 670.246 782.79 673.58 792.196 675.084C801.602 676.588 812.77 675.882 820.743 675.431C828.716 674.981 834.611 674.303 840.023 672.508Z"
                fill="#FFDAE3"
              />
            </AnimatedG>
            <AnimatedG animatedProps={leftGills}>
              <Path
                d="M55 410.374C58.988 411.133 71.3318 414.298 79.0545 414.805C86.7773 415.311 92.2212 415.564 101.21 413.539C110.199 411.513 122.289 406.133 132.861 402.778C143.432 399.423 153.94 395.941 164.511 393.282C175.083 390.624 185.591 388.218 196.162 386.952C206.734 385.686 217.242 385.18 227.813 385.686C238.384 386.193 248.892 388.092 259.464 390.117C270.035 392.143 280.543 394.738 291.114 397.713C301.686 400.689 314.346 403.537 322.765 407.842C331.184 412.146 335.425 416.83 341.756 423.667C348.086 430.504 354.732 441.075 360.746 448.988C366.76 456.9 373.849 466.079 377.837 471.143C381.825 476.207 383.661 477.98 384.8 479.372L370.241 505.959L348.086 534.445L351.778 587.934L338.59 574.746L320.233 553.435C320.36 552.042 322.005 549.953 320.866 545.206C319.727 540.458 317.195 530.457 313.27 524.949C309.345 519.442 304.281 516.277 297.445 512.289C290.608 508.301 281.619 503.933 272.124 500.895C262.629 497.856 251.045 496.021 240.473 493.932C229.902 491.843 219.9 489.69 208.822 488.234C197.745 486.779 185.084 486.335 174.007 485.069C162.929 483.803 152.358 483.803 142.356 480.638C132.354 477.473 121.783 471.65 113.87 466.079C105.958 460.508 100.704 453.609 94.8799 447.089C89.0562 440.569 85.7012 432.972 79.0545 426.832C72.4079 420.692 58.988 413.096 55 410.374Z"
                fill="#F4799C"
              />
              <Path
                d="M170.842 437.593C162.612 438.859 150.775 440.252 146.787 440.758C148.686 441.835 151.028 445.506 158.181 447.089C165.334 448.671 179.261 449.431 189.832 450.254C200.403 451.077 210.911 451.963 221.483 452.153C232.054 452.343 243.638 450.444 253.134 451.52C262.629 452.596 271.048 455.191 278.454 458.483C285.86 461.775 291.621 465.889 297.445 471.143C303.268 476.397 307.446 484.31 313.27 490.134C319.094 495.957 326.437 501.971 332.26 505.959C337.961 509.862 354.719 518.638 357.92 520.314L357.92 520.314L370.241 499.629C369.165 499.186 368.659 499.755 363.911 497.097C359.163 494.438 348.592 488.678 341.756 483.803C334.919 478.929 329.602 473.802 322.765 467.978C315.929 462.154 309.029 454.242 300.61 448.988C292.191 443.734 281.113 439.492 272.124 436.327C263.135 433.162 255.222 431.073 246.803 429.997C238.384 428.921 229.902 429.491 221.483 429.997C213.064 430.504 204.581 431.896 196.162 433.162C187.743 434.428 179.071 436.327 170.842 437.593Z"
                fill="#FFDAE3"
              />
              <Path
                d="M92.9808 491.189C94.8799 492.771 98.2349 496.759 104.375 500.684C110.515 504.608 121.277 511.255 129.696 514.61C138.115 517.965 146.027 519.484 155.016 520.94C164.005 522.396 174.007 523.472 183.502 523.472C192.997 523.472 202.492 522.396 211.988 520.94C221.483 519.484 229.902 516.383 240.473 514.61C251.045 512.838 264.718 510.306 275.289 510.179C285.86 510.052 296.685 512.395 303.775 513.977C310.864 515.56 315.359 518.725 317.701 519.674L330.361 535.5L344.921 567.15V605.131L338.59 625.388L313.27 622.223C312.194 622.223 311.687 621.4 306.94 622.223C302.192 623.045 293.203 625.388 284.784 627.287C276.365 629.186 265.287 632.034 256.299 633.617C247.31 635.199 239.397 636.782 230.978 636.782C222.559 636.782 214.076 635.706 205.657 633.617C197.238 631.528 187.743 628.363 180.337 624.122C172.931 619.88 167.677 614.626 161.346 608.296C155.016 601.966 148.18 594.053 142.356 586.141C136.532 578.228 131.785 569.809 126.531 560.82C121.277 551.831 115.263 541.323 110.705 532.335C106.148 523.346 102.286 513.85 99.311 507.014C96.3358 500.177 94.057 493.847 92.9808 491.189Z"
                fill="#F4799C"
              />
              <Path
                d="M161.346 557.655C154.51 555.313 148.18 549.742 145.521 548.16C147.61 550.819 153.434 558.731 158.181 563.985C162.929 569.239 167.17 575.569 174.007 579.811C180.843 584.052 190.908 587.28 199.327 589.306C207.746 591.331 215.153 591.711 224.648 591.838C234.143 591.964 245.727 591.205 256.299 589.939C266.87 588.673 278.96 585.824 287.949 584.242C296.938 582.659 302.699 580.95 310.105 580.444C317.511 579.937 328.589 580.95 332.26 581.077V555.756C328.589 555.946 318.524 556.516 310.105 557.022C301.686 557.528 291.621 557.782 281.619 558.921C271.618 560.061 260.54 562.719 249.968 563.985C239.397 565.251 228.889 566.834 218.318 566.517C207.746 566.201 196.162 563.542 186.667 562.086C177.172 560.63 168.183 559.997 161.346 557.655Z"
                fill="#FFDAE3"
              />
              <Path
                d="M103.399 608.963C104.997 611.504 109.003 619.633 112.848 624.092C116.692 628.551 120.35 632.263 126.465 635.717C132.579 639.172 141.251 642.044 149.398 644.703C157.545 647.362 166.805 650.441 175.337 651.546C183.869 652.651 191.783 652.344 200.729 651.447C209.675 650.551 219.801 647.72 228.877 646.051C237.953 644.383 246.306 643.216 255.182 641.436C264.058 639.656 273.41 637.458 282.019 635.509C290.628 633.56 330.245 602.458 338.257 601C346.27 599.542 334.36 624.479 338.257 623.981L343.014 644.031L374.195 670.356L389.943 675.464C387.871 675.754 370.739 679.942 364.983 681.031C359.227 682.12 350.944 684.171 343.145 685.929C335.347 687.687 326.47 689.467 318.202 691.707C309.933 693.947 301.636 696.634 293.408 699.378C285.179 702.123 276.907 705.125 268.713 708.311C260.52 711.498 251.882 716.307 244.119 718.507C236.355 720.707 229.287 721.264 222.131 721.512C214.975 721.759 207.552 721.836 201.058 719.999C194.563 718.162 189.516 714.56 183.173 710.616C176.829 706.671 168.632 700.968 162.996 696.333C157.36 691.698 153.916 688.287 149.23 682.815C144.544 677.343 139.189 669.828 135.016 663.617C130.843 657.406 127.709 651.494 124.056 645.432C120.403 639.371 116.56 633.324 113.097 627.247C109.633 621.171 105.037 612.009 103.399 608.963Z"
                fill="#F4799C"
              />
              <Path
                d="M183.34 672.504C177.928 670.708 172.219 665.952 170.022 664.665C171.799 667.064 176.699 675.25 180.683 679.063C184.667 682.876 188.046 685.467 194.051 687.533C200.056 689.599 207.54 691.104 216.586 691.47C225.632 691.836 237.735 691.516 248.188 689.611C258.642 687.707 269.902 683.136 279.193 680.18C288.485 677.225 295.659 673.992 303.938 671.878C312.216 669.765 320.603 668.214 328.981 667.362L329.413 667.318C337.691 666.476 347.182 665.511 354.322 666.633C361.588 667.774 369.608 672.856 372.689 674.073L333.1 639.098C328.922 640.063 315.911 642.55 308.157 644.876C300.403 647.202 294.727 649.301 286.568 652.929C278.409 656.557 268.299 662.816 259.067 666.529C249.835 670.242 240.573 673.576 231.167 675.08C221.761 676.584 210.593 675.878 202.621 675.427C194.648 674.977 188.752 674.299 183.34 672.504Z"
                fill="#FFDAE3"
              />
            </AnimatedG>
            {/* The head is two halves meeting down the middle. Each gets a thin outline in its own
              colour so they overlap, or anti-aliasing leaves a hairline seam between them. */}
            <Path
              d="M511.614 413.328C483.129 413.328 445.148 413.328 416.662 417.126C391.342 422.823 371.085 434.217 359.691 445.612C337.535 469.033 318.545 503.849 313.481 541.83C310.316 579.811 318.545 624.122 331.205 658.937C343.866 681.093 359.691 696.918 378.681 707.679C416.662 725.404 467.303 733 511.614 733"
              fill="#FFC9D6"
              stroke="#FFC9D6"
              strokeWidth={3}
            />
            <Path
              d="M511.614 413.328C540.1 413.328 578.081 413.328 606.567 417.126C631.887 422.823 652.144 434.217 663.538 445.612C685.693 469.033 704.684 503.849 709.748 541.83C712.913 579.811 704.684 624.122 692.023 658.937C679.363 681.093 663.538 696.918 644.547 707.679C606.567 725.404 555.925 733 511.614 733"
              fill="#FFC9D6"
              stroke="#FFC9D6"
              strokeWidth={3}
            />
            <AnimatedG animatedProps={openEyes}>
              <AnimatedG animatedProps={leftEye}>
                <Path
                  d="M399.571 593.737C421.246 593.737 438.818 576.165 438.818 554.49C438.818 532.814 421.246 515.243 399.571 515.243C377.895 515.243 360.324 532.814 360.324 554.49C360.324 576.165 377.895 593.737 399.571 593.737Z"
                  fill="#2B2867"
                />
                <AnimatedG animatedProps={leftGlint}>
                  <Path
                    d="M378.681 551.958C382.527 551.958 385.645 548.84 385.645 544.995C385.645 541.149 382.527 538.032 378.681 538.032C374.836 538.032 371.718 541.149 371.718 544.995C371.718 548.84 374.836 551.958 378.681 551.958Z"
                    fill="white"
                  />
                </AnimatedG>
              </AnimatedG>
              <AnimatedG animatedProps={rightEye}>
                <Path
                  d="M623.658 593.737C601.982 593.737 584.411 576.165 584.411 554.49C584.411 532.815 601.982 515.243 623.658 515.243C645.333 515.243 662.905 532.815 662.905 554.49C662.905 576.165 645.333 593.737 623.658 593.737Z"
                  fill="#2B2867"
                />
                <AnimatedG animatedProps={rightGlint}>
                  <Path
                    d="M601.291 551.958C597.446 551.958 594.328 548.84 594.328 544.995C594.328 541.149 597.446 538.032 601.291 538.032C605.137 538.032 608.255 541.149 608.255 544.995C608.255 548.84 605.137 551.958 601.291 551.958Z"
                    fill="white"
                  />
                </AnimatedG>
              </AnimatedG>
            </AnimatedG>
            <AnimatedG animatedProps={closedEyes}>
              <Path
                d="M365 555 Q399.571 580 434 555 M589 555 Q623.658 580 658 555"
                stroke="#2B2867"
                strokeWidth={12}
                strokeLinecap="round"
              />
            </AnimatedG>
            <Path
              d="M374.25 635.516C382.99 635.516 390.076 632.115 390.076 627.92C390.076 623.724 382.99 620.323 374.25 620.323C365.51 620.323 358.425 623.724 358.425 627.92C358.425 632.115 365.51 635.516 374.25 635.516Z"
              fill="#F9A8BC"
            />
            <Path
              d="M648.978 635.516C640.238 635.516 633.153 632.115 633.153 627.92C633.153 623.724 640.238 620.324 648.978 620.324C657.719 620.324 664.804 623.724 664.804 627.92C664.804 632.115 657.719 635.516 648.978 635.516Z"
              fill="#F9A8BC"
            />
            {state === "alert" ? (
              <Ellipse cx={511.5} cy={606} rx={18} ry={22} fill={INK} />
            ) : (
              <Path
                d="M462 595.754C462.627 602.04 473.905 610.122 489.57 616.408C504.19 621.197 518.81 621.197 533.43 616.408C549.095 610.122 560.373 602.04 561 595.754C555.361 593.509 550.348 596.652 545.962 600.244C522.987 608.027 500.013 608.027 477.038 600.244C472.652 596.652 467.639 593.509 462 595.754Z"
                fill="#2B2867"
              />
            )}
            {accessory === "nightcap" ? (
              <Nightcap />
            ) : (
              <>
                <Path
                  d="M426.157 395.392L437.968 462.439C458.636 475.416 494.068 481.039 529.499 481.904C559.026 481.904 582.647 478.876 595.638 474.551L599.181 395.392H426.157Z"
                  fill="#3A3865"
                />
                <Path
                  d="M364.966 365.852L514.779 292L660.373 382.521L514.779 458.483L364.966 365.852Z"
                  fill="#2B2867"
                />
                <Path
                  d="M530.699 366.274C555.953 368.294 579.945 374.86 595.097 388.498C603.305 401.126 603.305 436.484 601.411 451.637C598.885 466.79 593.835 481.943 586.258 497.097"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  stroke="#F5C047"
                />
                <Path
                  d="M567.742 488.656L583.567 486.124L603.823 506.381L599.392 516.509L572.806 517.775L566.476 506.381L567.742 488.656Z"
                  fill="#F5C047"
                />
                <Path
                  d="M519.844 374.503C525.787 374.503 530.605 369.685 530.605 363.742C530.605 357.798 525.787 352.98 519.844 352.98C513.9 352.98 509.082 357.798 509.082 363.742C509.082 369.685 513.9 374.503 519.844 374.503Z"
                  fill="#F5C047"
                />
              </>
            )}
            {accessory === "scarf" ? <Scarf /> : null}
            {accessory === "shades" && !reading ? <Shades /> : null}
            {reading ? <ReadingGlasses /> : null}
            {accessory === "coffee" ? <Coffee cycle={cycle} /> : null}
            {effects && state === "thinking" ? <ThoughtBubbles cycle={cycle} /> : null}
            {effects && state === "happy" ? <Sparkles sparkle={sparkle} /> : null}
            {effects && state === "alert" ? <Sweat cycle={cycle} /> : null}
            {effects && state === "sleepy" ? <Snooze cycle={cycle} /> : null}
          </AnimatedG>
        </Svg>
      </Animated.View>
    </View>
  );
}

/** The app mark from the wireframes: the axolotl on a soft mint tile. */
export function NudgeMark({ size = 56, state = "idle" }: Props) {
  return (
    <View
      className="items-center justify-center bg-mint-soft"
      style={{ width: size, height: size, borderRadius: size * 0.28, borderCurve: "continuous" }}
    >
      <NudgeAvatar size={size * 0.9} state={state} />
    </View>
  );
}

// ---- accessories: drawn in the artwork's own coordinates ----

/** Night: a floppy cap in place of the mortarboard. */
function Nightcap() {
  return (
    <G>
      <Path
        d="M368 468C356 360 468 296 604 298C724 300 812 350 868 424C824 398 762 384 704 392C672 398 660 432 656 468Z"
        fill="#8E96E8"
      />
      <Path d="M360 458Q511 414 664 458L668 500Q511 456 356 500Z" fill="#FFFFFF" />
      <Circle cx={876} cy={436} r={34} fill="#FFFFFF" />
    </G>
  );
}

/** Winter: a striped scarf with a tail. */
function Scarf() {
  return (
    <G>
      <Path d="M598 722L616 830L668 820L646 708Z" fill="#D04640" />
      <Path d="M352 668Q511 760 672 668L682 714Q511 812 342 714Z" fill="#E4574F" />
      <Path
        d="M420 716L414 760M480 731L476 777M545 732L547 778"
        stroke="#FFFFFF"
        strokeOpacity={0.55}
        strokeWidth={10}
        strokeLinecap="round"
      />
      <Path
        d="M622 832L620 848M641 828L639 844M660 824L658 840"
        stroke="#D04640"
        strokeWidth={8}
        strokeLinecap="round"
      />
    </G>
  );
}

const lens = (cx: number) =>
  `M${cx - 62} 508h124q8 0 6 10l-8 46q-6 34-50 34h-20q-44 0-50-34l-8-46q-2-10 6-10Z`;

/** Summer: sunglasses. */
function Shades() {
  return (
    <G>
      <Path d={lens(LEFT_EYE)} fill="#1E2033" />
      <Path d={lens(RIGHT_EYE)} fill="#1E2033" />
      <Path d="M458 528Q511 512 565 528" stroke="#1E2033" strokeWidth={12} strokeLinecap="round" />
      <Path
        d={`M${LEFT_EYE - 44} 530l26-8M${RIGHT_EYE - 44} 530l26-8`}
        stroke="#FFFFFF"
        strokeOpacity={0.45}
        strokeWidth={9}
        strokeLinecap="round"
      />
    </G>
  );
}

/** Reading files: round glasses. */
function ReadingGlasses() {
  return (
    <G>
      {[LEFT_EYE, RIGHT_EYE].map((cx) => (
        <Circle
          key={cx}
          cx={cx}
          cy={556}
          r={58}
          stroke={INK}
          strokeWidth={11}
          fill="#FFFFFF"
          fillOpacity={0.18}
        />
      ))}
      <Path d="M457 548Q511 522 566 548" stroke={INK} strokeWidth={11} strokeLinecap="round" />
    </G>
  );
}

/** Morning: a mug of coffee, steaming. */
function Coffee({ cycle }: { cycle: SharedValue<number> }) {
  const steam = useAnimatedProps(() => ({
    opacity: Math.sin(Math.PI * cycle.value) * 0.9,
    transform: [{ translateY: -14 * cycle.value }],
  }));
  return (
    <G>
      <AnimatedG animatedProps={steam}>
        <Path
          d="M684 650q-12-18 0-36q12-18 0-36M718 650q-12-18 0-36q12-18 0-36"
          stroke="#B8C4C2"
          strokeWidth={8}
          strokeLinecap="round"
        />
      </AnimatedG>
      <Path d="M747 690h12a22 22 0 0 1 0 44h-12" stroke={INK} strokeWidth={9} />
      <Path
        d="M655 668h92v72a26 26 0 0 1-26 26h-40a26 26 0 0 1-26-26Z"
        fill="#FFFFFF"
        stroke={INK}
        strokeWidth={9}
        strokeLinejoin="round"
      />
      <Path d="M672 714h58" stroke="#9FDCC8" strokeWidth={12} strokeLinecap="round" />
    </G>
  );
}

// ---- effects: around the head, while `effects` is on ----

const CLOUD = [
  { cx: 805, cy: 222, r: 52 },
  { cx: 758, cy: 238, r: 36 },
  { cx: 853, cy: 238, r: 38 },
  { cx: 808, cy: 182, r: 38 },
];
const RISE = [
  { cx: 676, cy: 372, r: 14 },
  { cx: 716, cy: 318, r: 22 },
];

function ThoughtBubble({
  index,
  cycle,
  children,
}: {
  index: number;
  cycle: SharedValue<number>;
  children: React.ReactNode;
}) {
  const props = useAnimatedProps(() => {
    const show =
      smoothstep(0.04 + index * 0.12, 0.14 + index * 0.12, cycle.value) *
      (1 - smoothstep(0.88, 0.98, cycle.value));
    return {
      opacity: show,
      transform: [{ translateY: -8 * Math.sin(cycle.value * Math.PI * 4 + index) }],
    };
  });
  return <AnimatedG animatedProps={props}>{children}</AnimatedG>;
}

function ThinkingDot({
  index,
  cycle,
  x,
}: {
  index: number;
  cycle: SharedValue<number>;
  x: number;
}) {
  const props = useAnimatedProps(() => ({
    transform: [
      { translateY: -14 * Math.max(0, Math.sin(cycle.value * Math.PI * 12 - index * 0.9)) },
    ],
  }));
  return (
    <AnimatedG animatedProps={props}>
      <Circle cx={x} cy={230} r={9} fill={INK} />
    </AnimatedG>
  );
}

/** Thinking: two small bubbles, then a cloud with three dots in it. */
function ThoughtBubbles({ cycle }: { cycle: SharedValue<number> }) {
  return (
    <G>
      {RISE.map((b, i) => (
        <ThoughtBubble key={i} index={i} cycle={cycle}>
          <Circle cx={b.cx} cy={b.cy} r={b.r + 5} fill="#CFE3DC" />
          <Circle cx={b.cx} cy={b.cy} r={b.r} fill="#FFFFFF" />
        </ThoughtBubble>
      ))}
      <ThoughtBubble index={2} cycle={cycle}>
        {CLOUD.map((c, i) => (
          <Circle key={`o${i}`} cx={c.cx} cy={c.cy} r={c.r + 5} fill="#CFE3DC" />
        ))}
        {CLOUD.map((c, i) => (
          <Circle key={`f${i}`} cx={c.cx} cy={c.cy} r={c.r} fill="#FFFFFF" />
        ))}
        {[776, 806, 836].map((x, i) => (
          <ThinkingDot key={x} index={i} cycle={cycle} x={x} />
        ))}
      </ThoughtBubble>
    </G>
  );
}

const star = (cx: number, cy: number, r: number) =>
  `M${cx} ${cy - r}Q${cx} ${cy} ${cx + r} ${cy}Q${cx} ${cy} ${cx} ${cy + r}Q${cx} ${cy} ${cx - r} ${cy}Q${cx} ${cy} ${cx} ${cy - r}Z`;
const STARS = [
  { cx: 236, cy: 330, r: 36 },
  { cx: 812, cy: 250, r: 46 },
  { cx: 150, cy: 770, r: 28 },
  { cx: 884, cy: 800, r: 34 },
];

function Spark({
  index,
  sparkle,
  cx,
  cy,
  r,
}: {
  index: number;
  sparkle: SharedValue<number>;
  cx: number;
  cy: number;
  r: number;
}) {
  const props = useAnimatedProps(() => {
    const t = Math.max(0, Math.min(1, sparkle.value * 1.3 - index * 0.1));
    const s = Math.sin(Math.PI * t);
    return {
      opacity: s,
      transform: [
        { translateX: cx },
        { translateY: cy },
        { scale: 0.4 + 0.6 * s },
        { rotate: `${t * 90}deg` },
        { translateX: -cx },
        { translateY: -cy },
      ],
    };
  });
  return (
    <AnimatedG animatedProps={props}>
      <Path d={star(cx, cy, r)} fill="#F5C047" />
    </AnimatedG>
  );
}

/** Happy: sparkles pop around it, one after another. */
function Sparkles({ sparkle }: { sparkle: SharedValue<number> }) {
  return (
    <G>
      {STARS.map((s, i) => (
        <Spark key={i} index={i} sparkle={sparkle} {...s} />
      ))}
    </G>
  );
}

/** Alert: a bead of sweat slides down its forehead. */
function Sweat({ cycle }: { cycle: SharedValue<number> }) {
  const props = useAnimatedProps(() => {
    const c = cycle.value;
    return {
      opacity: smoothstep(0, 0.12, c) * (1 - smoothstep(0.8, 1, c)),
      transform: [{ translateX: 676 }, { translateY: 470 + 44 * c }],
    };
  });
  return (
    <AnimatedG animatedProps={props}>
      <Path
        d="M0 -30C8 -12 20 0 20 12A20 20 0 0 1 -20 12C-20 0 -8 -12 0 -30Z"
        fill="#BFE6FF"
        stroke="#6FB7E8"
        strokeWidth={4}
      />
    </AnimatedG>
  );
}

function Zed({
  index,
  cycle,
  x,
  y,
  fontSize,
}: {
  index: number;
  cycle: SharedValue<number>;
  x: number;
  y: number;
  fontSize: number;
}) {
  const props = useAnimatedProps(() => {
    const life = (cycle.value + index * 0.5) % 1;
    return {
      opacity: Math.sin(Math.PI * life),
      transform: [{ translateX: 20 * life }, { translateY: -70 * life }],
    };
  });
  return (
    <AnimatedG animatedProps={props}>
      <SvgText x={x} y={y} fontSize={fontSize} fontWeight="800" fill={INK}>
        z
      </SvgText>
    </AnimatedG>
  );
}

/** Sleepy: z's drift up from its head. */
function Snooze({ cycle }: { cycle: SharedValue<number> }) {
  return (
    <G>
      <Zed index={0} cycle={cycle} x={700} y={380} fontSize={84} />
      <Zed index={1} cycle={cycle} x={770} y={300} fontSize={62} />
    </G>
  );
}
