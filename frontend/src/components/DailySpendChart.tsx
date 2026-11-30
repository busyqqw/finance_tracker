import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DailyPoint } from "../types";
import { formatMajorMoney } from "../utils/format";

interface DailySpendChartProps {
  data: DailyPoint[];
  currencySymbol: string;
}

export function DailySpendChart({ data, currencySymbol }: DailySpendChartProps) {
  const hasSpend = data.some((d) => d.expense > 0);

  return (
    <div className="rounded-[8px] border border-[#26292E] bg-[#141619] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[14px] font-medium text-[#F2F4F7]">Витрати за днями</h2>
        <span className="text-[12px] text-[#6B7280] tabular-nums">
          {data.length} дн.
        </span>
      </div>

      {data.length === 0 || !hasSpend ? (
        <div className="flex h-[240px] items-center justify-center text-[13px] text-[#6B7280]">
          Немає витрат за обраний період
        </div>
      ) : (
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="#26292E" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: "#6B7280", fontSize: 11 }}
                axisLine={{ stroke: "#26292E" }}
                tickLine={false}
                minTickGap={18}
              />
              <YAxis
                tick={{ fill: "#6B7280", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={66}
                tickFormatter={(val: number) =>
                  val >= 1000 ? `${(val / 1000).toFixed(0)} тис.` : String(val)
                }
              />
              <Tooltip
                cursor={{ fill: "#1A1D21" }}
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const point = payload[0].payload as DailyPoint;
                  return (
                    <div className="rounded-[6px] border border-[#26292E] bg-[#1A1D21] px-3 py-2 text-[12px] shadow-sm">
                      <div className="font-medium text-[#F2F4F7] tabular-nums">{point.date}</div>
                      <div className="mt-1 flex items-center justify-between gap-4 text-[#9CA3AF]">
                        <span>Витрати:</span>
                        <span className="font-medium text-[#EF4444] tabular-nums">
                          {formatMajorMoney(point.expense, currencySymbol)}
                        </span>
                      </div>
                      {point.income > 0 && (
                        <div className="mt-0.5 flex items-center justify-between gap-4 text-[#9CA3AF]">
                          <span>Дохід:</span>
                          <span className="font-medium text-[#22C55E] tabular-nums">
                            {formatMajorMoney(point.income, currencySymbol)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              <Bar dataKey="expense" fill="#3B82F6" radius={[3, 3, 0, 0]} maxBarSize={26} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
