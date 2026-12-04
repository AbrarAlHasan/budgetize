/**
 * What the welcome screen shows, one card at a time. The figures are made up and
 * the cards say so. Each one pictures something the app really does.
 */
export interface ExampleLine {
  name: string;
  /** Without the currency symbol. */
  value: string;
  /** Part of the whole, in percent. Drawn as a bar when given. */
  share?: number;
}

export interface Example {
  id: string;
  headline: string;
  body: string;
  card: {
    colors: [string, string];
    label: string;
    /** Without the currency symbol. */
    total: string;
  } & ({ kind: "lines"; lines: ExampleLine[] } | { kind: "months"; months: ExampleLine[] });
}

export const EXAMPLES: Example[] = [
  {
    id: "categories",
    headline: "Know where your money goes",
    body: "Add your daily expenses and see what you spend on, category by category.",
    card: {
      colors: ["#2563EB", "#1E40AF"],
      label: "Spent this month",
      total: "15,500",
      kind: "lines",
      lines: [
        { name: "Food", value: "6,200", share: 40 },
        { name: "Bills", value: "5,400", share: 35 },
        { name: "Transport", value: "3,900", share: 25 },
      ],
    },
  },
  {
    id: "months",
    headline: "Compare one month with another",
    body: "Reports chart your spending over time, so a costly month stands out.",
    card: {
      colors: ["#6D28D9", "#4C1D95"],
      label: "Monthly spending",
      total: "15,500",
      kind: "months",
      months: [
        { name: "Sep", value: "13.2k", share: 74 },
        { name: "Oct", value: "17.8k", share: 100 },
        { name: "Nov", value: "14.1k", share: 79 },
        { name: "Dec", value: "15.5k", share: 87 },
      ],
    },
  },
  {
    id: "lending",
    headline: "Keep track of money you lend",
    body: "Note money you lend or borrow, and set a reminder so it is not forgotten.",
    card: {
      colors: ["#0F766E", "#134E4A"],
      label: "To receive",
      total: "8,000",
      kind: "lines",
      lines: [
        { name: "Lent to a friend", value: "5,000" },
        { name: "Lent to a flatmate", value: "3,000" },
        { name: "You borrowed from family", value: "2,500" },
      ],
    },
  },
];
