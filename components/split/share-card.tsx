/**
 * The picture of a group that gets sent to its members. It is drawn entirely in
 * SVG, so what is previewed is exactly what is exported, and it needs no native
 * module beyond the ones the app already ships. Always light, whatever the
 * theme, and people go by their names: "You" means nothing to whoever receives it.
 */
import { format } from "date-fns";
import type { Ref } from "react";
import Svg, { Circle, G, Path, Rect, Text as SvgText, TSpan } from "react-native-svg";

import { groupSwatch, resolveHue } from "@/components/split/color";
import { SPLIT_ORB } from "@/components/split/orb-icon";
import { AVATAR_COLORS, groupFigures, groupTransfers } from "@/components/split/parts";
import type { SplitGroup } from "@/db/schema/types";
import { formatMoney } from "@/utils/split";

const WIDTH = 360;

const INK = "#111827";
const GREY = "#4B5563";
const GREEN = "#047857";

const HEADER = 190;
const ROW = 60;
const GAP = 8;
const PAID_ROW = 30;
/** Above this many, payments take one line each and payers sit two abreast. */
const ROOMY_LIMIT = 6;
const SLIM_ROW = 36;
const SLIM_GAP = 5;

/** SVG text neither wraps nor truncates, so names are cut to fit. */
const clip = (text: string, max: number) => {
  const letters = Array.from(text.trim());
  return letters.length > max ? `${letters.slice(0, Math.max(1, max - 1)).join("")}…` : letters.join("");
};

/** Cuts a pair of names that share one line, giving a short one's spare room to the other. */
const clipPair = (first: string, second: string, room: number): [string, string] => {
  const half = Math.floor(room / 2);
  const a = clip(first, Math.max(half, room - Array.from(second.trim()).length));
  return [a, clip(second, room - Array.from(a).length)];
};

/** The largest size up to `size` at which a bold figure fits in `width`. */
const fit = (text: string, size: number, width: number) => Math.min(size, width / (text.length * 0.62));

/**
 * Places the payers, two to a row in a big group. One whose figure would leave
 * hardly any of their name takes a whole row.
 */
function placePayers<T extends { member: { name: string }; amount: number }>(paid: T[], currency: string) {
  const two = paid.length > ROOMY_LIMIT;
  let row = 0;
  let column = 0;
  const cells = paid.map((entry) => {
    const text = formatMoney(entry.amount, currency);
    const half = two ? fit(text, 12, 92) : 0;
    const room = Math.floor((124 - text.length * half * 0.62) / 7);
    const wide = !two || room < Math.min(8, Array.from(entry.member.name.trim()).length);
    if (wide && column) {
      row += 1;
      column = 0;
    }
    const cell = { ...entry, text, row, column, wide, size: wide ? fit(text, two ? 12 : 14, 130) : half, room: wide ? 20 : room };
    if (wide || column) {
      row += 1;
      column = 0;
    } else {
      column = 1;
    }
    return cell;
  });
  return { cells, rows: row + column, two };
}

function layout(group: SplitGroup) {
  const { total } = groupFigures(group);
  const transfers = groupTransfers(group);
  const paid = group.members
    .map((member) => ({
      member,
      amount: group.expenses.reduce((sum, e) => (e.paidByMemberId === member.id ? sum + e.amount : sum), 0),
    }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const slim = transfers.length > ROOMY_LIMIT;
  const row = slim ? SLIM_ROW : ROW;
  const step = row + (slim ? SLIM_GAP : GAP);
  const payers = placePayers(paid, group.currency);
  const rowsTop = HEADER + 48;
  const rowsHeight = Math.max(1, transfers.length) * step - (step - row);
  const paidTop = rowsTop + rowsHeight + 42;
  const paidHeight = paid.length ? payers.rows * PAID_ROW + 16 : 0;
  const end = paid.length ? paidTop + paidHeight : rowsTop + rowsHeight;
  return { total, transfers, payers, slim, step, rowsTop, paidTop, paidHeight, footer: end + 32, height: end + 52 };
}

export function ShareCard({ group, width, svgRef }: { group: SplitGroup; width: number; svgRef: Ref<Svg> }) {
  const hue = resolveHue(groupSwatch(group.id, !!group.closedAt), false);
  const { total, transfers, payers, slim, step, rowsTop, paidTop, paidHeight, footer, height } = layout(group);
  const money = (amount: number) => formatMoney(amount, group.currency);
  const person = (id: number) => {
    const index = group.members.findIndex((m) => m.id === id);
    return { name: group.members[index]?.name ?? "Someone", color: AVATAR_COLORS[Math.max(0, index) % AVATAR_COLORS.length] };
  };
  const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? "?";
  const totalText = money(total);
  const people = `${group.members.length} ${group.members.length === 1 ? "person" : "people"}`;

  return (
    <Svg ref={svgRef} width={width} height={(width * height) / WIDTH} viewBox={`0 0 ${WIDTH} ${height}`}>
      <Rect x={0} y={0} width={WIDTH} height={height} fill={hue.page} />

      <Path d={`M0 0H${WIDTH}V${HEADER - 28}Q${WIDTH} ${HEADER} ${WIDTH - 28} ${HEADER}H28Q0 ${HEADER} 0 ${HEADER - 28}Z`} fill={hue.soft} />
      <Circle cx={338} cy={22} r={62} fill={hue.main} fillOpacity={0.12} />
      <Circle cx={318} cy={50} r={17} fill={hue.main} />
      <Circle cx={282} cy={22} r={8} fill="none" stroke={hue.main} strokeOpacity={0.35} strokeWidth={4} />

      <Circle cx={36} cy={36} r={16} fill={hue.main} />
      <G transform="translate(25 25) scale(0.92)">
        <G transform="rotate(-45 12 12)">
          <Path d="M4.25 11a9 9 0 0 1 18 0Z" fill="#FFFFFF" />
          <Path d="M1.75 13a9 9 0 0 0 18 0Z" fill="#FFFFFF" fillOpacity={0.5} />
        </G>
      </G>
      <SvgText x={62} y={41} fill={hue.main} fontSize={14} fontWeight="bold">{SPLIT_ORB.name}</SvgText>

      <SvgText x={20} y={94} fill={INK} fontSize={22} fontWeight="bold">{clip(group.name, 24)}</SvgText>
      <SvgText x={20} y={142} fill={INK} fontSize={fit(totalText, 42, 320)} fontWeight="800">{totalText}</SvgText>
      <SvgText x={20} y={166} fill={GREY} fontSize={13} fontWeight="600">{`Total spent by ${people}`}</SvgText>

      <SvgText x={20} y={HEADER + 32} fill={hue.main} fontSize={16} fontWeight="bold">
        {transfers.length ? "Who pays who" : "All settled"}
      </SvgText>

      {transfers.length === 0 && (
        <G>
          <Rect x={16} y={rowsTop} width={328} height={ROW} rx={18} fill={hue.card} />
          <SvgText x={180} y={rowsTop + 35} fill={GREEN} fontSize={15} fontWeight="bold" textAnchor="middle">
            Nobody owes anything
          </SvgText>
        </G>
      )}

      {transfers.map((transfer, index) => {
        const y = rowsTop + index * step;
        const from = person(transfer.fromMemberId);
        const to = person(transfer.toMemberId);
        const amount = money(transfer.amount);
        const key = `${transfer.fromMemberId}-${transfer.toMemberId}`;
        if (slim) {
          const figure = fit(amount, 14, 120);
          // Room for both names in 13pt, less the arrow between them
          const [payer, payee] = clipPair(from.name, to.name, Math.floor((270 - amount.length * figure * 0.62) / 7.6) - 3);
          return (
            <G key={key}>
              <Rect x={16} y={y} width={328} height={SLIM_ROW} rx={12} fill={hue.card} />
              <Circle cx={36} cy={y + 18} r={11} fill={from.color} />
              <SvgText x={36} y={y + 22} fill="#FFFFFF" fontSize={11} fontWeight="bold" textAnchor="middle">{initial(from.name)}</SvgText>
              <SvgText x={54} y={y + 23} fill={INK} fontSize={13} fontWeight="bold">
                {payer}
                <TSpan fill={GREY} fontWeight="normal">{" → "}</TSpan>
                <TSpan fill={INK} fontWeight="bold">{payee}</TSpan>
              </SvgText>
              <SvgText x={332} y={y + 23} fill={GREEN} fontSize={figure} fontWeight="800" textAnchor="end">{amount}</SvgText>
            </G>
          );
        }
        const size = fit(amount, 18, 150);
        // What is left between the initial and the figure, in 15pt letters
        const room = Math.floor((328 - 70 - amount.length * size * 0.62) / 9);
        return (
          <G key={key}>
            <Rect x={16} y={y} width={328} height={ROW} rx={18} fill={hue.card} />
            <Circle cx={46} cy={y + 30} r={17} fill={from.color} />
            <SvgText x={46} y={y + 35} fill="#FFFFFF" fontSize={14} fontWeight="bold" textAnchor="middle">
              {initial(from.name)}
            </SvgText>
            <SvgText x={72} y={y + 27} fill={INK} fontSize={15} fontWeight="bold">{clip(from.name, room)}</SvgText>
            <SvgText x={72} y={y + 45} fill={GREY} fontSize={13}>
              {"pays "}
              <TSpan fill={INK} fontWeight="bold">{clip(to.name, room)}</TSpan>
            </SvgText>
            <SvgText x={328} y={y + 36} fill={GREEN} fontSize={size} fontWeight="800" textAnchor="end">{amount}</SvgText>
          </G>
        );
      })}

      {payers.cells.length > 0 && (
        <G>
          <SvgText x={20} y={paidTop - 12} fill={hue.main} fontSize={16} fontWeight="bold">Who paid</SvgText>
          <Rect x={16} y={paidTop} width={328} height={paidHeight} rx={18} fill={hue.card} />
          {payers.cells.map(({ member, text, row, column, wide, size, room }) => {
            const { two } = payers;
            const x = 16 + column * 164;
            const y = paidTop + 8 + row * PAID_ROW;
            const right = !two ? 328 : wide ? 332 : x + 152;
            return (
              <G key={member.id}>
                <Circle cx={x + (two ? 16 : 20)} cy={y + 15} r={two ? 4 : 5} fill={person(member.id).color} />
                <SvgText x={x + (two ? 25 : 34)} y={y + 20} fill={INK} fontSize={two ? 12 : 14}>{clip(member.name, room)}</SvgText>
                <SvgText x={right} y={y + 20} fill={INK} fontSize={size} fontWeight="bold" textAnchor="end">{text}</SvgText>
              </G>
            );
          })}
        </G>
      )}

      <SvgText x={180} y={footer} fill={GREY} fontSize={11} textAnchor="middle">
        {`Made with ${SPLIT_ORB.name} · ${format(new Date(), "d MMM yyyy")}`}
      </SvgText>
    </Svg>
  );
}
