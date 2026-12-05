from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, AwareDatetime, Field, model_validator

class Task(BaseModel):
    model_config = ConfigDict(extra='forbid')
    id: str = Field(min_length=1, max_length=128)
    status: Literal['TODO','IN_PROGRESS','IN_REVIEW','DONE','CANCELLED']
    createdAt: AwareDatetime
    startedAt: AwareDatetime | None = None
    completedAt: AwareDatetime | None = None
    dueAt: AwareDatetime | None = None
    archivedAt: AwareDatetime | None = None
    estimatedMinutes: int | None = Field(default=None, ge=0, le=2147483647)
    assignees: list[str] = Field(default_factory=list, max_length=100)

    @model_validator(mode='after')
    def chronology(self):
        if self.startedAt and self.startedAt < self.createdAt:
            raise ValueError('start precedes creation')
        if self.completedAt and self.completedAt < (self.startedAt or self.createdAt):
            raise ValueError('completion precedes start or creation')
        if len(set(self.assignees)) != len(self.assignees) or any(not x or len(x)>128 for x in self.assignees):
            raise ValueError('invalid assignee identifiers')
        return self

class ReportRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    asOf: AwareDatetime
    periodStart: AwareDatetime
    tasks: list[Task] = Field(max_length=5000)
    @model_validator(mode='after')
    def period(self):
        if self.periodStart > self.asOf: raise ValueError('invalid reporting period')
        return self
