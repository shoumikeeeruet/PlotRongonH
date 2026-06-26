import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  ChevronDown,
  CircleDot,
  Cloud,
  Copy,
  Cpu,
  Download,
  FileDown,
  FileJson,
  Gauge,
  GitCompareArrows,
  Import,
  LoaderCircle,
  Moon,
  Orbit,
  Plus,
  RadioTower,
  RefreshCw,
  Save,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { api, API_BASE } from './api';
import { MetricsPanel } from './components/MetricsPanel';
import { PlotPanel } from './components/PlotPanel';
import { PoleZeroEditor } from './components/PoleZeroEditor';
import type { ComplexPoint, PlotKind, SystemRequest, WorkspaceSystem } from './types';

const uid = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;

function defaultRequest(index = 1): SystemRequest {
  return {
    name: `System ${index}`,
    numerator: [1],
    denominator: [1, 3, 2],
    gain: 1,
    feedback: 1,
    sample_time: null,
    response_loop: 'closed',
    pid: { enabled: false, kp: 1, ki: 0, kd: 0 },
    settings: {
      frequency_min: 0.01,
      frequency_max: 100,
      frequency_points: 700,
      time_end: null,
      time_points: 700,
      root_locus_gain_min: 0,
      root_locus_gain_max: 100,
      root_locus_points: 450,
    },
  };
}

function parseCoefficients(text: string): number[] | null {
  const pieces = text.split(/[ ,;]+/).filter(Boolean);
  if (!pieces.length) return null;
  const values = pieces.map(Number);
  if (values.some((value) => !Number.isFinite(value)) || values.every((value) => value === 0)) return null;
  return values;
}

function CoefficientInput({ label, values, onCommit }: { label: string; values: number[]; onCommit: (values: number[]) => void }) {
  const [text, setText] = useState(values.join(', '));
  const [invalid, setInvalid] = useState(false);

  useEffect(() => setText(values.join(', ')), [values]);

  const commit = () => {
    const parsed = parseCoefficients(text);
    if (!parsed) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onCommit(parsed);
  };

  return (
    <label className={`field ${invalid ? 'field-invalid' : ''}`}>
      <span>{label}</span>
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => { if (event.key === 'Enter') { commit(); event.currentTarget.blur(); } }}
        spellCheck={false}
      />
      {invalid && <small>Use comma-separated numeric coefficients.</small>}
    </label>
  );
}

function NumericField({ label, value, onChange, min, step = 'any', nullable = false }: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  step?: number | 'any';
  nullable?: boolean;
}) {
  return (
    <label className="field compact-field">
      <span>{label}</span>
      <input
        type="number"
        value={value ?? ''}
        min={min}
        step={step}
        placeholder={nullable ? 'Auto' : undefined}
        onChange={(event) => {
          if (nullable && event.target.value === '') onChange(null);
          else {
            const parsed = Number(event.target.value);
            if (Number.isFinite(parsed)) onChange(parsed);
          }
        }}
      />
    </label>
  );
}

const plotTabs: Array<{ id: PlotKind; label: string; icon: typeof Orbit }> = [
  { id: 'dashboard', label: 'Dashboard', icon: Boxes },
  { id: 'root', label: 'Root locus', icon: Orbit },
  { id: 'bode', label: 'Bode', icon: BarChart3 },
  { id: 'nyquist', label: 'Nyquist', icon: CircleDot },
  { id: 'nichols', label: 'Nichols', icon: Waves },
  { id: 'time', label: 'Time response', icon: Activity },
  { id: 'pz', label: 'Pole-zero', icon: RadioTower },
];

function App() {
  const [systems, setSystems] = useState<WorkspaceSystem[]>(() => [{ id: uid(), request: defaultRequest(), analysis: null }]);
  const [activeId, setActiveId] = useState('');
  const [plotKind, setPlotKind] = useState<PlotKind>('dashboard');
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tuning, setTuning] = useState(false);
  const [online, setOnline] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => (localStorage.getItem('controllab-theme') as 'dark' | 'light') || 'dark');
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [zpkOpen, setZpkOpen] = useState(false);
  const [editorPoles, setEditorPoles] = useState<ComplexPoint[]>([]);
  const [editorZeros, setEditorZeros] = useState<ComplexPoint[]>([]);
  const [zpkDirty, setZpkDirty] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!activeId && systems[0]) setActiveId(systems[0].id);
  }, [activeId, systems]);

  const active = systems.find((system) => system.id === activeId) || systems[0];
  const activeIndex = systems.findIndex((system) => system.id === active?.id);

  const showToast = (type: 'success' | 'error' | 'info', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4200);
  };

  const updateActiveRequest = (patch: Partial<SystemRequest> | ((current: SystemRequest) => SystemRequest)) => {
    if (!active) return;
    setSystems((current) => current.map((system) => {
      if (system.id !== active.id) return system;
      const request = typeof patch === 'function' ? patch(system.request) : { ...system.request, ...patch };
      return { ...system, request };
    }));
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('controllab-theme', theme);
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const healthy = await api.health();
      if (!cancelled) setOnline(healthy);
    };
    void check();
    const interval = window.setInterval(check, 12_000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, []);

  const analyzeActive = async (quiet = false) => {
    if (!active) return;
    setBusy(true);
    try {
      const analysis = await api.analyze(active.request);
      setSystems((current) => current.map((system) => system.id === active.id ? { ...system, analysis } : system));
      setEditorPoles(analysis.poles_zeros.open_loop_poles);
      setEditorZeros(analysis.poles_zeros.open_loop_zeros);
      if (!quiet) showToast('success', `${active.request.name} analyzed successfully.`);
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'Analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  const analyzeAll = async () => {
    setBusy(true);
    try {
      const results = await api.analyzeBatch(systems.map((system) => system.request));
      setSystems((current) => current.map((system, index) => ({ ...system, analysis: results[index] || null })));
      setCompare(true);
      showToast('success', `${results.length} systems analyzed for comparison.`);
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'Comparison failed.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!active?.analysis || busy) return;
    const timer = window.setTimeout(() => void analyzeActive(true), 320);
    return () => window.clearTimeout(timer);
    // Reanalyze only for instant design controls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.request.gain, active?.request.feedback, active?.request.pid.kp, active?.request.pid.ki, active?.request.pid.kd, active?.request.pid.enabled]);

  useEffect(() => {
    if (!zpkDirty || !active) return;
    const timer = window.setTimeout(async () => {
      try {
        const converted = await api.zpkToTf(editorZeros, editorPoles);
        updateActiveRequest((request) => ({ ...request, numerator: converted.numerator, denominator: converted.denominator }));
        setZpkDirty(false);
      } catch (error) {
        showToast('error', error instanceof Error ? error.message : 'Pole-zero conversion failed.');
      }
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorPoles, editorZeros, zpkDirty]);

  const addSystem = () => {
    const system: WorkspaceSystem = { id: uid(), request: defaultRequest(systems.length + 1), analysis: null };
    setSystems((current) => [...current, system]);
    setActiveId(system.id);
    setCompare(false);
  };

  const duplicateSystem = () => {
    if (!active) return;
    const duplicate: WorkspaceSystem = {
      id: uid(),
      request: { ...structuredClone(active.request), name: `${active.request.name} copy` },
      analysis: active.analysis ? structuredClone(active.analysis) : null,
    };
    setSystems((current) => [...current, duplicate]);
    setActiveId(duplicate.id);
  };

  const removeSystem = (id: string) => {
    if (systems.length === 1) return;
    const next = systems.filter((system) => system.id !== id);
    setSystems(next);
    if (activeId === id) setActiveId(next[0].id);
  };

  const exportProject = () => {
    const payload = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), systems: systems.map(({ id, request }) => ({ id, request })) }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'controllab-project.json';
    anchor.click();
    URL.revokeObjectURL(url);
    showToast('success', 'Project file exported.');
  };

  const importProject = async (file: File) => {
    try {
      const payload = JSON.parse(await file.text()) as { systems?: Array<{ id?: string; request: SystemRequest }> };
      if (!payload.systems?.length) throw new Error('This project file does not contain systems.');
      const imported = payload.systems.slice(0, 6).map((item) => ({ id: item.id || uid(), request: item.request, analysis: null }));
      setSystems(imported);
      setActiveId(imported[0].id);
      setCompare(false);
      showToast('success', `${imported.length} systems imported.`);
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'Project import failed.');
    }
  };

  const tunePid = async (objective: 'balanced' | 'fast' | 'low_overshoot') => {
    if (!active) return;
    setTuning(true);
    showToast('info', 'PID optimization is running in the analysis engine.');
    try {
      const result = await api.tunePid(active.request, objective);
      updateActiveRequest((request) => ({ ...request, pid: { enabled: true, kp: result.kp, ki: result.ki, kd: result.kd } }));
      showToast('success', `PID tuned: Kp ${result.kp.toPrecision(4)}, Ki ${result.ki.toPrecision(4)}, Kd ${result.kd.toPrecision(4)}.`);
      window.setTimeout(() => void analyzeActive(true), 100);
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'PID tuning failed.');
    } finally {
      setTuning(false);
    }
  };

  const plottedResults = useMemo(() => {
    if (compare) return systems.map((system) => system.analysis).filter((analysis): analysis is NonNullable<typeof analysis> => analysis !== null);
    return active?.analysis ? [active.analysis] : [];
  }, [active?.analysis, compare, systems]);

  if (!active) return null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><Orbit size={24} /><span /></div>
          <div>
            <strong>ControlLab</strong>
            <span>Studio</span>
          </div>
          <em>CLASSICAL CONTROL DESIGN</em>
        </div>

        <div className="topbar-actions">
          <div className={`engine-status ${online ? 'online' : 'offline'}`} title={`API: ${API_BASE}`}>
            <span /> {online ? (window.controlLab?.desktop ? 'Desktop engine' : 'Analysis engine online') : 'Engine unavailable'}
          </div>
          <button className="top-button" onClick={() => importRef.current?.click()}><Import size={16} /> Import</button>
          <button className="top-button" onClick={exportProject}><Save size={16} /> Save project</button>
          <button className="icon-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="Toggle theme">
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <input ref={importRef} type="file" accept="application/json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void importProject(file); event.target.value = ''; }} />
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <section className="sidebar-section systems-section">
            <div className="section-heading">
              <div><span>WORKSPACE</span><strong>Systems</strong></div>
              <button className="icon-button small" onClick={addSystem} disabled={systems.length >= 6} title="Add system"><Plus size={16} /></button>
            </div>
            <div className="system-list">
              {systems.map((system, index) => (
                <button key={system.id} className={`system-item ${system.id === active.id ? 'active' : ''}`} onClick={() => { setActiveId(system.id); setCompare(false); }}>
                  <span className={`system-dot color-${index % 6}`} />
                  <div><strong>{system.request.name}</strong><small>{system.analysis?.stability.status || 'Not analyzed'}</small></div>
                  {systems.length > 1 && <span className="remove-system" role="button" tabIndex={0} onClick={(event) => { event.stopPropagation(); removeSystem(system.id); }}><X size={13} /></span>}
                </button>
              ))}
            </div>
            <div className="system-actions">
              <button onClick={duplicateSystem}><Copy size={14} /> Duplicate</button>
              <button className={compare ? 'active' : ''} onClick={() => setCompare((value) => !value)}><GitCompareArrows size={14} /> Compare</button>
            </div>
          </section>

          <section className="sidebar-section input-section">
            <div className="section-heading">
              <div><span>MODEL</span><strong>System definition</strong></div>
              <Cpu size={17} />
            </div>
            <label className="field">
              <span>System name</span>
              <input value={active.request.name} onChange={(event) => updateActiveRequest({ name: event.target.value })} />
            </label>
            <CoefficientInput label="Numerator coefficients" values={active.request.numerator} onCommit={(numerator) => updateActiveRequest({ numerator })} />
            <CoefficientInput label="Denominator coefficients" values={active.request.denominator} onCommit={(denominator) => updateActiveRequest({ denominator })} />
            <p className="field-hint">Descending powers: <code>1, 3, 2</code> represents s² + 3s + 2.</p>

            <div className="segmented">
              <button className={active.request.sample_time === null ? 'active' : ''} onClick={() => updateActiveRequest({ sample_time: null })}>Continuous</button>
              <button className={active.request.sample_time !== null ? 'active' : ''} onClick={() => updateActiveRequest({ sample_time: active.request.sample_time || 0.1 })}>Discrete</button>
            </div>
            {active.request.sample_time !== null && <NumericField label="Sample time (s)" value={active.request.sample_time} min={0.000001} onChange={(sample_time) => updateActiveRequest({ sample_time: sample_time || 0.1 })} />}
          </section>

          <section className="sidebar-section gain-section">
            <div className="gain-label">
              <div><span>Loop gain</span><strong>K = {active.request.gain.toPrecision(4)}</strong></div>
              <Zap size={18} />
            </div>
            <input
              className="gain-slider"
              type="range"
              min={active.request.settings.root_locus_gain_min}
              max={active.request.settings.root_locus_gain_max}
              step={(active.request.settings.root_locus_gain_max - active.request.settings.root_locus_gain_min) / 500}
              value={active.request.gain}
              onChange={(event) => updateActiveRequest({ gain: Number(event.target.value) })}
            />
            <div className="range-labels"><span>{active.request.settings.root_locus_gain_min}</span><span>{active.request.settings.root_locus_gain_max}</span></div>
            <div className="two-column-fields">
              <NumericField label="Exact K" value={active.request.gain} min={0} onChange={(gain) => updateActiveRequest({ gain: Math.max(0, gain || 0) })} />
              <NumericField label="Feedback H" value={active.request.feedback} min={0} onChange={(feedback) => updateActiveRequest({ feedback: Math.max(0, feedback || 0) })} />
            </div>
          </section>

          <section className="sidebar-section pid-section">
            <div className="toggle-row">
              <div><span>CONTROLLER</span><strong>PID design</strong></div>
              <label className="switch"><input type="checkbox" checked={active.request.pid.enabled} onChange={(event) => updateActiveRequest((request) => ({ ...request, pid: { ...request.pid, enabled: event.target.checked } }))} /><span /></label>
            </div>
            {active.request.pid.enabled && (
              <>
                <div className="three-column-fields">
                  <NumericField label="Kp" value={active.request.pid.kp} min={0} onChange={(kp) => updateActiveRequest((request) => ({ ...request, pid: { ...request.pid, kp: kp || 0 } }))} />
                  <NumericField label="Ki" value={active.request.pid.ki} min={0} onChange={(ki) => updateActiveRequest((request) => ({ ...request, pid: { ...request.pid, ki: ki || 0 } }))} />
                  <NumericField label="Kd" value={active.request.pid.kd} min={0} onChange={(kd) => updateActiveRequest((request) => ({ ...request, pid: { ...request.pid, kd: kd || 0 } }))} />
                </div>
                <div className="autotune-row">
                  <span><Sparkles size={14} /> Auto-tune</span>
                  <button disabled={tuning} onClick={() => void tunePid('balanced')}>Balanced</button>
                  <button disabled={tuning} onClick={() => void tunePid('fast')}>Fast</button>
                  <button disabled={tuning} onClick={() => void tunePid('low_overshoot')}>Low OS</button>
                </div>
              </>
            )}
          </section>

          <section className="sidebar-section collapsible">
            <button className="collapse-button" onClick={() => setAdvancedOpen((value) => !value)}>
              <span><Settings2 size={16} /> Analysis ranges</span><ChevronDown size={16} className={advancedOpen ? 'rotated' : ''} />
            </button>
            {advancedOpen && (
              <div className="advanced-grid">
                <NumericField label="ω minimum" value={active.request.settings.frequency_min} min={1e-9} onChange={(value) => updateActiveRequest((request) => ({ ...request, settings: { ...request.settings, frequency_min: value || 0.01 } }))} />
                <NumericField label="ω maximum" value={active.request.settings.frequency_max} min={1e-8} onChange={(value) => updateActiveRequest((request) => ({ ...request, settings: { ...request.settings, frequency_max: value || 100 } }))} />
                <NumericField label="K locus max" value={active.request.settings.root_locus_gain_max} min={0.001} onChange={(value) => updateActiveRequest((request) => ({ ...request, settings: { ...request.settings, root_locus_gain_max: value || 100 } }))} />
                <NumericField label="Time end" value={active.request.settings.time_end} min={0.001} nullable onChange={(value) => updateActiveRequest((request) => ({ ...request, settings: { ...request.settings, time_end: value } }))} />
              </div>
            )}
          </section>

          <div className="primary-actions">
            <button className="analyze-button" onClick={() => void analyzeActive()} disabled={busy || !online}>
              {busy ? <LoaderCircle className="spin" size={18} /> : <Gauge size={18} />} Analyze system
            </button>
            <button className="compare-button" onClick={() => void analyzeAll()} disabled={busy || !online || systems.length < 2} title="Analyze every system">
              <GitCompareArrows size={18} />
            </button>
          </div>
        </aside>

        <main className="main-panel">
          <div className="main-heading">
            <div>
              <span className="eyebrow">ACTIVE MODEL · {active.request.sample_time === null ? 'CONTINUOUS TIME' : `DISCRETE · Ts ${active.request.sample_time}s`}</span>
              <h1>{compare ? 'Multi-system comparison' : active.request.name}</h1>
              <p>{compare ? `${plottedResults.length} analyzed systems overlaid` : `G(s) numerator [${active.request.numerator.join(', ')}] · denominator [${active.request.denominator.join(', ')}]`}</p>
            </div>
            <div className="main-actions">
              <button onClick={() => setZpkOpen((value) => !value)} className={zpkOpen ? 'active' : ''}><SlidersHorizontal size={16} /> Pole-zero designer</button>
              <button onClick={() => active.analysis && api.downloadReport(active.request).catch((error) => showToast('error', error.message))} disabled={!active.analysis}><FileDown size={16} /> PDF report</button>
              <button onClick={exportProject}><FileJson size={16} /> JSON</button>
            </div>
          </div>

          <MetricsPanel analysis={active.analysis} />

          {zpkOpen && (
            <section className="designer-panel">
              <div className="designer-heading">
                <div><span>DIRECT MANIPULATION</span><h2>Pole-zero designer</h2></div>
                <button className="icon-button" onClick={() => setZpkOpen(false)}><X size={16} /></button>
              </div>
              <PoleZeroEditor
                poles={editorPoles}
                zeros={editorZeros}
                disabled={busy}
                onChange={(poles, zeros) => { setEditorPoles(poles); setEditorZeros(zeros); setZpkDirty(true); }}
              />
              <div className="designer-footer">
                <span>Dragging updates transfer-function coefficients after a short debounce.</span>
                <button onClick={() => void analyzeActive()} disabled={busy}><RefreshCw size={14} /> Apply and analyze</button>
              </div>
            </section>
          )}

          <section className="plot-workspace">
            <nav className="plot-tabs">
              {plotTabs.map(({ id, label, icon: Icon }) => (
                <button key={id} className={plotKind === id ? 'active' : ''} onClick={() => setPlotKind(id)}><Icon size={15} /> {label}</button>
              ))}
            </nav>
            <div className="plot-surface">
              <PlotPanel kind={plotKind} results={plottedResults} />
            </div>
          </section>

          {active.analysis && (
            <section className="detail-grid">
              <article className="data-card">
                <div className="card-heading"><div><span>TIME DOMAIN</span><strong>Response metrics</strong></div><Activity size={17} /></div>
                <dl>
                  <div><dt>Steady state</dt><dd>{active.analysis.time_response.metrics.steady_state?.toPrecision(5) ?? 'N/A'}</dd></div>
                  <div><dt>Rise time</dt><dd>{active.analysis.time_response.metrics.rise_time?.toPrecision(4) ?? 'N/A'}</dd></div>
                  <div><dt>Settling time</dt><dd>{active.analysis.time_response.metrics.settling_time?.toPrecision(4) ?? 'N/A'}</dd></div>
                  <div><dt>Overshoot</dt><dd>{active.analysis.time_response.metrics.overshoot_percent?.toPrecision(4) ?? 'N/A'}%</dd></div>
                  <div><dt>Peak</dt><dd>{active.analysis.time_response.metrics.peak?.toPrecision(5) ?? 'N/A'}</dd></div>
                  <div><dt>Peak time</dt><dd>{active.analysis.time_response.metrics.peak_time?.toPrecision(4) ?? 'N/A'}</dd></div>
                </dl>
              </article>
              <article className="data-card roots-card">
                <div className="card-heading"><div><span>ROOTS</span><strong>Closed-loop poles</strong></div><Orbit size={17} /></div>
                <div className="roots-table">
                  {active.analysis.stability.closed_loop_poles.map((pole, index) => (
                    <div key={index}><span>P{index + 1}</span><code>{pole.real.toPrecision(5)} {pole.imag >= 0 ? '+' : '−'} j{Math.abs(pole.imag).toPrecision(5)}</code></div>
                  ))}
                  {active.analysis.stability.closed_loop_poles.length === 0 && <p>Static system: no finite closed-loop poles.</p>}
                </div>
              </article>
              <article className="data-card formula-card">
                <div className="card-heading"><div><span>LOOP MODEL</span><strong>Computed polynomial</strong></div><Cpu size={17} /></div>
                <div className="fraction">
                  <code>{active.analysis.transfer_function.loop_numerator.join(' · ')}</code>
                  <span />
                  <code>{active.analysis.transfer_function.loop_denominator.join(' · ')}</code>
                </div>
                <p>Coefficient vectors are displayed in descending powers. Use the PDF report for an auditable summary.</p>
              </article>
            </section>
          )}
        </main>
      </div>

      {toast && <div className={`toast toast-${toast.type}`}>{toast.type === 'error' ? <X size={17} /> : toast.type === 'success' ? <Sparkles size={17} /> : <Cloud size={17} />}<span>{toast.text}</span></div>}
      {(busy || tuning) && <div className="busy-pill"><LoaderCircle className="spin" size={15} /> {tuning ? 'Optimizing PID controller…' : 'Computing response data…'}</div>}
    </div>
  );
}

export default App;
