"""Anonymous daily usage counters using the existing PostgreSQL connection settings."""
from datetime import datetime, timedelta, timezone
import hashlib
import re
from threading import BoundedSemaphore

from postgres_vault import VaultBusy, VaultUnavailable

SEOUL = timezone(timedelta(hours=9))
SOURCES = ('miai', 'majsoul', 'gokujan', 'tenhou', 'json', 'mortal')
VISITOR_ID = re.compile(r'[0-9a-f]{32}')


def usage_event(body, day):
    source = body.get('source')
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
                INSERT INTO paipu_private.daily_usage AS usage (day, source, visitor, attempts, successes)
                VALUES (%s, %s, %s, 1, %s)
                ON CONFLICT (day, source, visitor) DO UPDATE
                SET attempts = usage.attempts + 1, successes = usage.successes + EXCLUDED.successes
                """, (day, source, visitor, success))

    def today(self):
        day = self.clock().astimezone(SEOUL).date()
        rows = self._query("""
            SELECT source, sum(attempts)::bigint, sum(successes)::bigint
            FROM paipu_private.daily_usage WHERE day = %s GROUP BY source
            """, (day,), read=True)
        counts = {source: (attempts, successes) for source, attempts, successes in rows}
        return {
            'day': day.isoformat(),
            'visitors': counts.get('visit', (0, 0))[0],
            'sources': {source: dict(zip(('attempts', 'successes'), counts.get(source, (0, 0))))
                        for source in SOURCES},
        }
