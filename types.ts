export interface ComplexPoint {
  real: number;
  imag: number;
}

export interface PIDConfig {
  enabled: boolean;
  kp: number;
  ki: number;
  kd: number;
}

export interface AnalysisSettings {
  frequency_min: number;
  frequency_max: number;
  frequency_points: number;
  time_end: number | null;
  time_points: number;
  root_locus_gain_min: number;
  root_locus_gain_max: number;
  root_locus_points: number;
}

export interface SystemRequest {
  name: string;
  numerator: number[];
  denominator: number[];
  gain: number;
  feedback: number;
  sample_time: number | null;
  response_loop: 'closed' | 'open';
  pid: PIDConfig;
  settings: AnalysisSettings;
}

export interface RootBranch {
  real: Array<number | null>;
  imag: Array<number | null>;
}

export interface AnalysisResult {
  name: string;
  domain: 'continuous' | 'discrete';
  sample_time: number | null;
  transfer_function: {
    plant_numerator: number[];
    plant_denominator: number[];
    loop_numerator: number[];
    loop_denominator: number[];
    closed_numerator: number[];
    closed_denominator: number[];
  };
  stability: {
    status: string;
    stable: boolean;
    closed_loop_poles: ComplexPoint[];
  };
  poles_zeros: {
    open_loop_poles: ComplexPoint[];
    open_loop_zeros: ComplexPoint[];
    closed_loop_poles: ComplexPoint[];
  };
  margins: {
    gain_margin: number | null;
    gain_margin_db: number | null;
    phase_margin_deg: number | null;
    gain_cross_frequency: number | null;
    phase_cross_frequency: number | null;
  };
  root_locus: {
    gains: number[];
    branches: RootBranch[];
    selected_gain: number;
    selected_poles: ComplexPoint[];
  };
  bode: {
    omega: number[];
    magnitude_db: number[];
    phase_deg: number[];
  };
  nyquist: {
    real: number[];
    imag: number[];
    omega: number[];
  };
  nichols: {
    phase_deg: number[];
    magnitude_db: number[];
    omega: number[];
  };
  time_response: {
    loop: 'closed' | 'open';
    time: number[];
    step: number[];
    impulse: number[];
    metrics: {
      steady_state: number | null;
      rise_time: number | null;
      settling_time: number | null;
      overshoot_percent: number | null;
      peak: number | null;
      peak_time: number | null;
    };
  };
}

export interface WorkspaceSystem {
  id: string;
  request: SystemRequest;
  analysis: AnalysisResult | null;
}

export type PlotKind = 'dashboard' | 'root' | 'bode' | 'nyquist' | 'nichols' | 'time' | 'pz';
