/**
 * Split Orb's colour. Every group has its own, worked out from its id, and it
 * follows the group through its screens. Backgrounds take the light tints
 * (`page`, `soft`, `card`); the deep `main` is kept for shapes and buttons.
 * White reads at 4.5:1 or better on every `main`, and `accent` does the same on
 * that colour's page, soft and card.
 */
import { useColorScheme } from "nativewind";
import { createContext, type ReactNode, useContext } from "react";

interface Swatch {
  main: string;
  light: { page: string; soft: string; line: string };
  dark: { page: string; soft: string; line: string; card: string; accent: string };
}

const swatch = (
  main: string,
  [page, soft, line]: [string, string, string],
  [darkPage, darkSoft, darkLine, darkCard, accent]: [string, string, string, string, string],
): Swatch => ({
  main,
  light: { page, soft, line },
  dark: { page: darkPage, soft: darkSoft, line: darkLine, card: darkCard, accent },
});

/** The app-wide Split Orb blue, also used by the introduction. */
export const BRAND = swatch("#1D4ED8", ["#EEF3FF", "#DBE6FF", "#CBD9FB"], ["#080D1C", "#1E2A52", "#2A3866", "#141B30", "#93C5FD"]);

const GROUPS = [
  BRAND,
  swatch("#6D28D9", ["#F4F0FF", "#E9DFFF", "#DDCEFD"], ["#0E0A1C", "#2E2154", "#3D2D6B", "#1C1533", "#C4B5FD"]),
  swatch("#0E6E66", ["#ECFAF7", "#CFF1EA", "#B5E6DC"], ["#06120F", "#14403B", "#1C544D", "#0F2422", "#5EEAD4"]),
  swatch("#BE185D", ["#FDF0F6", "#FBDCEA", "#F7C6DC"], ["#17090F", "#47182F", "#5D2340", "#2B1220", "#F9A8D4"]),
  swatch("#B93C0A", ["#FFF4EC", "#FFE4D1", "#FDD2B3"], ["#160C07", "#46240F", "#5C3217", "#2A180E", "#FDBA74"]),
  swatch("#4338CA", ["#F0F1FF", "#DFE1FF", "#CDD0FC"], ["#0B0A1C", "#2A2759", "#373372", "#1A1833", "#A5B4FC"]),
];

/** Closed groups give up their colour. */
const CLOSED = swatch("#475569", ["#F1F5F9", "#E2E8F0", "#CBD5E1"], ["#0A0D12", "#252E3C", "#334155", "#171D27", "#CBD5E1"]);

export const groupSwatch = (id: number, closed = false) =>
  closed ? CLOSED : id > 0 ? GROUPS[(id - 1) % GROUPS.length] : BRAND;

export interface Hue {
  main: string;
  page: string;
  soft: string;
  line: string;
  card: string;
  /** Coloured text and icons on the page, a card or `soft`. */
  accent: string;
}

export const resolveHue = (value: Swatch, dark: boolean): Hue =>
  dark
    ? { main: value.main, ...value.dark }
    : { main: value.main, ...value.light, card: "#FFFFFF", accent: value.main };

const SwatchContext = createContext<Swatch | null>(null);

export function HueProvider({ groupId, closed, children }: { groupId: number; closed?: boolean; children: ReactNode }) {
  return <SwatchContext.Provider value={groupSwatch(groupId, closed)}>{children}</SwatchContext.Provider>;
}

/** The surrounding group's colour, or the brand blue outside one. */
export function useHue(): Hue {
  const dark = useColorScheme().colorScheme === "dark";
  return resolveHue(useContext(SwatchContext) ?? BRAND, dark);
}
