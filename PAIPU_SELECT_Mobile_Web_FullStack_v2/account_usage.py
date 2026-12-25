"""Bounded operator-only counters, stored inside the existing encrypted vault.

Attempts are recorded before provider I/O. Outcomes use their completion date;
an interrupted process leaves an unfinished attempt instead of inventing a result.
"""
from datetime import datetime, timezone, timedelta, date
from itertools import zip_longest

KST = timezone(timedelta(hours=9))
DAILY_DAYS = 30
ARCHIVE_DAYS = 180
MONTHLY_LIMIT = 60


def day_at(now):
    return datetime.fromtimestamp(now, KST).date().isoformat()


def state(saved, now):
    usage = saved.setdefault('usage', {'version': 1, 'started_at': now, 'accounts': {}})
    if not isinstance(usage, dict) or usage.get('version') != 1 or not isinstance(usage.get('accounts'), dict):
        from postgres_vault import VaultCorrupt
        raise VaultCorrupt('계정 통계 형식이 올바르지 않습니다.')
    return usage


def _add(left, right):
    return [a + b for a, b in zip_longest(left, right, fillvalue=0)]


def _report(counts):
    # The original three fields stay readable by older deployments. A fourth
    # field identifies the subset of unsuccessful calls limited by the provider.
    data = dict(zip(('attempts', 'successes', 'failures', 'limited'), counts))
    if data.get('limited'):
        data['failures'] -= data['limited']
    return data


def record(saved, slot, event, now, error_code=None, *, limited=False):
    usage = state(saved, now)
    if usage.get('started_at') is None:
        usage['started_at'] = now
    ensure_daily(saved, now)
    account = usage['accounts'].setdefault(str(slot), {'total': [0, 0, 0]})
    if account.get('day') != day_at(now):
        account.update(day=day_at(now), today=[0, 0, 0])
    index = ('attempt', 'success', 'failure').index(event)
    account['last_' + event + '_at'] = now
    daily = usage['daily']['days']
    for counts in (account['total'], account['today'], daily.setdefault(day_at(now), [0, 0, 0])):
        counts[index] += 1
        if event == 'failure' and limited:
            if len(counts) == 3:
                counts.append(0)
            counts[3] += 1
    cutoff = (date.fromisoformat(day_at(now)) - timedelta(days=DAILY_DAYS-1)).isoformat()
    today_iso = day_at(now)
    kept = {}
    pruned = []
    for day_key, counts in daily.items():
        if cutoff <= day_key <= today_iso:
            kept[day_key] = counts
        elif day_key < cutoff and any(counts):
            pruned.append((day_key, counts))
    usage['daily']['days'] = kept
    if pruned:
        archive = usage['daily'].setdefault('archive', {})
        for day_key, counts in pruned:
            prev = archive.get(day_key, [0, 0, 0])
            archive[day_key] = _add(prev, counts)
        archive_cutoff = (date.fromisoformat(today_iso) - timedelta(days=ARCHIVE_DAYS-1)).isoformat()
        old_days = [k for k in archive if k < archive_cutoff]
        if old_days:
            monthly = usage['daily'].setdefault('monthly', {})
            for day_key in old_days:
                month_key = day_key[:7]
                prev = monthly.get(month_key, [0, 0, 0])
                monthly[month_key] = _add(prev, archive.pop(day_key))
            if len(monthly) > MONTHLY_LIMIT:
                for month_key in sorted(monthly)[:-MONTHLY_LIMIT]:
                    monthly.pop(month_key, None)
    if event == 'failure':
        # Never persist exception strings, URLs, tokens or provider responses.
        account['last_error_code'] = error_code if type(error_code) is int else None


def ensure_daily(saved, now):
    """Seed only today's complete existing counters, never reconstruct old days.

    Called under the existing vault lock. No provider calls, identity tracking,
    schema changes, extra database connection or periodic jobs are involved.
    """
    saved.setdefault('usage', {'version':1, 'started_at':None, 'accounts':{}})
    usage = state(saved, now)
    if 'daily' in usage:
        return False
    today = day_at(now)
    counts = [0, 0, 0]
    for account in usage['accounts'].values():
        if account.get('day') == today:
            counts = _add(counts, account.get('today', [0, 0, 0]))
    usage['daily'] = {'started_day': today, 'days': {today: counts}}
    return True


def daily_snapshot(saved, now, *, include_archive=False):
    usage = (saved or {}).get('usage', {})
    daily = usage.get('daily', {})
    today = date.fromisoformat(day_at(now))
    start = daily.get('started_day', today.isoformat())
    counts_by_day = daily.get('days', {})
    window = DAILY_DAYS
    if include_archive and daily.get('archive'):
        # Older versions discarded some days. Do not invent zeroes before the retained history.
        archive = daily['archive']
        oldest = date.fromisoformat(min(archive))
        window = min(ARCHIVE_DAYS, max(DAILY_DAYS, (today - oldest).days + 1))
        counts_by_day = {**archive, **counts_by_day}
    rows = []
    for offset in range(window - 1, -1, -1):
        day = (today-timedelta(days=offset)).isoformat()
        known = day >= start
        counts = counts_by_day.get(day, [0, 0, 0])
        rows.append({'day':day, 'known':known, **_report(counts if known else [None]*3)})
    return {'started_day':start, 'days':rows}


def snapshot(saved, slot, now):
    account = (saved or {}).get('usage', {}).get('accounts', {}).get(str(slot), {})
    total = account.get('total', [0, 0, 0])
    today = account.get('today', [0, 0, 0]) if account.get('day') == day_at(now) else [0, 0, 0]
    return {'total': _report(total), 'today': _report(today),
            'unfinished': max(0, total[0] - total[1] - total[2]),
            'last_attempt_at': account.get('last_attempt_at'),
            'last_failure_at': account.get('last_failure_at'),
            'last_error_code': account.get('last_error_code')}


def _combine(accounts, now):
    total, today, last = [0, 0, 0], [0, 0, 0], 0
    day = day_at(now)
    for a in accounts:
        total = _add(total, a.get('total', [0, 0, 0]))
        if a.get('day') == day:
            today = _add(today, a.get('today', [0, 0, 0]))
        last = max(last, a.get('last_attempt_at', 0))
    return {'day': day, 'total': total, 'today': today, 'last_attempt_at': last}


def retire(saved, slot, now):
    """Keep aggregate totals and chart history without keeping account identity."""
    ensure_daily(saved, now)
    usage = state(saved, now)
    account = usage['accounts'].pop(str(slot), None)
    if account:
        usage['retired_totals'] = _combine([usage.get('retired_totals', {}), account], now)


def summary(saved, now):
    usage = (saved or {}).get('usage', {})
    data = _combine([usage.get('retired_totals', {}), *usage.get('accounts', {}).values()], now)
    for period in ('today', 'total'):
        data[period] = _report(data[period])
    return data
