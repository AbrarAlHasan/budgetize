import { useColorScheme } from "nativewind";

/** The same blue and greys the rest of the app uses. */
const light = {
  isDark: false,
  background: "#F9FAFB",
  surface: "#FFFFFF",
  border: "#E5E7EB",
  text: "#111827",
  textMuted: "#4B5563",
  accent: "#2563EB",
  accentSoft: "#EFF6FF",
  primary: "#2563EB",
  onPrimary: "#FFFFFF",
  danger: "#B91C1C",
  success: "#166534",
  successSoft: "#DCFCE7",
  violet: { strong: "#6D28D9", soft: "#F5F3FF" },
  amber: { strong: "#B45309", soft: "#FFFBEB" },
};

const dark: typeof light = {
  isDark: true,
  background: "#030712",
  surface: "#111827",
  border: "#1F2937",
  text: "#F9FAFB",
  textMuted: "#9CA3AF",
  accent: "#60A5FA",
  accentSoft: "#172554",
  primary: "#2563EB",
  onPrimary: "#FFFFFF",
  danger: "#FCA5A5",
  success: "#BBF7D0",
  successSoft: "#14532D",
  violet: { strong: "#C4B5FD", soft: "#2E1065" },
  amber: { strong: "#FCD34D", soft: "#451A03" },
};

export type OnboardingTheme = typeof light;

export function useOnboardingTheme(): OnboardingTheme {
  return useColorScheme().colorScheme === "dark" ? dark : light;
}
