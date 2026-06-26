from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Iterable

import numpy as np
from scipy import optimize, signal
from scipy.optimize import linear_sum_assignment

from .models import PIDConfig, PIDTuneRequest, SystemRequest, ZPKRequest

EPS = 1e-12


def _trim(coefficients: Iterable[float | complex]) -> np.ndarray:
    values = np.asarray(list(coefficients), dtype=complex)
    if values.size == 0:
        return np.array([0.0], dtype=complex)
    index = 0
    while index < values.size - 1 and abs(values[index]) < EPS:
        index += 1
    return values[index:]


def _pad_left(values: np.ndarray, length: int) -> np.ndarray:
    if len(values) >= length:
        return values
    return np.pad(values, (length - len(values), 0), mode="constant")


def _poly_add(first: np.ndarray, second: np.ndarray) -> np.ndarray:
    length = max(len(first), len(second))
    return _trim(_pad_left(first, length) + _pad_left(second, length))


def _real_coefficients(values: np.ndarray, tolerance: float = 1e-7) -> np.ndarray:
    values = np.real_if_close(values, tol=1000)
    if np.iscomplexobj(values) and np.max(np.abs(np.imag(values))) > tolerance:
        raise ValueError("Complex roots must include their conjugates to create real coefficients")
    return np.asarray(np.real(values), dtype=float)


def _complex_list(values: Iterable[complex]) -> list[dict[str, float]]:
    result: list[dict[str, float]] = []
    for value in values:
        result.append({"real": float(np.real(value)), "imag": float(np.imag(value))})
    return result


def _safe_float(value: float | np.floating | None) -> float | None:
    if value is None:
        return None
    converted = float(value)
    return converted if math.isfinite(converted) else None


def _controller_polynomials(pid: PIDConfig) -> tuple[np.ndarray, np.ndarray]:
    if not pid.enabled:
        return np.array([1.0]), np.array([1.0])
    kp, ki, kd = float(pid.kp), float(pid.ki), float(pid.kd)
    if abs(kd) > EPS:
        return _trim([kd, kp, ki]), np.array([1.0, 0.0])
    if abs(ki) > EPS:
        return _trim([kp, ki]), np.array([1.0, 0.0])
    return _trim([kp]), np.array([1.0])


@dataclass
class Polynomials:
    plant_num: np.ndarray
    plant_den: np.ndarray
    loop_num: np.ndarray
    loop_den: np.ndarray
    closed_num: np.ndarray
    closed_den: np.ndarray


def build_polynomials(request: SystemRequest) -> Polynomials:
    plant_num = _trim(request.numerator)
    plant_den = _trim(request.denominator)
    controller_num, controller_den = _controller_polynomials(request.pid)
    loop_num = _trim(np.polymul(plant_num, controller_num) * request.gain)
    loop_den = _trim(np.polymul(plant_den, controller_den))
    closed_num = loop_num.copy()
    closed_den = _poly_add(loop_den, request.feedback * loop_num)
    return Polynomials(
        plant_num=plant_num,
        plant_den=plant_den,
        loop_num=loop_num,
        loop_den=loop_den,
        closed_num=closed_num,
        closed_den=closed_den,
    )


def _is_stable(poles: np.ndarray, sample_time: float | None) -> tuple[str, bool]:
    if len(poles) == 0:
        return "Static gain", True
    if sample_time is None:
        max_real = float(np.max(np.real(poles)))
        if max_real < -1e-7:
            return "Stable", True
        if max_real <= 1e-7:
            return "Marginal", False
        return "Unstable", False
    max_radius = float(np.max(np.abs(poles)))
    if max_radius < 1 - 1e-7:
        return "Stable", True
    if max_radius <= 1 + 1e-7:
        return "Marginal", False
    return "Unstable", False


def _frequency_vector(request: SystemRequest) -> np.ndarray:
    settings = request.settings
    upper = settings.frequency_max
    if request.sample_time is not None:
        nyquist = math.pi / request.sample_time
        upper = min(upper, nyquist * 0.995)
        if upper <= settings.frequency_min:
            raise ValueError("Frequency range must stay below the discrete-time Nyquist frequency")
    return np.logspace(
        math.log10(settings.frequency_min),
        math.log10(upper),
        settings.frequency_points,
    )


def _evaluate_response(num: np.ndarray, den: np.ndarray, omega: np.ndarray, sample_time: float | None) -> np.ndarray:
    if sample_time is None:
        point = 1j * omega
    else:
        point = np.exp(1j * omega * sample_time)
    denominator = np.polyval(den, point)
    numerator = np.polyval(num, point)
    with np.errstate(divide="ignore", invalid="ignore", over="ignore"):
        response = numerator / denominator
    return np.nan_to_num(response, nan=0.0, posinf=1e300, neginf=-1e300)


def _interpolate_log_x(x1: float, x2: float, y1: float, y2: float, target: float) -> float:
    if abs(y2 - y1) < EPS:
        return x1
    fraction = (target - y1) / (y2 - y1)
    return float(10 ** (math.log10(x1) + fraction * (math.log10(x2) - math.log10(x1))))


def _interpolate_value(x1: float, x2: float, y1: float, y2: float, x: float) -> float:
    if x1 <= 0 or x2 <= 0 or abs(math.log10(x2) - math.log10(x1)) < EPS:
        return y1
    fraction = (math.log10(x) - math.log10(x1)) / (math.log10(x2) - math.log10(x1))
    return float(y1 + fraction * (y2 - y1))


def _crossings(omega: np.ndarray, values: np.ndarray, target: float) -> list[float]:
    shifted = values - target
    result: list[float] = []
    for index in range(len(shifted) - 1):
        first, second = shifted[index], shifted[index + 1]
        if not (math.isfinite(float(first)) and math.isfinite(float(second))):
            continue
        if first == 0:
            result.append(float(omega[index]))
        elif first * second < 0:
            result.append(
                _interpolate_log_x(
                    float(omega[index]),
                    float(omega[index + 1]),
                    float(values[index]),
                    float(values[index + 1]),
                    target,
                )
            )
    return result


def _margins(omega: np.ndarray, magnitude_db: np.ndarray, phase_deg: np.ndarray) -> dict[str, float | None]:
    gain_crossings = _crossings(omega, magnitude_db, 0.0)
    phase_candidates: list[float] = []
    min_phase, max_phase = float(np.min(phase_deg)), float(np.max(phase_deg))
    lower_level = int(math.floor((min_phase + 180.0) / -360.0)) - 1
    upper_level = int(math.ceil((max_phase + 180.0) / -360.0)) + 1
    for multiplier in range(lower_level, upper_level + 1):
        level = -180.0 - 360.0 * multiplier
        phase_candidates.extend(_crossings(omega, phase_deg, level))
    phase_candidates = sorted({round(value, 12) for value in phase_candidates if value > 0})

    phase_margins: list[tuple[float, float]] = []
    for frequency in gain_crossings:
        index = max(0, min(len(omega) - 2, int(np.searchsorted(omega, frequency) - 1)))
        phase = _interpolate_value(
            float(omega[index]), float(omega[index + 1]),
            float(phase_deg[index]), float(phase_deg[index + 1]), frequency,
        )
        wrapped = ((phase + 180.0) % 360.0) - 180.0
        phase_margin = 180.0 + wrapped
        phase_margins.append((phase_margin, frequency))

    gain_margins: list[tuple[float, float, float]] = []
    for frequency in phase_candidates:
        index = max(0, min(len(omega) - 2, int(np.searchsorted(omega, frequency) - 1)))
        magnitude = _interpolate_value(
            float(omega[index]), float(omega[index + 1]),
            float(magnitude_db[index]), float(magnitude_db[index + 1]), frequency,
        )
        gain_margin_db = -magnitude
        gain_margin = 10 ** (gain_margin_db / 20.0)
        if math.isfinite(gain_margin):
            gain_margins.append((gain_margin_db, gain_margin, frequency))

    selected_pm = min(phase_margins, key=lambda item: abs(item[0])) if phase_margins else None
    positive_gm = [item for item in gain_margins if item[1] > 0]
    selected_gm = min(positive_gm, key=lambda item: abs(item[0])) if positive_gm else None
    return {
        "gain_margin": _safe_float(selected_gm[1]) if selected_gm else None,
        "gain_margin_db": _safe_float(selected_gm[0]) if selected_gm else None,
        "phase_margin_deg": _safe_float(selected_pm[0]) if selected_pm else None,
        "gain_cross_frequency": _safe_float(selected_pm[1]) if selected_pm else None,
        "phase_cross_frequency": _safe_float(selected_gm[2]) if selected_gm else None,
    }


def _root_locus(loop_num: np.ndarray, loop_den: np.ndarray, feedback: float, request: SystemRequest) -> dict[str, Any]:
    settings = request.settings
    gains = np.linspace(settings.root_locus_gain_min, settings.root_locus_gain_max, settings.root_locus_points)
    order = max(len(loop_num), len(loop_den)) - 1
    roots_matrix = np.empty((len(gains), order), dtype=complex)
    previous: np.ndarray | None = None
    padded_num = _pad_left(loop_num * feedback, order + 1)
    padded_den = _pad_left(loop_den, order + 1)

    for index, gain in enumerate(gains):
        characteristic = _trim(padded_den + gain * padded_num)
        roots = np.roots(characteristic)
        if len(roots) < order:
            roots = np.concatenate([roots, np.full(order - len(roots), np.nan + 1j * np.nan)])
        if previous is None:
            roots = roots[np.lexsort((np.imag(roots), np.real(roots)))]
        else:
            cost = np.abs(previous[:, None] - roots[None, :])
            cost = np.nan_to_num(cost, nan=1e12, posinf=1e12, neginf=1e12)
            rows, cols = linear_sum_assignment(cost)
            ordered = np.empty_like(roots)
            ordered[rows] = roots[cols]
            roots = ordered
        roots_matrix[index] = roots
        previous = roots

    branches = []
    for branch_index in range(order):
        branch = roots_matrix[:, branch_index]
        branches.append({
            "real": [float(value) if math.isfinite(float(value)) else None for value in np.real(branch)],
            "imag": [float(value) if math.isfinite(float(value)) else None for value in np.imag(branch)],
        })

    selected_den = _poly_add(loop_den, request.gain * feedback * loop_num)
    selected_poles = np.roots(selected_den) if len(selected_den) > 1 else np.array([], dtype=complex)
    return {
        "gains": [float(value) for value in gains],
        "branches": branches,
        "selected_gain": request.gain,
        "selected_poles": _complex_list(selected_poles),
    }


def _default_time_end(poles: np.ndarray, sample_time: float | None) -> float:
    if sample_time is not None:
        return max(50.0 * sample_time, 5.0)
    stable_rates = [-float(np.real(pole)) for pole in poles if float(np.real(pole)) < -1e-7]
    if stable_rates:
        slowest = min(stable_rates)
        return float(np.clip(7.0 / slowest, 2.0, 100.0))
    return 10.0


def _time_response(num: np.ndarray, den: np.ndarray, request: SystemRequest) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    poles = np.roots(den) if len(den) > 1 else np.array([], dtype=complex)
    end = request.settings.time_end or _default_time_end(poles, request.sample_time)
    points = request.settings.time_points

    if request.sample_time is None:
        time = np.linspace(0.0, end, points)
        system = signal.TransferFunction(_real_coefficients(num), _real_coefficients(den))
        with np.errstate(all="ignore"):
            step_time, step_y = signal.step(system, T=time)
            impulse_time, impulse_y = signal.impulse(system, T=time)
        return np.asarray(step_time), np.asarray(step_y).squeeze(), np.asarray(impulse_y).squeeze()

    sample_count = max(2, int(end / request.sample_time) + 1)
    sample_count = min(sample_count, points)
    system = signal.dlti(_real_coefficients(num), _real_coefficients(den), dt=request.sample_time)
    step_time, step_y = signal.dstep(system, n=sample_count)
    impulse_time, impulse_y = signal.dimpulse(system, n=sample_count)
    return (
        np.asarray(step_time).squeeze(),
        np.asarray(step_y[0]).squeeze(),
        np.asarray(impulse_y[0]).squeeze(),
    )


def _step_metrics(time: np.ndarray, response: np.ndarray, stable: bool) -> dict[str, float | None]:
    if len(time) == 0 or len(response) == 0 or not np.all(np.isfinite(response)):
        return {key: None for key in ["steady_state", "rise_time", "settling_time", "overshoot_percent", "peak", "peak_time"]}
    tail_count = max(5, len(response) // 20)
    steady = float(np.mean(response[-tail_count:]))
    peak_index = int(np.argmax(response))
    peak = float(response[peak_index])
    peak_time = float(time[peak_index])
    overshoot = None
    rise_time = None
    settling_time = None

    if abs(steady) > 1e-9:
        direction = 1.0 if steady >= 0 else -1.0
        normalized = direction * response
        target = abs(steady)
        low_indices = np.where(normalized >= 0.1 * target)[0]
        high_indices = np.where(normalized >= 0.9 * target)[0]
        if len(low_indices) and len(high_indices):
            rise_time = max(0.0, float(time[high_indices[0]] - time[low_indices[0]]))
        overshoot = max(0.0, (direction * peak - target) / target * 100.0)
        if stable:
            tolerance = 0.02 * target
            outside = np.where(np.abs(response - steady) > tolerance)[0]
            if len(outside) == 0:
                settling_time = 0.0
            elif outside[-1] < len(time) - 1:
                settling_time = float(time[outside[-1] + 1])

    return {
        "steady_state": _safe_float(steady),
        "rise_time": _safe_float(rise_time),
        "settling_time": _safe_float(settling_time),
        "overshoot_percent": _safe_float(overshoot),
        "peak": _safe_float(peak),
        "peak_time": _safe_float(peak_time),
    }


def analyze_system(request: SystemRequest) -> dict[str, Any]:
    polynomials = build_polynomials(request)
    loop_poles = np.roots(polynomials.loop_den) if len(polynomials.loop_den) > 1 else np.array([], dtype=complex)
    loop_zeros = np.roots(polynomials.loop_num) if len(polynomials.loop_num) > 1 else np.array([], dtype=complex)
    closed_poles = np.roots(polynomials.closed_den) if len(polynomials.closed_den) > 1 else np.array([], dtype=complex)
    status, stable = _is_stable(closed_poles, request.sample_time)

    omega = _frequency_vector(request)
    frequency_response = _evaluate_response(polynomials.loop_num, polynomials.loop_den, omega, request.sample_time)
    magnitude = np.maximum(np.abs(frequency_response), 1e-300)
    magnitude_db = 20.0 * np.log10(magnitude)
    phase_deg = np.unwrap(np.angle(frequency_response)) * 180.0 / math.pi
    margins = _margins(omega, magnitude_db, phase_deg)

    response_num = polynomials.closed_num if request.response_loop == "closed" else polynomials.loop_num
    response_den = polynomials.closed_den if request.response_loop == "closed" else polynomials.loop_den
    try:
        time, step_y, impulse_y = _time_response(response_num, response_den, request)
        step_y = np.nan_to_num(step_y, nan=0.0, posinf=1e300, neginf=-1e300)
        impulse_y = np.nan_to_num(impulse_y, nan=0.0, posinf=1e300, neginf=-1e300)
    except Exception:
        time = np.linspace(0.0, request.settings.time_end or 10.0, request.settings.time_points)
        step_y = np.full_like(time, np.nan)
        impulse_y = np.full_like(time, np.nan)

    return {
        "name": request.name,
        "domain": "discrete" if request.sample_time is not None else "continuous",
        "sample_time": request.sample_time,
        "transfer_function": {
            "plant_numerator": _real_coefficients(polynomials.plant_num).tolist(),
            "plant_denominator": _real_coefficients(polynomials.plant_den).tolist(),
            "loop_numerator": _real_coefficients(polynomials.loop_num).tolist(),
            "loop_denominator": _real_coefficients(polynomials.loop_den).tolist(),
            "closed_numerator": _real_coefficients(polynomials.closed_num).tolist(),
            "closed_denominator": _real_coefficients(polynomials.closed_den).tolist(),
        },
        "stability": {
            "status": status,
            "stable": stable,
            "closed_loop_poles": _complex_list(closed_poles),
        },
        "poles_zeros": {
            "open_loop_poles": _complex_list(loop_poles),
            "open_loop_zeros": _complex_list(loop_zeros),
            "closed_loop_poles": _complex_list(closed_poles),
        },
        "margins": margins,
        "root_locus": _root_locus(polynomials.loop_num, polynomials.loop_den, request.feedback, request),
        "bode": {
            "omega": omega.tolist(),
            "magnitude_db": magnitude_db.tolist(),
            "phase_deg": phase_deg.tolist(),
        },
        "nyquist": {
            "real": np.real(frequency_response).tolist(),
            "imag": np.imag(frequency_response).tolist(),
            "omega": omega.tolist(),
        },
        "nichols": {
            "phase_deg": phase_deg.tolist(),
            "magnitude_db": magnitude_db.tolist(),
            "omega": omega.tolist(),
        },
        "time_response": {
            "loop": request.response_loop,
            "time": time.tolist(),
            "step": step_y.tolist(),
            "impulse": impulse_y.tolist(),
            "metrics": _step_metrics(time, step_y, stable if request.response_loop == "closed" else _is_stable(loop_poles, request.sample_time)[1]),
        },
    }


def zpk_to_tf(request: ZPKRequest) -> dict[str, list[float]]:
    zeros = [complex(point.real, point.imag) for point in request.zeros]
    poles = [complex(point.real, point.imag) for point in request.poles]
    numerator = np.poly(zeros) if zeros else np.array([1.0])
    denominator = np.poly(poles) if poles else np.array([1.0])
    numerator = _real_coefficients(numerator * request.gain)
    denominator = _real_coefficients(denominator)
    return {"numerator": numerator.tolist(), "denominator": denominator.tolist()}


def _pid_objective(values: np.ndarray, request: PIDTuneRequest) -> float:
    kp, ki, kd = [max(0.0, float(value)) for value in values]
    system_request = SystemRequest(
        name="PID candidate",
        numerator=request.numerator,
        denominator=request.denominator,
        feedback=request.feedback,
        sample_time=request.sample_time,
        pid={"enabled": True, "kp": kp, "ki": ki, "kd": kd},
        settings={"time_end": 15.0, "time_points": 350, "frequency_points": 200, "root_locus_points": 50},
    )
    polynomials = build_polynomials(system_request)
    poles = np.roots(polynomials.closed_den) if len(polynomials.closed_den) > 1 else np.array([], dtype=complex)
    _, stable = _is_stable(poles, request.sample_time)
    if not stable:
        if request.sample_time is None:
            instability = max(0.0, float(np.max(np.real(poles))))
        else:
            instability = max(0.0, float(np.max(np.abs(poles))) - 1.0)
        return 1e5 + 1e5 * instability
    try:
        time, response, _ = _time_response(polynomials.closed_num, polynomials.closed_den, system_request)
    except Exception:
        return 1e6
    if not np.all(np.isfinite(response)):
        return 1e6
    error = 1.0 - response
    iae = float(np.trapezoid(np.abs(error), time))
    metrics = _step_metrics(time, response, True)
    overshoot = metrics["overshoot_percent"] or 0.0
    settling = metrics["settling_time"] if metrics["settling_time"] is not None else float(time[-1])
    effort_penalty = 0.002 * (kp * kp + ki * ki + kd * kd)
    if request.objective == "fast":
        return iae + 0.15 * overshoot + 0.5 * settling + effort_penalty
    if request.objective == "low_overshoot":
        return iae + 1.2 * overshoot + 0.15 * settling + effort_penalty
    return iae + 0.45 * overshoot + 0.3 * settling + effort_penalty


def tune_pid(request: PIDTuneRequest) -> dict[str, Any]:
    denominator = _trim(request.denominator)
    numerator = _trim(request.numerator)
    dc_den = abs(np.polyval(denominator, 0 if request.sample_time is None else 1))
    dc_num = abs(np.polyval(numerator, 0 if request.sample_time is None else 1))
    scale = float(dc_den / max(dc_num, 1e-6))
    scale = float(np.clip(scale, 0.1, 100.0))
    bounds = [(0.0, 20.0 * scale), (0.0, 20.0 * scale), (0.0, 5.0 * scale)]
    result = optimize.differential_evolution(
        lambda values: _pid_objective(values, request),
        bounds=bounds,
        seed=42,
        maxiter=request.max_iterations,
        popsize=8,
        polish=True,
        workers=1,
        updating="immediate",
        tol=0.03,
    )
    kp, ki, kd = [float(max(0.0, value)) for value in result.x]
    return {
        "kp": kp,
        "ki": ki,
        "kd": kd,
        "score": float(result.fun),
        "success": bool(result.success),
        "message": str(result.message),
        "objective": request.objective,
    }
