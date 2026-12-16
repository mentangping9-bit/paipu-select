"""Mahjong Soul retrieval. Direct mode never receives a report importer."""
from urllib.parse import urlsplit


def provider_name(value):
    name = value.strip().lower()
    if name not in ('direct', 'ricochet'):
        raise ValueError('PAIPU_REPLAY_PROVIDER must be direct or ricochet')
    return name


def direct_replay(url, session, visitor, *, pool, service_account, queue, admission, fetch):
    if urlsplit(url).hostname in ('game.maj-soul.com', 'game.maj-soul.net'):
        raise ValueError('중국 서버 링크는 별도의 중국 서버 계정 인증이 필요합니다.')
    managed = pool.registry is not None
    if not managed:
        session = next((a.ready_session() for a in pool.accounts if a.status()['shared_ready']), None) or session
        session = session or service_account.ready_session()
        if not session or not session.uid or not session.token:
            message = ('공용 조회 계정의 최초 인증이 필요합니다. 운영자 설정 화면에서 인증해 주세요.'
                       if service_account.configured else '먼저 Yostar 이메일 인증을 완료해 주세요.')
            return 401, {'error': message, 'needs_auth': True}, {}
        if not pool.owner(session):
            return 200, fetch(url, session), {}
    from paipu_vendor.mahjong_url_parser.urls import parse_replay_url
    key = ('international', parse_replay_url(url).replay_id)
    if queue is not None:
        status, result, cache = queue.submit(key, visitor(), pool.queued_fetch(url, fetch))
    else:
        result, cache = admission.run(key, visitor(), lambda: pool.fetch(url, fetch))
        status = 200
    return status, result, {'X-Paipu-Cache': cache}
