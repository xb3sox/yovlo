"use client";

import { useId } from "react";

import { useTranslation } from "@workspace/i18n";
import { intlLocale } from "@workspace/shared/utils";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  XAxis,
  YAxis,
} from "@workspace/ui-web/chart";

import { useBrowserTimeZone } from "./local-time";

interface TrendChartProps {
  title: string;
  weeks: { end: number; count: number }[];
}

export function TrendChart({ title, weeks }: TrendChartProps) {
  const { i18n } = useTranslation("dashboard");
  const day = new Intl.DateTimeFormat(intlLocale(i18n.language), {
    day: "numeric",
    month: "short",
    timeZone: useBrowserTimeZone(),
  });
  const data = weeks.map((week) => ({ ...week, label: day.format(week.end) }));
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const tick = { fill: "var(--muted-foreground)", fontSize: 11 };

  return (
    <div className="min-w-0" aria-label={title} role="group">
      <ChartContainer
        id={id}
        config={{ count: { label: title, color: "var(--success)" } }}
        dir="ltr"
        className="aspect-auto h-[174px] w-full"
      >
        <AreaChart
          accessibilityLayer
          data={data}
          margin={{ left: -14, right: 8, top: 12, bottom: 0 }}
        >
          <CartesianGrid
            vertical={false}
            stroke="var(--border)"
            strokeDasharray="3 4"
          />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={tick}
            tickMargin={9}
            minTickGap={8}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={tick}
            allowDecimals={false}
            tickCount={4}
            width={34}
            domain={[0, (max: number) => Math.max(max, 1)]}
          />
          <ChartTooltip
            cursor={{ fill: "var(--muted)" }}
            content={<ChartTooltipContent />}
          />
          <Area
            type="linear"
            dataKey="count"
            stroke="var(--color-count)"
            strokeWidth={2.5}
            fill="var(--color-count)"
            fillOpacity={0.12}
            dot={{ r: 3, strokeWidth: 1.5, fill: "var(--card)" }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ChartContainer>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {data.map((week) => (
            <tr key={week.end}>
              <th scope="row">{week.label}</th>
              <td>{week.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
