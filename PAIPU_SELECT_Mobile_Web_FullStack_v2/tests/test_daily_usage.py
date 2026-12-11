from datetime import date, datetime, timezone
from types import SimpleNamespace

from daily_usage import DailyUsage


def test_usage_history_uses_seoul_days_and_preserves_today_by_source(monkeypatch):
    dec8, dec10 = date(2026, 12, 8), date(2026, 12, 10)
    usage = DailyUsage(SimpleNamespace(driver=None, settings={}),
                       clock=lambda: datetime(2026, 12, 9, 15, 5, tzinfo=timezone.utc))

    def query(sql, params, *, read):
        assert params == (dec10, date(2025, 12, 11))
        assert read
        return [(dec8, None, 'visit', 2, 0), (dec8, None, 'miai', 3, 2),
                (dec8, None, 'majsoul', 5, 4), (dec8, None, 'gokujan', 3, 1),
                (dec8, dec8, 'visit', 2, 0), (dec8, dec8, 'miai', 3, 2),
                (dec8, dec10, 'majsoul', 5, 4), (dec8, dec10, 'gokujan', 3, 1)]

    monkeypatch.setattr(usage, '_query', query)
    result = usage.today()
    assert result['day'] == '2026-12-10'
    assert result['first_day'] == '2026-12-08'
    assert result['sources']['majsoul'] == {'attempts': 5, 'successes': 4}
    assert result['totals'] == {
        'days': 3,
        'visitors': 2,
        'attempts': 11,
        'successes': 7,
        'sources': {
            'miai': {'attempts': 3, 'successes': 2},
            'majsoul': {'attempts': 5, 'successes': 4},
            'gokujan': {'attempts': 3, 'successes': 1},
            'tenhou': {'attempts': 0, 'successes': 0},
            'json': {'attempts': 0, 'successes': 0},
            'mortal': {'attempts': 0, 'successes': 0},
        },
    }
    assert result['history'] == [
        {'day': '2026-12-08', 'visitors': 2, 'attempts': 3, 'successes': 2,
         'sources': {'miai': {'attempts': 3, 'successes': 2}}},
        {'day': '2026-12-09', 'visitors': 0, 'attempts': 0, 'successes': 0, 'sources': {}},
        {'day': '2026-12-10', 'visitors': 0, 'attempts': 8, 'successes': 5,
         'sources': {'majsoul': {'attempts': 5, 'successes': 4}, 'gokujan': {'attempts': 3, 'successes': 1}}},
    ]


def test_usage_history_limits_view_but_reports_older_first_day(monkeypatch):
    usage = DailyUsage(SimpleNamespace(driver=None, settings={}),
                       clock=lambda: datetime(2026, 12, 9, 15, 5, tzinfo=timezone.utc))
    monkeypatch.setattr(usage, '_query', lambda *a, **kw: [
        (date(2024, 1, 1), None, 'visit', 120, 0),
        (date(2024, 1, 1), None, 'majsoul', 45, 40),
    ])
    result = usage.today()
    assert result['first_day'] == '2024-01-01'
    assert result['totals']['days'] == 1075
    assert result['totals']['visitors'] == 120
    assert result['totals']['attempts'] == 45
    assert result['totals']['successes'] == 40
    assert result['totals']['sources']['majsoul'] == {'attempts': 45, 'successes': 40}
    assert len(result['history']) == 365
    assert result['history'][0]['day'] == '2025-12-11'
    monkeypatch.setattr(usage, '_query', lambda *a, **kw: [(None, None, None, None, None)])
    result = usage.today()
    assert result['first_day'] is None and result['history'] == []
    assert result['totals']['days'] == 0 and result['totals']['visitors'] == 0 and result['totals']['attempts'] == 0
