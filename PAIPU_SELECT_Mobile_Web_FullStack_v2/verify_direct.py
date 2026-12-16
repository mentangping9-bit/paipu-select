"""Local, interactive single-account check. No web server, replay cache or report providers.

Run python verify_direct.py --region jp --enroll once with a new local vault.
Omit --enroll to verify restored credentials. Keep the Fernet key in a password
manager. Neither the key nor an OTP is accepted on the command line.
"""
import argparse
import asyncio
import getpass
import os
from pathlib import Path
import re
import sys
import time
import warnings

from regional_auth import regional_client
from service_account import AccountPool, ServiceAccount, SessionVault
from sdk_diagnostics import failure

TARGET = 'https://game.mahjongsoul.com/?paipu=261216-7acdc3f9-f2ea-4c46-960d-daa35fe68263_a917631742'


async def enroll(account, session_type, prompt):
    sdk = regional_client(account.region)
    await sdk.public_config()
    await sdk.send_email_code(account.email)
    code = prompt('Email verification code: ').strip()
    if not re.fullmatch(r'[0-9]{4,10}', code):
        raise ValueError()
    verified = await sdk.exchange_email_code(account.email, code)
    now = time.monotonic()
    session = session_type(now, now, email=account.email, region=account.region,
                           uid=verified.uid, token=verified.token, device_id=verified.device_id,
                           fresh_token_at=now)
    if not account.enroll(session):
        raise RuntimeError()


def verify(server, account, *, register, prompt):
    server._converter()
    if register:
        if account.vault.path.exists():
            raise FileExistsError()
        # Create the private directory before requesting mail.
        account.vault.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        asyncio.run(enroll(account, server.Session, prompt))
    elif not account.ready_session():
        raise ValueError()
    pool = AccountPool([account])
    try:
        record = pool.fetch(TARGET, server.fetch_from_mahjongsoul)
        return len(server.check_tenhou(record)['log'])
    finally:
        server.game_runtime.run(server.game_connections.close_all())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--region', required=True, choices=('kr', 'jp', 'en'))
    parser.add_argument('--enroll', action='store_true', help='send one email for a new vault')
    args = parser.parse_args()
    if not sys.stdin.isatty() or any(k.startswith('PAIPU_') for k in os.environ):
        parser.error('Use an interactive local terminal without service environment variables.')
    import server
    warnings.simplefilter('error', getpass.GetPassWarning)
    email = getpass.getpass('Account email: ').strip().lower()
    if not server.EMAIL.fullmatch(email) or len(email) > 254:
        raise ValueError()
    path = Path(__file__).resolve().parent / '.local' / 'direct.session.enc'
    vault = SessionVault(str(path), getpass.getpass('Local Fernet key: '), server.PUBLIC)
    # Serialize enrollment and rotation across local CLI invocations.
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    lock = path.with_suffix('.session')
    with lock.open('xb'):
        pass
    try:
        account = ServiceAccount(email, args.region, server.Session, vault)
        count = verify(server, account, register=args.enroll, prompt=getpass.getpass)
    finally:
        lock.unlink()
    print('Verified direct replay. Rounds:', count)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('Verification stopped.', type(exc).__name__, failure(exc) or {}, file=sys.stderr)
        sys.exit(1)
