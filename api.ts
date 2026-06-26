import type { AnalysisResult, ComplexPoint, SystemRequest } from './types';

const envBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '');
export const API_BASE = envBase ?? window.controlLab?.apiBase ?? (import.meta.env.DEV ? 'http://localhost:8000' : '');

async function parseError(response: Response): Promise<string> {
  try {
    const body = await response.json();
    return body.detail || body.message || JSON.stringify(body);
  } catch {
    return `${response.status} ${response.statusText}`;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!response.ok) throw new Error(await parseError(response));
  return response.json() as Promise<T>;
}

export const api = {
  async health(): Promise<boolean> {
    try {
      const response = await fetch(`${API_BASE}/api/v1/health`);
      return response.ok;
    } catch {
      return false;
    }
  },

  analyze(system: SystemRequest): Promise<AnalysisResult> {
    return requestJson('/api/v1/analyze', { method: 'POST', body: JSON.stringify(system) });
  },

  analyzeBatch(systems: SystemRequest[]): Promise<AnalysisResult[]> {
    return requestJson<{ results: AnalysisResult[] }>('/api/v1/analyze/batch', {
      method: 'POST',
      body: JSON.stringify({ systems }),
    }).then((body) => body.results);
  },

  zpkToTf(zeros: ComplexPoint[], poles: ComplexPoint[], gain = 1): Promise<{ numerator: number[]; denominator: number[] }> {
    return requestJson('/api/v1/zpk-to-tf', {
      method: 'POST',
      body: JSON.stringify({ zeros, poles, gain }),
    });
  },

  tunePid(system: SystemRequest, objective: 'balanced' | 'fast' | 'low_overshoot') {
    return requestJson<{ kp: number; ki: number; kd: number; score: number; success: boolean; message: string }>('/api/v1/pid/tune', {
      method: 'POST',
      body: JSON.stringify({
        numerator: system.numerator,
        denominator: system.denominator,
        feedback: system.feedback,
        sample_time: system.sample_time,
        objective,
        max_iterations: 14,
      }),
    });
  },

  async downloadReport(system: SystemRequest): Promise<void> {
    const response = await fetch(`${API_BASE}/api/v1/report/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(system),
    });
    if (!response.ok) throw new Error(await parseError(response));
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${system.name.replace(/[^a-z0-9_-]+/gi, '_')}_control_report.pdf`;
    anchor.click();
    URL.revokeObjectURL(url);
  },
};
