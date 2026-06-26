import { Activity, Gauge, RadioTower, TimerReset } from 'lucide-react';
import type { AnalysisResult } from '../types';

function value(number: number | null, suffix = '', digits = 3): string {
  if (number === null || !Number.isFinite(number)) return 'N/A';
  return `${Number(number.toPrecision(digits))}${suffix}`;
}

export function MetricsPanel({ analysis }: { analysis: AnalysisResult | null }) {
  const cards = [
    {
      label: 'Closed-loop stability',
      value: analysis?.stability.status ?? 'Not analyzed',
      sub: analysis ? `${analysis.stability.closed_loop_poles.length} closed-loop poles` : 'Run an analysis to begin',
      icon: Activity,
      tone: analysis?.stability.status === 'Stable' ? 'success' : analysis?.stability.status === 'Unstable' ? 'danger' : 'neutral',
    },
    {
      label: 'Phase margin',
      value: value(analysis?.margins.phase_margin_deg ?? null, '°'),
      sub: analysis?.margins.gain_cross_frequency ? `at ${value(analysis.margins.gain_cross_frequency)} rad/s` : 'No crossover found',
      icon: Gauge,
      tone: 'cyan',
    },
    {
      label: 'Gain margin',
      value: value(analysis?.margins.gain_margin_db ?? null, ' dB'),
      sub: analysis?.margins.phase_cross_frequency ? `at ${value(analysis.margins.phase_cross_frequency)} rad/s` : 'No crossover found',
      icon: RadioTower,
      tone: 'violet',
    },
    {
      label: 'Settling time',
      value: value(analysis?.time_response.metrics.settling_time ?? null, ' s'),
      sub: `Overshoot ${value(analysis?.time_response.metrics.overshoot_percent ?? null, '%')}`,
      icon: TimerReset,
      tone: 'amber',
    },
  ];

  return (
    <section className="metrics-grid" aria-label="Analysis summary">
      {cards.map(({ label, value: cardValue, sub, icon: Icon, tone }) => (
        <article className={`metric-card metric-${tone}`} key={label}>
          <div className="metric-icon"><Icon size={18} /></div>
          <div>
            <p>{label}</p>
            <strong>{cardValue}</strong>
            <span>{sub}</span>
          </div>
        </article>
      ))}
    </section>
  );
}
