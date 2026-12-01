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
import { ShieldCheck } from 'lucide-react';
import { ChartCard } from './ChartCard';
import { useChartTheme } from '../../hooks/useChartTheme';
import { formatNumber } from '../../utils/formatters';

function DecisionXAxisTick({ x, y, payload, fill }) {
  const raw = String(payload?.value || '');
  const lines = raw === 'REQUIRE_APPROVAL' ? ['REQUIRE', 'APPROVAL'] : [raw];
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={0} textAnchor="middle" fill={fill} fontSize={12}>
        {lines.map((line, index) => (
          <tspan key={line} x={0} dy={index === 0 ? 14 : 14}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}

export function DecisionBreakdownChart({ data = [], isLoading = false, error = null, onRetry }) {
  const chartTheme = useChartTheme();
  const total = data.reduce((acc, d) => acc + (d.count || 0), 0);

  const colorByKey = {
    allow: chartTheme.allow,
    deny: chartTheme.danger,
    require_approval: chartTheme.warn,
  };

  return (
    <ChartCard
      title="Allow vs Deny Decisions"
      description="Total recorded audit decisions across all policies"
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      isEmpty={total === 0}
      emptyIcon={ShieldCheck}
      emptyTitle="No policy decisions recorded yet"
      emptyDescription="Policy evaluation and execution decisions from the gateway will appear here."
      footer={
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 tabular-nums">
          {data.map((entry) => (
            <span key={entry.key} className="inline-flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: colorByKey[entry.key] || chartTheme.info }}
                aria-hidden="true"
              />
              <span className="font-mono text-ink-secondary">{entry.name}:</span>
              <span className="font-semibold text-ink">{formatNumber(entry.count)}</span>
            </span>
          ))}
        </div>
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 16, left: -12, bottom: 12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
          <XAxis
            dataKey="name"
            interval={0}
            height={42}
            tick={<DecisionXAxisTick fill={chartTheme.axis} />}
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
            name="Decisions"
            radius={[4, 4, 0, 0]}
            maxBarSize={52}
            isAnimationActive={false}
          >
            {data.map((entry) => (
              <Cell key={entry.key} fill={colorByKey[entry.key] || chartTheme.info} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
