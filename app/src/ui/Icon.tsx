import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { tokens } from "../theme";
import { useIsRtl } from "./rtl";
import { DIRECTIONAL_ICONS, ICON_PATHS, type IconName } from "./iconPaths";

export type { IconName };

/** Decorative icon: always sits next to words, so it is hidden from screen readers. Mirrors in right-to-left if directional. */
export function Icon({ name, size = 20, color = tokens.ink, strokeWidth = 2 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  const rtl = useIsRtl();
  const flip = rtl && DIRECTIONAL_ICONS.includes(name);
  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none"
      style={[{ width: size, height: size, flexShrink: 0 }, flip && { transform: [{ scaleX: -1 }] }]}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
        {ICON_PATHS[name].map((d) => <Path key={d} d={d} />)}
      </Svg>
    </View>
  );
}
