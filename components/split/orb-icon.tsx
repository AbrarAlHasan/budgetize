import type { ColorValue } from "react-native";
import Svg, { G, Path } from "react-native-svg";

export const SPLIT_ORB = { name: "Split Orb", tagline: "Group share, made simple" };

/** The Split Orb mark: one orb cut in two, the halves sliding apart. */
export function OrbIcon({ size, color }: { size: number; color: ColorValue }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <G transform="rotate(-45 12 12)">
        <Path d="M4.25 11a9 9 0 0 1 18 0Z" fill={color} />
        <Path d="M1.75 13a9 9 0 0 0 18 0Z" fill={color} fillOpacity={0.5} />
      </G>
    </Svg>
  );
}
