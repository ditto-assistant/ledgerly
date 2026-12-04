import type { RevenueMonth } from "@ledgerly/contract";
import { formatCents, formatMonth } from "@/lib/format";

/** Grouped bars: invoiced vs paid per month. Plain SVG, no chart library. */
export function RevenueChart({ months }: { months: RevenueMonth[] }) {
  const max = Math.max(1, ...months.flatMap((m) => [m.invoicedCents, m.paidCents]));
  const width = 720;
  const height = 260;
  const pad = { top: 16, bottom: 32, left: 8, right: 8 };
  const slot = (width - pad.left - pad.right) / Math.max(1, months.length);
  const bar = Math.min(28, slot / 3);
  const y = (v: number) => pad.top + (height - pad.top - pad.bottom) * (1 - v / max);

  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Invoiced and paid revenue by month" className="w-full">
        <line x1={pad.left} x2={width - pad.right} y1={height - pad.bottom} y2={height - pad.bottom} stroke="#d6d3d1" />
        {months.map((m, i) => {
          const x = pad.left + slot * i + slot / 2;
          return (
            <g key={m.month}>
              <rect x={x - bar - 2} y={y(m.invoicedCents)} width={bar} height={height - pad.bottom - y(m.invoicedCents)} rx={3} fill="#99f6e4">
                <title>{`${formatMonth(m.month)} invoiced ${formatCents(m.invoicedCents)}`}</title>
              </rect>
              <rect x={x + 2} y={y(m.paidCents)} width={bar} height={height - pad.bottom - y(m.paidCents)} rx={3} fill="#0f766e">
                <title>{`${formatMonth(m.month)} paid ${formatCents(m.paidCents)}`}</title>
              </rect>
              <text x={x} y={height - 10} textAnchor="middle" className="fill-stone-500 text-[11px]">
                {formatMonth(m.month)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex gap-4 text-xs text-stone-500">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#99f6e4]" />Invoiced</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#0f766e]" />Paid</span>
      </figcaption>
    </figure>
  );
}
