from datetime import date, datetime, timezone
from types import SimpleNamespace

from daily_usage import DailyUsage
from test_security import KEY, endpoint, request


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


def test_merge_with_site_usage_integrates_legacy_direct_without_double_counting():
    import account_usage

    oct25 = datetime(2026, 10, 25, 12, 0, tzinfo=account_usage.KST).timestamp()
    dec17 = datetime(2026, 12, 17, 15, 0, tzinfo=account_usage.KST).timestamp()
    # 500 historical direct lookups total; 50 of them occurred on 2026-12-17 (overlapping site_usage).
    saved = {
        'version': 1,
        'usage': {
            'version': 1,
            'started_at': oct25,
            'accounts': {
                '1': {'total': [500, 460, 40], 'day': '2026-12-17', 'today': [50, 48, 2]},
            },
            'daily': {
                'started_day': '2026-12-07',
                'days': {
                    '2026-12-07': [20, 18, 2],
                    '2026-12-08': [15, 14, 1],
                    '2026-12-17': [50, 48, 2],
                },
            },
        },
    }
    site_usage = {
        'day': '2026-12-17',
        'visitors': 30,
        'sources': {
            'majsoul': {'attempts': 55, 'successes': 53},
            'miai': {'attempts': 10, 'successes': 9},
            'gokujan': {'attempts': 5, 'successes': 5},
            'tenhou': {'attempts': 0, 'successes': 0},
            'json': {'attempts': 0, 'successes': 0},
            'mortal': {'attempts': 0, 'successes': 0},
        },
        'first_day': '2026-12-09',
        'totals': {
            'days': 9,
            'visitors': 210,
            'attempts': 120,
            'successes': 100,
            'sources': {
                'majsoul': {'attempts': 70, 'successes': 60},
                'miai': {'attempts': 30, 'successes': 25},
                'gokujan': {'attempts': 20, 'successes': 15},
                'tenhou': {'attempts': 0, 'successes': 0},
                'json': {'attempts': 0, 'successes': 0},
                'mortal': {'attempts': 0, 'successes': 0},
            },
        },
        'history': [
            {'day': '2026-12-09', 'visitors': 20, 'attempts': 10, 'successes': 8,
             'sources': {'miai': {'attempts': 10, 'successes': 8}}},
            {'day': '2026-12-17', 'visitors': 30, 'attempts': 70, 'successes': 67,
             'sources': {'majsoul': {'attempts': 55, 'successes': 53}, 'miai': {'attempts': 10, 'successes': 9},
                         'gokujan': {'attempts': 5, 'successes': 5}}},
        ],
    }

    merged = account_usage.merge_with_site_usage(site_usage, saved, dec17)
    # Disjoint legacy direct = 500 - 50 = 450 attempts, 460 - 48 = 412 successes (NO double count of Dec 17!).
    assert merged['integration']['unified'] is True
    assert merged['integration']['legacy_direct'] == {'attempts': 450, 'successes': 412, 'failures': 38}
    assert merged['integration']['legacy_started_day'] == '2026-10-25'
    assert merged['integration']['legacy_until_day'] == '2026-12-08'
    assert merged['totals']['attempts'] == 120 + 450
    assert merged['totals']['successes'] == 100 + 412
    assert merged['totals']['sources']['majsoul'] == {'attempts': 70 + 450, 'successes': 60 + 412}
    assert merged['totals']['sources']['miai'] == {'attempts': 30, 'successes': 25}
    # Visitors stay strictly attributed to the site-analytics window.
    assert merged['totals']['visitors'] == 210
    assert merged['totals']['visitors_first_day'] == '2026-12-09'
    assert merged['totals']['visitors_days'] == 9
    assert merged['first_day'] == '2026-10-25'
    # Legacy daily rows (Dec 7 & Dec 8) are prepended with visitors_known=False; Dec 17 has direct attached.
    assert [row['day'] for row in merged['history']] == ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-17']
    assert merged['history'][0]['legacy'] is True and merged['history'][0]['visitors_known'] is False
    assert merged['history'][0]['attempts'] == 20 and merged['history'][0]['successes'] == 18
    assert merged['history'][-1]['visitors_known'] is True
    assert merged['history'][-1]['direct'] == {'attempts': 50, 'successes': 48, 'failures': 2}


def test_account_usage_archive_retains_pruned_days_for_long_term_overlap_cancellation():
    import account_usage

    start = datetime(2026, 12, 5, 12, 0, tzinfo=account_usage.KST).timestamp()
    saved = {}
    # Record 5 lookups before Dec 9 (legacy) and 40 daily lookups after Dec 9 (spanning > 30 days).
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
    site_usage = {
        'day': account_usage.day_at(now_jan),
        'visitors': 10,
        'sources': {'majsoul': {'attempts': 1, 'successes': 1}},
        'first_day': '2026-12-09',
        'totals': {
            'days': 46,
            'visitors': 400,
            'attempts': 45,
            'successes': 45,
            'sources': {'majsoul': {'attempts': 45, 'successes': 45}},
        },
        'history': [{'day': account_usage.day_at(now_jan), 'visitors': 10, 'attempts': 1, 'successes': 1,
                     'sources': {'majsoul': {'attempts': 1, 'successes': 1}}}],
    }
    merged = account_usage.merge_with_site_usage(site_usage, saved, now_jan)
    # Even 45 days later (after Dec 10 rolled out of 30d window), exact legacy baseline is STILL 5!
    assert merged['integration']['legacy_direct'] == {'attempts': 5, 'successes': 5, 'failures': 0}
    assert merged['totals']['attempts'] == 50
    assert merged['totals']['successes'] == 50


def test_operator_endpoints_return_unified_usage_and_runtime_telemetry(endpoint, monkeypatch):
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
        read_usage_snapshot=lambda: (saved, dec17),
        operator_status=lambda: {'accounts': [], 'daily_usage': {'days': []}},
    )
    with patch.multiple(server, OPERATOR_KEY=KEY, service_pool=fake_pool,
                        daily_usage=SimpleNamespace(today=lambda: site_payload)):
        status, _, raw = request(endpoint, '/api/operator/usage', {}, {'X-Paipu-Operator-Key': KEY})
        assert status == 200
        body = json.loads(raw)
        assert body['integration']['legacy_direct'] == {'attempts': 70, 'successes': 66, 'failures': 4}
        assert body['totals']['attempts'] == 90
        assert body['totals']['successes'] == 84

        status, _, raw = request(endpoint, '/api/auth/accounts', {}, {'X-Paipu-Operator-Key': KEY})
        assert status == 200
        acct = json.loads(raw)
        assert acct['replay_provider'] == server.REPLAY_PROVIDER
        assert 'game_connection_reuse' in acct
        assert 'resolved_versions' in acct
