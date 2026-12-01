import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity } from 'lucide-react';
import { ChartCard } from './ChartCard';
import { useChartTheme } from '../../hooks/useChartTheme';

export function SecurityTrendsChart({
  data = [],
  isLoading = false,
  error = null,
  onRetry,
  scopeLabel,
}) {
  const chartTheme = useChartTheme();

  return (
    <ChartCard
      title="Security Event Trends"
      description={scopeLabel || 'Chronological decision activity derived from audit trail timestamps'}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      isEmpty={data.length === 0}
      emptyIcon={Activity}
      emptyTitle="Insufficient historical trend data"
      emptyDescription="Chronological event trends will render once gateway audit activity is recorded."
      footer={
        <span>
          Ordered UTC time buckets ({data.length} {data.length === 1 ? 'interval' : 'intervals'})
        </span>
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
          <XAxis
            dataKey="bucket"
            tick={{ fontSize: 12, fill: chartTheme.axis }}
            minTickGap={20}
            interval="preserveStartEnd"
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 12, fill: chartTheme.axis }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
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
          <Area
            type="linear"
            dataKey="allow"
            name="Allow"
            stroke={chartTheme.allow}
            fill={chartTheme.allow}
            fillOpacity={0.14}
            strokeWidth={2}
            dot={{ r: 2.5 }}
            isAnimationActive={chartTheme.animate}
          />
          <Area
            type="linear"
            dataKey="require_approval"
            name="Approval"
            stroke={chartTheme.warn}
            fill={chartTheme.warn}
            fillOpacity={0.14}
            strokeWidth={2}
            dot={{ r: 2.5 }}
            isAnimationActive={chartTheme.animate}
          />
          <Area
            type="linear"
            dataKey="deny"
            name="Deny"
            stroke={chartTheme.danger}
            fill={chartTheme.danger}
            fillOpacity={0.16}
            strokeWidth={2}
            dot={{ r: 2.5 }}
            isAnimationActive={chartTheme.animate}
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
