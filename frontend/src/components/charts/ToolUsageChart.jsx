import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Wrench } from 'lucide-react';
import { ChartCard } from './ChartCard';
import { useChartTheme } from '../../hooks/useChartTheme';
import { formatNumber } from '../../utils/formatters';

export function ToolUsageChart({ data = [], isLoading = false, error = null, onRetry, scopeLabel }) {
  const chartTheme = useChartTheme();

  return (
    <ChartCard
      title="Tool Usage Distribution"
      description={scopeLabel || 'Audit event volume grouped by registered tool and decision'}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      isEmpty={data.length === 0}
      emptyIcon={Wrench}
      emptyTitle="No tool usage recorded"
      emptyDescription="Tool invocation telemetry appears once agents call the gateway."
      footer={
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 tabular-nums">
          {data.slice(0, 5).map((item) => (
            <span key={item.tool} className="inline-flex items-center gap-1.5">
              <span className="font-mono text-ink-secondary">{item.tool}:</span>
              <span className="font-semibold text-ink">{formatNumber(item.total)}</span>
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
            dataKey="tool"
            type="category"
            width={104}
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
          <Legend
            formatter={(value) => (
              <span style={{ color: chartTheme.axis, fontSize: '12px' }}>{value}</span>
            )}
          />
          <Bar
            dataKey="allow"
            name="Allow"
            stackId="a"
            fill={chartTheme.allow}
            isAnimationActive={chartTheme.animate}
          />
          <Bar
            dataKey="require_approval"
            name="Approval"
            stackId="a"
            fill={chartTheme.warn}
            isAnimationActive={chartTheme.animate}
          />
          <Bar
            dataKey="deny"
            name="Deny"
            stackId="a"
            fill={chartTheme.danger}
            radius={[0, 4, 4, 0]}
            isAnimationActive={chartTheme.animate}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
