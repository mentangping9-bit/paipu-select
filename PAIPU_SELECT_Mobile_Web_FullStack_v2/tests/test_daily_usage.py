from datetime import date, datetime, timezone
from types import SimpleNamespace
import pytest

from daily_usage import DailyUsage
from test_security import KEY, endpoint, request


def test_usage_history_uses_seoul_days_and_preserves_today_by_source(monkeypatch):
    dec8, dec10 = date(2026, 12, 8), date(2026, 12, 10)
    usage = DailyUsage(SimpleNamespace(driver=None, settings={}),
                       clock=lambda: datetime(2026, 12, 9, 15, 5, tzinfo=timezone.utc))

    def query(sql, params, *, read):
        assert params == (dec10, date(2025, 12, 11))
        assert read
        return [(dec8, None, 'visit', 2, 0, None), (dec8, None, 'miai', 3, 2, None),
                (dec8, None, 'majsoul', 5, 4, None), (dec8, None, 'gokujan', 3, 1, None),
                (dec8, dec8, 'visit', 2, 0, None), (dec8, dec8, 'miai', 3, 2, None),
                (dec8, dec10, 'majsoul', 5, 4, None), (dec8, dec10, 'gokujan', 3, 1, None)]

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
        (date(2024, 1, 1), None, 'visit', 120, 0, None),
        (date(2024, 1, 1), None, 'majsoul', 45, 40, None),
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
    monkeypatch.setattr(usage, '_query', lambda *a, **kw: [(None, None, None, None, None, None)])
    result = usage.today()
    assert result['first_day'] is None and result['history'] == []
    assert result['totals']['days'] == 0 and result['totals']['visitors'] == 0 and result['totals']['attempts'] == 0


def test_usage_limits_are_an_exclusive_subset_of_submissions(monkeypatch):
    day = date(2026, 12, 26)
    usage = DailyUsage(SimpleNamespace(driver=None, settings={}),
                       clock=lambda: datetime(2026, 12, 26, tzinfo=timezone.utc))
    writes = []
    def query(sql, params, *, read=False):
        if read:
            return [(day, None, 'majsoul', 6, 3, 2), (day, day, 'majsoul', 6, 3, 2)]
        writes.append(params)
    monkeypatch.setattr(usage, '_query', query)
    for ok, limited in [(True, False), (False, False), (False, True)]:
        usage.record({'source':'majsoul', 'success':ok, 'limited':limited})
    assert [w[-2:] for w in writes] == [(1, 0), (0, 0), (0, 1)]
    for source, ok, limit in [('majsoul', True, True), ('miai', False, True), ('majsoul', False, 1)]:
        with pytest.raises(ValueError):
            usage.record({'source':source, 'success':ok, 'limited':limit})
    result = usage.today()
    for data in (result['history'][-1], result['totals']):
        assert data['limited'] == 2 and data['attempts'] == 6 and data['successes'] == 3
        assert data['sources']['majsoul']['limited'] == 2


def test_direct_chart_preserves_retained_days_and_does_not_guess_missing_history():
    import account_usage

    now = datetime(2026, 12, 17, 12, 0, tzinfo=account_usage.KST).timestamp()
    saved = {}
    # Expired days belong only to the cumulative count.
    for offset in (181, 179, 35, 0):
        at = now - offset * 86400
        account_usage.record(saved, 1, 'attempt', at)
        account_usage.record(saved, 1, 'success', at + 1)
    assert len(account_usage.daily_snapshot(saved, now)['days']) == 30
    days = account_usage.daily_snapshot(saved, now, include_archive=True)['days']
    assert len(days) == 180
    assert days[0]['attempts'] == days[-1]['attempts'] == 1
    assert sum(d['attempts'] for d in days) == 3
    assert account_usage.summary(saved, now)['total']['attempts'] == 4

    # Vault snapshots from before archiving only have the last 30 days.
    del saved['usage']['daily']['archive']
    assert len(account_usage.daily_snapshot(saved, now, include_archive=True)['days']) == 30


def test_direct_chart_includes_archived_days_once():
    import account_usage

    start = datetime(2026, 12, 5, 12, 0, tzinfo=account_usage.KST).timestamp()
    saved = {}
    # Five direct lookups, four days off, then one per day for 45 days.
    for i in range(5):
        account_usage.record(saved, 1, 'attempt', start + i * 3600)
        account_usage.record(saved, 1, 'success', start + i * 3600 + 10)
    post_start = datetime(2026, 12, 10, 12, 0, tzinfo=account_usage.KST).timestamp()
    for offset in range(45):
        ts = post_start + offset * 86400
        account_usage.record(saved, 1, 'attempt', ts)
        account_usage.record(saved, 1, 'success', ts + 5)

    assert len(saved['usage']['daily']['days']) <= 30
    assert '2026-12-05' in saved['usage']['daily']['archive']
    assert '2026-12-10' in saved['usage']['daily']['archive']

    now_jan = post_start + 44 * 86400
    days = account_usage.daily_snapshot(saved, now_jan, include_archive=True)['days']
    assert len(days) == 50
    assert days[0]['day'] == '2026-12-05' and days[0]['successes'] == 5
    assert all(day['attempts'] == 0 for day in days[1:5])
    assert sum(d['successes'] for d in days) == 50
    assert account_usage.summary(saved, now_jan)['total']['attempts'] == 50


def test_operator_endpoints_keep_site_and_direct_activity_separate(endpoint):
    import json
    from unittest.mock import patch
    import account_usage
    import server

    oct25 = datetime(2026, 10, 25, 12, 0, tzinfo=account_usage.KST).timestamp()
    dec17 = datetime(2026, 12, 17, 15, 0, tzinfo=account_usage.KST).timestamp()
    saved = {
        'version': 1,
        'usage': {
            'version': 1,
            'started_at': oct25,
            'accounts': {'1': {'total': [80, 75, 5], 'day': '2026-12-17', 'today': [10, 9, 1]}},
            'daily': {'started_day': '2026-12-08', 'days': {'2026-12-08': [20, 19, 1], '2026-12-17': [10, 9, 1]}},
        },
    }
    site_payload = {
        'day': '2026-12-17',
        'visitors': 12,
        'sources': {'majsoul': {'attempts': 12, 'successes': 11}},
        'first_day': '2026-12-09',
        'totals': {
            'days': 9, 'visitors': 50, 'attempts': 20, 'successes': 18,
            'sources': {'majsoul': {'attempts': 12, 'successes': 11}, 'miai': {'attempts': 8, 'successes': 7}},
        },
        'history': [{'day': '2026-12-17', 'visitors': 12, 'attempts': 12, 'successes': 11,
                     'sources': {'majsoul': {'attempts': 12, 'successes': 11}}}],
    }
    fake_pool = SimpleNamespace(
        registry=None,
        operator_status=lambda: {
            'accounts': [],
            'daily_usage': account_usage.daily_snapshot(saved, dec17, include_archive=True),
            'usage_summary': account_usage.summary(saved, dec17),
        },
    )
    with patch.multiple(server, OPERATOR_KEY=KEY, service_pool=fake_pool,
                        daily_usage=SimpleNamespace(today=lambda: site_payload)):
        status, _, raw = request(endpoint, '/api/operator/usage', {}, {'X-Paipu-Operator-Key': KEY})
        assert status == 200
        body = json.loads(raw)
        # Site input includes cached replays and may span multiple providers in a day.
        assert body == site_payload
        assert body['totals']['attempts'] == 20
        assert body['history'][-1]['attempts'] == 12

        status, _, raw = request(endpoint, '/api/auth/accounts', {}, {'X-Paipu-Operator-Key': KEY})
        assert status == 200
        acct = json.loads(raw)
        assert acct['usage_summary']['total'] == {'attempts': 80, 'successes': 75, 'failures': 5}
        assert acct['usage_summary']['today']['attempts'] == 10
        assert acct['daily_usage']['days'][-1]['attempts'] == 10
        assert acct['replay_provider'] == server.REPLAY_PROVIDER
        assert 'game_connection_reuse' in acct
        assert 'resolved_versions' in acct
