"""Bounded operator-only counters, stored inside the existing encrypted vault.

Attempts are recorded before provider I/O. Outcomes use their completion date;
an interrupted process leaves an unfinished attempt instead of inventing a result.
"""
from datetime import datetime, timezone, timedelta, date

KST = timezone(timedelta(hours=9))
DAILY_DAYS = 30
ARCHIVE_DAYS = 180
MONTHLY_LIMIT = 60
SITE_SOURCES = ('miai', 'majsoul', 'gokujan', 'tenhou', 'json', 'mortal')
UNIFIED_HISTORY_DAYS = 365


def day_at(now):
    return datetime.fromtimestamp(now, KST).date().isoformat()


def state(saved, now):
    usage = saved.setdefault('usage', {'version': 1, 'started_at': now, 'accounts': {}})
    if not isinstance(usage, dict) or usage.get('version') != 1 or not isinstance(usage.get('accounts'), dict):
        from postgres_vault import VaultCorrupt
        raise VaultCorrupt('계정 통계 형식이 올바르지 않습니다.')
    return usage


def record(saved, slot, event, now, error_code=None):
    usage = state(saved, now)
    if usage.get('started_at') is None:
        usage['started_at'] = now
    ensure_daily(saved, now)
    account = usage['accounts'].setdefault(str(slot), {'total': [0, 0, 0]})
    if account.get('day') != day_at(now):
        account.update(day=day_at(now), today=[0, 0, 0])
    index = ('attempt', 'success', 'failure').index(event)
    account['total'][index] += 1
    account['today'][index] += 1
    account['last_' + event + '_at'] = now
    daily = usage['daily']['days']
    daily.setdefault(day_at(now), [0, 0, 0])[index] += 1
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
            archive[day_key] = [a + b for a, b in zip(prev, counts)]
        archive_cutoff = (date.fromisoformat(today_iso) - timedelta(days=ARCHIVE_DAYS-1)).isoformat()
        old_days = [k for k in archive if k < archive_cutoff]
        if old_days:
            monthly = usage['daily'].setdefault('monthly', {})
            for day_key in old_days:
                month_key = day_key[:7]
                prev = monthly.get(month_key, [0, 0, 0])
                monthly[month_key] = [a + b for a, b in zip(prev, archive.pop(day_key))]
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
            counts = [a+b for a,b in zip(counts, account.get('today', [0, 0, 0]))]
    usage['daily'] = {'started_day': today, 'days': {today: counts}}
    return True


def daily_snapshot(saved, now):
    usage = (saved or {}).get('usage', {})
    daily = usage.get('daily', {})
    today = date.fromisoformat(day_at(now))
    start = daily.get('started_day', today.isoformat())
    rows = []
    for offset in range(DAILY_DAYS-1, -1, -1):
        day = (today-timedelta(days=offset)).isoformat()
        known = day >= start
        counts = daily.get('days', {}).get(day, [0, 0, 0])
        rows.append({'day':day, 'known':known,
                     **dict(zip(('attempts','successes','failures'), counts if known else [None]*3))})
    return {'started_day':start, 'days':rows}


def snapshot(saved, slot, now):
    account = (saved or {}).get('usage', {}).get('accounts', {}).get(str(slot), {})
    total = account.get('total', [0, 0, 0])
    today = account.get('today', [0, 0, 0]) if account.get('day') == day_at(now) else [0, 0, 0]
    return {'total': dict(zip(('attempts', 'successes', 'failures'), total)),
            'today': dict(zip(('attempts', 'successes', 'failures'), today)),
            'unfinished': max(0, total[0] - total[1] - total[2]),
            'last_attempt_at': account.get('last_attempt_at'),
            'last_failure_at': account.get('last_failure_at'),
            'last_error_code': account.get('last_error_code')}


def _combine(accounts, now):
    total, today, last = [0, 0, 0], [0, 0, 0], 0
    day = day_at(now)
    for a in accounts:
        total = [x+y for x,y in zip(total, a.get('total', [0, 0, 0]))]
        if a.get('day') == day:
            today = [x+y for x,y in zip(today, a.get('today', [0, 0, 0]))]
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
        data[period] = dict(zip(('attempts', 'successes', 'failures'), data[period]))
    return data


def _triple(value):
    if isinstance(value, (list, tuple)) and len(value) == 3:
        return [int(value[0] or 0), int(value[1] or 0), int(value[2] or 0)]
    return [0, 0, 0]


def all_daily_counts(saved):
    """Return read-only maps of retained daily and archived monthly direct counts."""
    daily = (saved or {}).get('usage', {}).get('daily', {})
    merged_days = {}
    for bucket in ('archive', 'days'):
        raw = daily.get(bucket)
        if isinstance(raw, dict):
            for day_key, counts in raw.items():
                if isinstance(day_key, str) and len(day_key) == 10:
                    merged_days[day_key] = _triple(counts)
    monthly = {}
    raw_monthly = daily.get('monthly')
    if isinstance(raw_monthly, dict):
        for month_key, counts in raw_monthly.items():
            if isinstance(month_key, str) and len(month_key) == 7:
                monthly[month_key] = _triple(counts)
    return merged_days, monthly


def merge_with_site_usage(site_usage, saved, now):
    """Combine pre-analytics direct-account counters with daily site usage without double-counting.

    Days on or after site_usage['first_day'] are already tracked by site_usage (majsoul source),
    so direct-account counts from those overlapping days are subtracted from account totals when
    computing the disjoint pre-analytics legacy baseline.
    """
    today_iso = site_usage.get('day') if isinstance(site_usage, dict) and site_usage.get('day') else day_at(now)
    today_date = date.fromisoformat(today_iso)
    window_start = today_date - timedelta(days=UNIFIED_HISTORY_DAYS - 1)

    usage = (saved or {}).get('usage', {}) if isinstance(saved, dict) else {}
    acct_summary = summary(saved, now)
    acct_total = acct_summary['total']
    acct_today = acct_summary['today']
    started_at = usage.get('started_at')
    acct_started_day = day_at(started_at) if isinstance(started_at, (int, float)) else None
    daily_started_day = (usage.get('daily') or {}).get('started_day')
    daily_map, monthly_map = all_daily_counts(saved)

    site_first_day = site_usage.get('first_day') if isinstance(site_usage, dict) else None
    site_history = list(site_usage.get('history') or []) if isinstance(site_usage, dict) else []
    raw_site_totals = (site_usage.get('totals') or {}) if isinstance(site_usage, dict) else {}
    raw_site_sources = raw_site_totals.get('sources') or {}
    site_sources = {
        src: {
            'attempts': int((raw_site_sources.get(src) or {}).get('attempts', 0)),
            'successes': int((raw_site_sources.get(src) or {}).get('successes', 0)),
        }
        for src in SITE_SOURCES
    }
    site_totals = {
        'days': int(raw_site_totals.get('days', 0)),
        'visitors': int(raw_site_totals.get('visitors', 0)),
        'attempts': int(raw_site_totals.get('attempts', sum(v['attempts'] for v in site_sources.values()))),
        'successes': int(raw_site_totals.get('successes', sum(v['successes'] for v in site_sources.values()))),
        'sources': site_sources,
    }

    # Compute strictly pre-site direct-account counts (zero overlap with site_usage days).
    if acct_total['attempts'] <= 0:
        legacy_a = legacy_s = legacy_f = 0
    elif site_first_day is None:
        legacy_a, legacy_s, legacy_f = acct_total['attempts'], acct_total['successes'], acct_total['failures']
    elif acct_started_day is not None and acct_started_day >= site_first_day:
        legacy_a = legacy_s = legacy_f = 0
    else:
        overlap_a = overlap_s = overlap_f = 0
        for day_key, counts in daily_map.items():
            if day_key >= site_first_day:
                overlap_a += counts[0]
                overlap_s += counts[1]
                overlap_f += counts[2]
        site_first_month = site_first_day[:7]
        for month_key, counts in monthly_map.items():
            if month_key > site_first_month:
                overlap_a += counts[0]
                overlap_s += counts[1]
                overlap_f += counts[2]
        legacy_a = max(0, acct_total['attempts'] - overlap_a)
        legacy_s = max(0, min(legacy_a, acct_total['successes'] - overlap_s))
        legacy_f = max(0, acct_total['failures'] - overlap_f)

    # Identify known daily rows strictly before site_first_day (or all known rows when site_first_day is None).
    pre_site_days = [
        d for d in daily_map
        if (site_first_day is None or d < site_first_day) and d <= today_iso
    ]
    legacy_history_start = None
    if legacy_a > 0 or any(any(daily_map[d]) for d in pre_site_days):
        candidates = []
        if isinstance(daily_started_day, str) and len(daily_started_day) == 10:
            if site_first_day is None or daily_started_day < site_first_day:
                candidates.append(daily_started_day)
        if pre_site_days:
            candidates.append(min(pre_site_days))
        if candidates:
            legacy_history_start = min(candidates)

    unified_history = []
    if legacy_history_start is not None:
        end_legacy = (date.fromisoformat(site_first_day) - timedelta(days=1)) if site_first_day else today_date
        current = max(window_start, date.fromisoformat(legacy_history_start))
        while current <= end_legacy:
            day_key = current.isoformat()
            a, s, f = daily_map.get(day_key, [0, 0, 0])
            row_sources = {'majsoul': {'attempts': a, 'successes': s}} if a > 0 else {}
            unified_history.append({
                'day': day_key,
                'visitors': 0,
                'visitors_known': False,
                'attempts': a,
                'successes': s,
                'failures': f,
                'sources': row_sources,
                'direct': {'attempts': a, 'successes': s, 'failures': f},
                'legacy': True,
            })
            current += timedelta(days=1)

    for row in site_history:
        day_key = row['day']
        a, s, f = daily_map.get(day_key, [0, 0, 0])
        unified_history.append({
            **row,
            'visitors_known': True,
            'direct': {'attempts': a, 'successes': s, 'failures': f},
            'legacy': False,
        })

    if len(unified_history) > UNIFIED_HISTORY_DAYS:
        unified_history = unified_history[-UNIFIED_HISTORY_DAYS:]

    unified_sources = {
        src: {
            'attempts': site_sources[src]['attempts'] + (legacy_a if src == 'majsoul' else 0),
            'successes': site_sources[src]['successes'] + (legacy_s if src == 'majsoul' else 0),
        }
        for src in SITE_SOURCES
    }
    first_candidates = [d for d in (site_first_day, legacy_history_start,
                                    acct_started_day if legacy_a > 0 else None) if d]
    unified_first_day = min(first_candidates) if first_candidates else None
    unified_days = (today_date - date.fromisoformat(unified_first_day)).days + 1 if unified_first_day else 0

    legacy_until_day = (
        (date.fromisoformat(site_first_day) - timedelta(days=1)).isoformat()
        if site_first_day and legacy_a > 0
        else (today_iso if legacy_a > 0 and site_first_day is None else None)
    )
    legacy_started = (
        min(d for d in (acct_started_day, legacy_history_start) if d)
        if (acct_started_day or legacy_history_start) and legacy_a > 0
        else None
    )

    latest = unified_history[-1] if unified_history else {'visitors': 0, 'sources': {}}
    today_sources = (site_usage.get('sources') if isinstance(site_usage, dict) and site_usage.get('sources') else None) or {
        src: latest.get('sources', {}).get(src, {'attempts': 0, 'successes': 0})
        for src in SITE_SOURCES
    }
    today_visitors = site_usage.get('visitors', 0) if isinstance(site_usage, dict) and site_first_day else 0

    return {
        'day': today_iso,
        'visitors': today_visitors,
        'sources': today_sources,
        'first_day': unified_first_day,
        'visitors_first_day': site_first_day,
        'totals': {
            'days': unified_days,
            'visitors': site_totals['visitors'],
            'visitors_days': site_totals['days'],
            'visitors_first_day': site_first_day,
            'attempts': site_totals['attempts'] + legacy_a,
            'successes': site_totals['successes'] + legacy_s,
            'sources': unified_sources,
        },
        'history': unified_history,
        'integration': {
            'unified': legacy_a > 0,
            'legacy_started_day': legacy_started,
            'legacy_until_day': legacy_until_day,
            'legacy_direct': {'attempts': legacy_a, 'successes': legacy_s, 'failures': legacy_f},
            'site_first_day': site_first_day,
            'site_totals': {
                'days': site_totals['days'],
                'visitors': site_totals['visitors'],
                'attempts': site_totals['attempts'],
                'successes': site_totals['successes'],
            },
            'direct_totals': acct_total,
            'direct_today': acct_today,
        },
    }
