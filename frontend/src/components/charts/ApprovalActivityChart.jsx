import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckSquare } from 'lucide-react';
import { ChartCard } from './ChartCard';
import { useChartTheme } from '../../hooks/useChartTheme';
import { formatNumber } from '../../utils/formatters';

export function ApprovalActivityChart({ data = [], isLoading = false, error = null, onRetry }) {
  const chartTheme = useChartTheme();
  const total = data.reduce((acc, item) => acc + (item.count || 0), 0);

  const colorByStatus = {
    PENDING: chartTheme.warn,
    EXECUTED: chartTheme.allow,
    APPROVED: chartTheme.info,
    REJECTED: chartTheme.danger,
    EXPIRED: chartTheme.neutral,
    FAILED: chartTheme.critical,
  };

  return (
    <ChartCard
      title="Approval Activity"
      description="Human-in-the-loop approval lifecycle breakdown"
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      isEmpty={total === 0}
      emptyIcon={CheckSquare}
      emptyTitle="No approval requests yet"
      emptyDescription="Sensitive actions gated by REQUIRE_APPROVAL policies will populate this chart."
      footer={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 tabular-nums">
          {data
            .filter((entry) => entry.count > 0)
            .map((entry) => (
              <span key={entry.status} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: colorByStatus[entry.status] || chartTheme.neutral }}
                  aria-hidden="true"
                />
                <span className="font-mono text-ink-secondary">{entry.status}:</span>
                <span className="font-semibold text-ink">{formatNumber(entry.count)}</span>
              </span>
            ))}
        </div>
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fontSize: 12, fill: chartTheme.axis }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            dataKey="status"
            type="category"
            width={88}
            tick={{ fontSize: 12, fill: chartTheme.axis }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: chartTheme.cursor }}
            contentStyle={{
              backgroundColor: chartTheme.tooltipBg,
              borderColor: chartTheme.tooltipBorder,
              borderRadius: '4px',
              fontSize: '12px',
              color: chartTheme.tooltipFg,
            }}
          />
          <Bar
            dataKey="count"
            name="Requests"
            radius={[0, 4, 4, 0]}
            maxBarSize={24}
            isAnimationActive={chartTheme.animate}
          >
            {data.map((entry) => (
              <Cell
                key={entry.status}
                fill={colorByStatus[entry.status] || chartTheme.neutral}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
