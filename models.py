from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


class ComplexPoint(BaseModel):
    real: float
    imag: float = 0.0


class PIDConfig(BaseModel):
    enabled: bool = False
    kp: float = 1.0
    ki: float = 0.0
    kd: float = 0.0


class AnalysisSettings(BaseModel):
    frequency_min: float = Field(1e-2, gt=0)
    frequency_max: float = Field(1e2, gt=0)
    frequency_points: int = Field(700, ge=100, le=4000)
    time_end: float | None = Field(None, gt=0)
    time_points: int = Field(700, ge=100, le=4000)
    root_locus_gain_min: float = Field(0.0, ge=0)
    root_locus_gain_max: float = Field(100.0, gt=0)
    root_locus_points: int = Field(450, ge=50, le=2000)

    @model_validator(mode="after")
    def validate_ranges(self) -> "AnalysisSettings":
        if self.frequency_max <= self.frequency_min:
            raise ValueError("frequency_max must be greater than frequency_min")
        if self.root_locus_gain_max <= self.root_locus_gain_min:
            raise ValueError("root_locus_gain_max must be greater than root_locus_gain_min")
        return self


class SystemRequest(BaseModel):
    name: str = Field("System 1", min_length=1, max_length=80)
    numerator: list[float] = Field(default_factory=lambda: [1.0])
    denominator: list[float] = Field(default_factory=lambda: [1.0, 3.0, 2.0])
    gain: float = Field(1.0, ge=0)
    feedback: float = Field(1.0, ge=0)
    sample_time: float | None = Field(None, gt=0)
    response_loop: Literal["closed", "open"] = "closed"
    pid: PIDConfig = Field(default_factory=PIDConfig)
    settings: AnalysisSettings = Field(default_factory=AnalysisSettings)

    @field_validator("numerator", "denominator")
    @classmethod
    def validate_coefficients(cls, values: list[float]) -> list[float]:
        if not values:
            raise ValueError("Coefficient list cannot be empty")
        if not any(abs(value) > 0 for value in values):
            raise ValueError("Coefficient list cannot contain only zeros")
        while len(values) > 1 and abs(values[0]) < 1e-15:
            values = values[1:]
        return [float(value) for value in values]


class BatchRequest(BaseModel):
    systems: list[SystemRequest] = Field(min_length=1, max_length=6)


class ZPKRequest(BaseModel):
    zeros: list[ComplexPoint] = Field(default_factory=list)
    poles: list[ComplexPoint] = Field(default_factory=list)
    gain: float = 1.0


class PIDTuneRequest(BaseModel):
    numerator: list[float]
    denominator: list[float]
    feedback: float = Field(1.0, ge=0)
    sample_time: float | None = Field(None, gt=0)
    objective: Literal["balanced", "fast", "low_overshoot"] = "balanced"
    max_iterations: int = Field(16, ge=4, le=60)
