import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CategoryStat } from "../types";
import { formatMajorMoney } from "../utils/format";

interface CategoryChartProps {
  data: CategoryStat[];
  currencySymbol: string;
}

export function CategoryChart({ data, currencySymbol }: CategoryChartProps) {
  return (
    <div className="rounded-[8px] border border-[#26292E] bg-[#141619] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[14px] font-medium text-[#F2F4F7]">Витрати за категоріями</h2>
        <span className="text-[12px] text-[#6B7280] tabular-nums">
          {data.length} катег.
        </span>
      </div>

      {data.length === 0 ? (
        <div className="flex h-[240px] items-center justify-center text-[13px] text-[#6B7280]">
          Немає даних за категоріями
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="h-[145px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.slice(0, 6)}
                layout="vertical"
                margin={{ top: 0, right: 8, left: 4, bottom: 0 }}
              >
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={136}
                  tick={{ fill: "#9CA3AF", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "#1A1D21" }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const item = payload[0].payload as CategoryStat;
                    return (
                      <div className="rounded-[6px] border border-[#26292E] bg-[#1A1D21] px-3 py-2 text-[12px] shadow-sm">
                        <div className="font-medium text-[#F2F4F7]">{item.category}</div>
                        <div className="mt-1 text-[#9CA3AF] tabular-nums">
                          {formatMajorMoney(item.amount, currencySymbol)} ({item.percent}%) · {item.count} оп.
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="amount" fill="#3B82F6" radius={[0, 3, 3, 0]} barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="border-t border-[#26292E] pt-2.5 space-y-1.5 max-h-[100px] overflow-y-auto pr-1">
            {data.map((cat) => (
              <div
                key={cat.category}
                className="flex items-center justify-between text-[12px]"
              >
                <span className="truncate text-[#9CA3AF] pr-2">{cat.category}</span>
                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  <span className="text-[#F2F4F7] font-medium">
                    {formatMajorMoney(cat.amount, currencySymbol)}
                  </span>
                  <span className="w-11 text-right text-[#6B7280]">{cat.percent}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
