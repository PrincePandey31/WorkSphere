from collections import Counter
from datetime import datetime
from typing import Iterable
from .models import Task

MAX_MEMBERS = 10000

def calculate(tasks: Iterable[Task], as_of: datetime, period_start: datetime) -> dict:
    if period_start > as_of: raise ValueError('invalid reporting period')
    counts = Counter(); members = {}; cycle = lead = 0.0
    for t in tasks:
        if t.createdAt > as_of or (t.startedAt and t.startedAt > as_of) or (t.completedAt and t.completedAt > as_of) or (t.archivedAt and t.archivedAt > as_of):
            raise ValueError('snapshot contains future events')
        if t.archivedAt or t.status == 'CANCELLED':
            counts['excluded'] += 1; continue
        counts['total'] += 1; counts[t.status] += 1
        done = t.status == 'DONE'
        overdue = not done and t.dueAt is not None and t.dueAt < as_of
        in_period = done and t.completedAt is not None and period_start <= t.completedAt <= as_of
        counts['overdue'] += int(overdue)
        counts['throughput'] += int(in_period)
        counts['unassignedOpen'] += int(not done and not t.assignees)
        if done and t.completedAt:
            lead += (t.completedAt-t.createdAt).total_seconds()/3600; counts['leadSamples'] += 1
            if t.startedAt:
                cycle += (t.completedAt-t.startedAt).total_seconds()/3600; counts['cycleSamples'] += 1
            if t.dueAt:
                counts['deliverySamples'] += 1; counts['onTime'] += int(t.completedAt<=t.dueAt)
        if done and not t.completedAt: counts['missingCompletion'] += 1
        for member in t.assignees:
            if member not in members:
                if len(members)>=MAX_MEMBERS: raise ValueError('member cardinality limit exceeded')
                members[member] = dict(memberId=member, open=0, overdue=0, completedInPeriod=0, estimatedOpenMinutes=0, missingEstimate=0)
            m=members[member]; m['open']+=int(not done); m['overdue']+=int(overdue); m['completedInPeriod']+=int(in_period)
            if not done:
                m['estimatedOpenMinutes'] += t.estimatedMinutes or 0; m['missingEstimate'] += int(t.estimatedMinutes is None)
    total=counts['total']; completed=counts['DONE']; opened=total-completed
    ratio=lambda a,b: round(100*a/b,2) if b else None
    mean=lambda a,b: round(a/b,2) if b else None
    risk=ratio(counts['overdue'],opened)
    health='NO_DATA' if not total else 'COMPLETE' if not opened else 'AT_RISK' if risk is not None and risk>=25 else 'WATCH' if counts['overdue'] else 'ON_TRACK'
    return dict(asOf=as_of.isoformat(),periodStart=period_start.isoformat(),total=total,completed=completed,open=opened,excluded=counts['excluded'],overdue=counts['overdue'],completionRate=ratio(completed,total),throughput=counts['throughput'],onTimeRate=ratio(counts['onTime'],counts['deliverySamples']),cycleHours=mean(cycle,counts['cycleSamples']),leadHours=mean(lead,counts['leadSamples']),cycleSamples=counts['cycleSamples'],leadSamples=counts['leadSamples'],deliverySamples=counts['deliverySamples'],missingCompletion=counts['missingCompletion'],unassignedOpen=counts['unassignedOpen'],health=health,statusCounts={s:counts[s] for s in ('TODO','IN_PROGRESS','IN_REVIEW','DONE')},workload=list(members.values()))
