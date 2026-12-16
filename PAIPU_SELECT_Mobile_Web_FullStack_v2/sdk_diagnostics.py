"""Allowlisted Yostar incident data. No request or response bodies are retained."""
STAGES = ('sdk_config', 'send_code', 'exchange_code', 'sdk_login', 'sdk_refresh')
REASONS = {'http_status', 'invalid_json', 'response_too_large', 'missing_session',
           'timeout', 'network_error'}


def failure(error, fallback=None):
    stage = getattr(error, 'stage', None) or fallback
    if stage not in STAGES:
        return None
    if type(error).__name__ == 'YostarApiError':
        code = getattr(error, 'code', None)
        item = {'stage': stage, 'reason': 'provider_code'}
        if type(code) is int and abs(code) <= 2147483647:
            item['server_code'] = code
        return item
    if type(error).__name__ != 'YostarResponseError':
        return None
    reason = getattr(error, 'reason', None)
    item = {'stage': stage, 'reason': reason if reason in REASONS else 'invalid_json'}
    status = getattr(error, 'http_status', None)
    if reason == 'http_status' and type(status) is int and 100 <= status <= 599:
        item['upstream_status'] = status
        fmt = getattr(error, 'response_format', None)
        if fmt in ('json', 'html', 'other'):
            item['response_format'] = fmt
    return item


def remember(saved, item, slot, now):
    # An enrollment failure must not start or increment replay counters.
    import account_usage
    saved.setdefault('usage', {'version': 1, 'started_at': None, 'accounts': {}})
    recent = account_usage.state(saved, now).setdefault('sdk_failures', {})
    recent[item['stage']] = {**item, 'slot': slot, 'at': now}
