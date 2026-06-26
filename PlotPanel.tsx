import Plot from 'react-plotly.js';
import type { Config, Data, Layout } from 'plotly.js';
import type { AnalysisResult, PlotKind } from '../types';

const palette = ['#4de8ff', '#a78bfa', '#fb7185', '#fbbf24', '#34d399', '#60a5fa'];

const config: Partial<Config> = {
  responsive: true,
  displaylogo: false,
  scrollZoom: true,
  toImageButtonOptions: { format: 'png', filename: 'controllab-plot', height: 900, width: 1400, scale: 2 },
  modeBarButtonsToRemove: ['lasso2d', 'select2d'],
};

function baseLayout(title: string): Partial<Layout> {
  return {
    title: { text: title, font: { size: 16, color: '#dcecff' }, x: 0.03 },
    autosize: true,
    margin: { l: 65, r: 24, t: 58, b: 58 },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(5,13,27,0.46)',
    font: { color: '#9fb2c8', family: 'Inter, ui-sans-serif, system-ui' },
    hoverlabel: { bgcolor: '#0b1728', bordercolor: '#2b405a', font: { color: '#ecf8ff' } },
    legend: { orientation: 'h', y: 1.08, x: 0.02, bgcolor: 'rgba(0,0,0,0)' },
    xaxis: { gridcolor: 'rgba(125,154,185,.13)', zerolinecolor: 'rgba(125,154,185,.30)', linecolor: '#33465c' },
    yaxis: { gridcolor: 'rgba(125,154,185,.13)', zerolinecolor: 'rgba(125,154,185,.30)', linecolor: '#33465c' },
  };
}

function rootTraces(results: AnalysisResult[]): Data[] {
  const traces: Data[] = [];
  results.forEach((result, systemIndex) => {
    const color = palette[systemIndex % palette.length];
    result.root_locus.branches.forEach((branch, branchIndex) => {
      traces.push({
        type: 'scattergl', mode: 'lines', x: branch.real, y: branch.imag,
        line: { color, width: 1.8 }, opacity: results.length > 1 ? 0.72 : 0.9,
        name: result.name, legendgroup: result.name, showlegend: branchIndex === 0,
        hovertemplate: `${result.name}<br>σ=%{x:.4g}<br>jω=%{y:.4g}<extra></extra>`,
      });
    });
    traces.push({
      type: 'scatter', mode: 'markers',
      x: result.poles_zeros.open_loop_poles.map((point) => point.real),
      y: result.poles_zeros.open_loop_poles.map((point) => point.imag),
      marker: { symbol: 'x', size: 11, color, line: { width: 2, color } },
      name: `${result.name} poles`, legendgroup: result.name, showlegend: false,
    });
    traces.push({
      type: 'scatter', mode: 'markers',
      x: result.poles_zeros.open_loop_zeros.map((point) => point.real),
      y: result.poles_zeros.open_loop_zeros.map((point) => point.imag),
      marker: { symbol: 'circle-open', size: 11, color, line: { width: 2, color } },
      name: `${result.name} zeros`, legendgroup: result.name, showlegend: false,
    });
    traces.push({
      type: 'scatter', mode: 'markers',
      x: result.root_locus.selected_poles.map((point) => point.real),
      y: result.root_locus.selected_poles.map((point) => point.imag),
      marker: { symbol: 'diamond', size: 9, color: '#ffffff', line: { color, width: 2 } },
      name: `${result.name} @ K=${result.root_locus.selected_gain}`, legendgroup: result.name,
    });
  });
  return traces;
}

function bodeTraces(results: AnalysisResult[]): Data[] {
  const traces: Data[] = [];
  results.forEach((result, index) => {
    const color = palette[index % palette.length];
    traces.push({
      type: 'scattergl', mode: 'lines', x: result.bode.omega, y: result.bode.magnitude_db,
      xaxis: 'x', yaxis: 'y', name: `${result.name} magnitude`, legendgroup: result.name,
      line: { color, width: 2 }, hovertemplate: 'ω=%{x:.4g}<br>|G|=%{y:.3f} dB<extra></extra>',
    });
    traces.push({
      type: 'scattergl', mode: 'lines', x: result.bode.omega, y: result.bode.phase_deg,
      xaxis: 'x2', yaxis: 'y2', name: `${result.name} phase`, legendgroup: result.name, showlegend: false,
      line: { color, width: 2 }, hovertemplate: 'ω=%{x:.4g}<br>∠G=%{y:.3f}°<extra></extra>',
    });
  });
  return traces;
}

function nyquistTraces(results: AnalysisResult[]): Data[] {
  const traces: Data[] = [];
  results.forEach((result, index) => {
    const color = palette[index % palette.length];
    traces.push({
      type: 'scattergl', mode: 'lines', x: result.nyquist.real, y: result.nyquist.imag,
      name: `${result.name} +ω`, legendgroup: result.name, line: { color, width: 2 },
      hovertemplate: 'Re=%{x:.4g}<br>Im=%{y:.4g}<extra></extra>',
    });
    traces.push({
      type: 'scattergl', mode: 'lines', x: [...result.nyquist.real].reverse(), y: [...result.nyquist.imag].reverse().map((item) => -item),
      name: `${result.name} −ω`, legendgroup: result.name, showlegend: false,
      line: { color, width: 1.4, dash: 'dot' }, opacity: 0.68,
    });
  });
  traces.push({ type: 'scatter', mode: 'markers', x: [-1], y: [0], name: 'Critical point', marker: { symbol: 'x', size: 13, color: '#fb7185' } });
  return traces;
}

function nicholsTraces(results: AnalysisResult[]): Data[] {
  return results.map((result, index) => ({
    type: 'scattergl', mode: 'lines', x: result.nichols.phase_deg, y: result.nichols.magnitude_db,
    name: result.name, line: { color: palette[index % palette.length], width: 2 },
    hovertemplate: 'Phase=%{x:.3f}°<br>Magnitude=%{y:.3f} dB<extra></extra>',
  }));
}

function timeTraces(results: AnalysisResult[]): Data[] {
  const traces: Data[] = [];
  results.forEach((result, index) => {
    const color = palette[index % palette.length];
    traces.push({
      type: 'scattergl', mode: 'lines', x: result.time_response.time, y: result.time_response.step,
      name: `${result.name} step`, line: { color, width: 2.2 }, legendgroup: result.name,
      hovertemplate: 't=%{x:.4g}<br>y=%{y:.4g}<extra></extra>',
    });
    traces.push({
      type: 'scattergl', mode: 'lines', x: result.time_response.time, y: result.time_response.impulse,
      name: `${result.name} impulse`, line: { color, width: 1.5, dash: 'dot' }, legendgroup: result.name,
      hovertemplate: 't=%{x:.4g}<br>y=%{y:.4g}<extra></extra>',
    });
  });
  return traces;
}

function pzTraces(results: AnalysisResult[]): Data[] {
  const traces: Data[] = [];
  results.forEach((result, index) => {
    const color = palette[index % palette.length];
    traces.push({
      type: 'scatter', mode: 'markers', x: result.poles_zeros.open_loop_poles.map((point) => point.real), y: result.poles_zeros.open_loop_poles.map((point) => point.imag),
      name: `${result.name} open poles`, marker: { symbol: 'x', size: 12, color, line: { color, width: 2 } },
    });
    traces.push({
      type: 'scatter', mode: 'markers', x: result.poles_zeros.open_loop_zeros.map((point) => point.real), y: result.poles_zeros.open_loop_zeros.map((point) => point.imag),
      name: `${result.name} zeros`, marker: { symbol: 'circle-open', size: 12, color, line: { color, width: 2 } },
    });
    traces.push({
      type: 'scatter', mode: 'markers', x: result.poles_zeros.closed_loop_poles.map((point) => point.real), y: result.poles_zeros.closed_loop_poles.map((point) => point.imag),
      name: `${result.name} closed poles`, marker: { symbol: 'diamond', size: 9, color: '#ffffff', line: { color, width: 2 } },
    });
  });
  return traces;
}

function getPlot(kind: Exclude<PlotKind, 'dashboard'>, results: AnalysisResult[]): { data: Data[]; layout: Partial<Layout> } {
  if (kind === 'root') return { data: rootTraces(results), layout: { ...baseLayout('Root locus'), xaxis: { ...baseLayout('').xaxis, title: { text: 'Real axis' }, scaleanchor: 'y' }, yaxis: { ...baseLayout('').yaxis, title: { text: 'Imaginary axis' } } } };
  if (kind === 'bode') return {
    data: bodeTraces(results),
    layout: {
      ...baseLayout('Bode diagram'),
      grid: { rows: 2, columns: 1, pattern: 'independent', roworder: 'top to bottom' },
      xaxis: { type: 'log', domain: [0, 1], anchor: 'y', showticklabels: false, gridcolor: 'rgba(125,154,185,.13)' },
      yaxis: { domain: [0.56, 1], title: { text: 'Magnitude (dB)' }, gridcolor: 'rgba(125,154,185,.13)' },
      xaxis2: { type: 'log', domain: [0, 1], anchor: 'y2', title: { text: 'Frequency (rad/s)' }, gridcolor: 'rgba(125,154,185,.13)' },
      yaxis2: { domain: [0, 0.42], title: { text: 'Phase (deg)' }, gridcolor: 'rgba(125,154,185,.13)' },
    },
  };
  if (kind === 'nyquist') return { data: nyquistTraces(results), layout: { ...baseLayout('Nyquist plot'), xaxis: { ...baseLayout('').xaxis, title: { text: 'Real' }, scaleanchor: 'y' }, yaxis: { ...baseLayout('').yaxis, title: { text: 'Imaginary' } } } };
  if (kind === 'nichols') return { data: nicholsTraces(results), layout: { ...baseLayout('Nichols chart'), xaxis: { ...baseLayout('').xaxis, title: { text: 'Open-loop phase (deg)' } }, yaxis: { ...baseLayout('').yaxis, title: { text: 'Open-loop magnitude (dB)' } } } };
  if (kind === 'time') return { data: timeTraces(results), layout: { ...baseLayout('Time-domain responses'), xaxis: { ...baseLayout('').xaxis, title: { text: 'Time' } }, yaxis: { ...baseLayout('').yaxis, title: { text: 'Amplitude' } } } };
  return { data: pzTraces(results), layout: { ...baseLayout('Pole-zero map'), xaxis: { ...baseLayout('').xaxis, title: { text: 'Real axis' }, scaleanchor: 'y' }, yaxis: { ...baseLayout('').yaxis, title: { text: 'Imaginary axis' } } } };
}

function Chart({ kind, results, compact = false }: { kind: Exclude<PlotKind, 'dashboard'>; results: AnalysisResult[]; compact?: boolean }) {
  const plot = getPlot(kind, results);
  return (
    <Plot
      data={plot.data}
      layout={{ ...plot.layout, height: compact ? 330 : undefined }}
      config={config}
      useResizeHandler
      className="plotly-chart"
      style={{ width: '100%', height: '100%' }}
    />
  );
}

export function PlotPanel({ kind, results }: { kind: PlotKind; results: AnalysisResult[] }) {
  if (results.length === 0) {
    return (
      <div className="empty-plot">
        <div className="empty-orbit"><span /><span /><span /></div>
        <h3>Your control workspace is ready</h3>
        <p>Enter a transfer function and run analysis to generate interactive engineering plots.</p>
      </div>
    );
  }

  if (kind === 'dashboard') {
    return (
      <div className="plot-dashboard">
        {(['root', 'bode', 'nyquist', 'time'] as const).map((plotKind) => (
          <article className="plot-card" key={plotKind}>
            <Chart kind={plotKind} results={results} compact />
          </article>
        ))}
      </div>
    );
  }

  return <div className="single-plot"><Chart kind={kind} results={results} /></div>;
}
