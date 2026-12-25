"""Anonymous daily usage counters using the existing PostgreSQL connection settings."""
from datetime import datetime, timedelta, timezone
import hashlib
import re
from threading import BoundedSemaphore

from postgres_vault import VaultBusy, VaultUnavailable

SEOUL = timezone(timedelta(hours=9))
SOURCES = ('miai', 'majsoul', 'gokujan', 'tenhou', 'json', 'mortal')
VISITOR_ID = re.compile(r'[0-9a-f]{32}')
HISTORY_DAYS = 365


def usage_event(body, day):
    source = body.get('source')
    limited = body.get('limited', False)
    if type(limited) is not bool or (limited and (source != 'majsoul' or body.get('success') is not False)):
        raise ValueError('패보 집계 요청이 올바르지 않습니다.')
    if source == 'visit':
        browser = body.get('browser')
        if not isinstance(browser, str) or not VISITOR_ID.fullmatch(browser):
            raise ValueError('방문 집계 요청이 올바르지 않습니다.')
        visitor = hashlib.sha256(f'{day}:{browser}'.encode()).hexdigest()
        return day, source, visitor, 0
    success = body.get('success')
    if source not in SOURCES or type(success) is not bool:
        raise ValueError('패보 집계 요청이 올바르지 않습니다.')
    return day, source, '', int(success)


class DailyUsage:
    def __init__(self, vault, clock=lambda: datetime.now(SEOUL)):
        self.driver = vault.driver
        self.settings = {**vault.settings, 'application_name': 'paipu-daily-usage',
                         'connect_timeout': '3', 'options': '-c statement_timeout=2000 -c lock_timeout=1000'}
        self.clock = clock
        self.slots = BoundedSemaphore(2)

    def _query(self, sql, params, *, read=False):
        if not self.slots.acquire(blocking=False):
            raise VaultBusy('통계 요청이 몰리고 있습니다. 잠시 후 다시 시도해 주세요.')
        try:
            with self.driver.connect(**self.settings, autocommit=True) as connection:
                cursor = connection.execute(sql, params)
                return cursor.fetchall() if read else None
        except self.driver.Error:
            raise VaultUnavailable('이용 통계 저장소에 연결하지 못했습니다.') from None
        finally:
            self.slots.release()

    def record(self, body):
        day, source, visitor, success = usage_event(body, self.clock().astimezone(SEOUL).date())
        if source == 'visit':
            self._query("""
                INSERT INTO paipu_private.daily_usage (day, source, visitor, attempts, successes)
                VALUES (%s, %s, %s, 1, %s) ON CONFLICT DO NOTHING
                """, (day, source, visitor, success))
        else:
            self._query("""
                INSERT INTO paipu_private.daily_usage AS usage (day, source, visitor, attempts, successes, limited)
                VALUES (%s, %s, %s, 1, %s, %s)
                ON CONFLICT (day, source, visitor) DO UPDATE
                SET attempts = usage.attempts + 1, successes = usage.successes + EXCLUDED.successes,
                    limited = COALESCE(usage.limited, 0) + EXCLUDED.limited
                """, (day, source, visitor, success, int(body.get('limited', False))))

    def today(self):
        day = self.clock().astimezone(SEOUL).date()
        start = day - timedelta(days=HISTORY_DAYS - 1)
        rows = self._query("""
            WITH bounds AS (
                SELECT %s::date AS today, %s::date AS start_day
            ), first_seen AS (
                SELECT min(day) AS first_day FROM paipu_private.daily_usage, bounds WHERE day <= bounds.today
            ), all_time AS (
                SELECT NULL::date AS day, source, sum(attempts)::bigint AS attempts,
                       sum(successes)::bigint AS successes, sum(limited)::bigint AS limited
                FROM paipu_private.daily_usage, bounds WHERE day <= bounds.today GROUP BY source
            ), tallies AS (
                SELECT day, source, sum(attempts)::bigint AS attempts,
                       sum(successes)::bigint AS successes, sum(limited)::bigint AS limited
                FROM paipu_private.daily_usage, bounds WHERE day BETWEEN bounds.start_day AND bounds.today
                GROUP BY day, source
            ), combined AS (
                SELECT day, source, attempts, successes, limited FROM all_time
                UNION ALL
                SELECT day, source, attempts, successes, limited FROM tallies
            )
            SELECT first_day, day, source, attempts, successes, limited FROM first_seen LEFT JOIN combined ON true
            """, (day, start), read=True)
        first_day = rows[0][0]
        by_day = {}
        all_counts = {}
        for _, recorded_day, source, attempts, successes, limited in rows:
            entry = {'attempts': attempts, 'successes': successes}
            if limited is not None:
                entry['limited'] = limited
            if recorded_day is not None:
                by_day.setdefault(recorded_day, {})[source] = entry
            elif source is not None:
                all_counts[source] = entry
        def restrictions(sources):
            values = [row['limited'] for row in sources.values() if 'limited' in row]
            return {'limited': sum(values)} if values else {}
        history = []
        if first_day is not None:
            current = max(start, first_day)
            while current <= day:
                counts = by_day.get(current, {})
                sources = {source: counts[source] for source in SOURCES if source in counts}
                history.append({'day': current.isoformat(),
                                'visitors': counts.get('visit', {}).get('attempts', 0),
                                **restrictions(sources),
                                'attempts': sum(row['attempts'] for row in sources.values()),
                                'successes': sum(row['successes'] for row in sources.values()),
                                'sources': sources})
                current += timedelta(days=1)
        total_sources = {source: all_counts.get(source, {'attempts': 0, 'successes': 0})
                         for source in SOURCES}
        totals = {
            'days': (day - first_day).days + 1 if first_day is not None else 0,
            'visitors': all_counts.get('visit', {}).get('attempts', 0),
            **restrictions(total_sources),
            'attempts': sum(row['attempts'] for row in total_sources.values()),
            'successes': sum(row['successes'] for row in total_sources.values()),
            'sources': total_sources,
        }
        latest = history[-1] if history else {'visitors': 0, 'sources': {}}
        return {
            'day': day.isoformat(),
            'visitors': latest['visitors'],
            'sources': {source: latest['sources'].get(source, {'attempts': 0, 'successes': 0})
                        for source in SOURCES},
            'first_day': first_day.isoformat() if first_day else None,
            'totals': totals,
            'history': history,
        }
