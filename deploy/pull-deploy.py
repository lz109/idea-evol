#!/usr/bin/env python3
"""Deploy only the latest main commit after this repository's test job passes.
Runs as a systemd oneshot, not as a general-purpose GitHub Actions runner.
"""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import urllib.request

BASE = Path('/opt/idea-evol-deployer')
RELEASES = Path('/opt/idea-evol-releases')
REPO = 'lz109/idea-evol'


def run(*args, cwd=None, capture=False):
    return subprocess.run(args, cwd=cwd, check=True, text=True,
                          stdout=subprocess.PIPE if capture else None,
                          timeout=600).stdout


def api(path):
    request = urllib.request.Request('https://api.github.com/repos/' + REPO + path,
                                     headers={'Accept': 'application/vnd.github+json',
                                              'User-Agent': 'idea-evol-deployer'})
    with urllib.request.urlopen(request, timeout=25) as response:
        return json.load(response)


def compose(release, *args, capture=False):
    return run('docker', 'compose', '--env-file', 'deploy/deploy.env',
               '-f', 'deploy/compose.yaml', *args, cwd=release, capture=capture)


def set_env(file, values):
    lines = file.read_text().splitlines()
    for key, value in values.items():
        lines = [line for line in lines if not line.startswith(key + '=')]
        lines.append(key + '=' + value)
    file.write_text('\n'.join(lines) + '\n')
    file.chmod(0o600)


def main():
    os.umask(0o077)
    BASE.mkdir(exist_ok=True)
    runs = api('/actions/workflows/deploy.yml/runs?branch=main&per_page=10')['workflow_runs']
    candidates = [r for r in runs if r['event'] in ('push', 'workflow_dispatch') and r['head_branch'] == 'main']
    if not candidates:
        return
    latest = max(candidates, key=lambda r: r['run_number'])
    sha = latest['head_sha']
    if not re.fullmatch(r'[0-9a-f]{40}', sha):
        raise ValueError('Invalid commit')
    state_file = BASE / 'state.json'
    state = json.loads(state_file.read_text()) if state_file.exists() else {}
    attempt = str(latest['id']) + '-' + str(latest['run_attempt'])
    if state.get('deployed') == sha or state.get('failed_attempt') == attempt:
        return
    if latest.get('conclusion') in ('failure', 'cancelled', 'timed_out'):
        return
    jobs = api(f"/actions/runs/{latest['id']}/attempts/{latest['run_attempt']}/jobs")['jobs']
    tests = [j for j in jobs if j['name'] == 'test']
    if len(tests) != 1 or tests[0]['conclusion'] != 'success':
        return
    checkout = BASE / 'repo'
    if not checkout.exists():
        run('git', 'clone', '--no-checkout', '--depth=1', 'https://github.com/' + REPO + '.git', str(checkout))
    run('git', 'fetch', '--depth=1', 'origin', 'main', cwd=checkout)
    if run('git', 'rev-parse', 'FETCH_HEAD', cwd=checkout, capture=True).strip() != sha:
        print('Superseded commit; waiting for current main tests', flush=True)
        return
    current_link = BASE / 'current'
    previous = current_link.resolve() if current_link.exists() else Path('/opt/idea-evol')
    RELEASES.mkdir(exist_ok=True)
    release = RELEASES / sha
    release.mkdir(exist_ok=True)
    archive = BASE / 'source.tar'
    run('git', 'archive', '--format=tar', '--output=' + str(archive), sha, cwd=checkout)
    run('tar', '-xf', str(archive), '-C', str(release))
    archive.unlink()
    for relative in ('.env.production', '.env.migration', 'deploy/deploy.env'):
        shutil.copy2(previous / relative, release / relative)
        (release / relative).chmod(0o600)
    shutil.copytree(previous / 'deploy/secrets', release / 'deploy/secrets', dirs_exist_ok=True)
    set_env(release / 'deploy/deploy.env', {'APP_VERSION': sha, 'DEPLOYMENT_SHA': sha})
    # A changed experimental protocol must not silently modify an existing class.
    def protocol(directory):
        found = re.search(r'PROMPT_VERSION\s*=\s*["\x27]([^"\x27]+)',
                          (directory / 'api/_classroom-ai.js').read_text())
        if not found:
            raise ValueError('Missing protocol version')
        return found.group(1)
    if protocol(previous) != protocol(release):
        set_env(release / '.env.production', {'CLASSROOM_SESSION_ID': 'classroom-' + sha[:12]})
    activated = False
    try:
        compose(release, 'config', '--quiet')
        compose(release, 'build', 'app')
        run('git', 'fetch', '--depth=1', 'origin', 'main', cwd=checkout)
        if run('git', 'rev-parse', 'FETCH_HEAD', cwd=checkout, capture=True).strip() != sha:
            print('Build superseded; not activating', flush=True)
            return
        compose(release, 'run', '--rm', '-T', 'migrate')
        activated = True
        compose(release, 'up', '-d', '--wait', '--wait-timeout', '120', 'app', 'web')
        check = run('curl', '--fail', '--silent', '--show-error', '--retry', '5',
                    '--retry-all-errors', '--max-time', '15', '--resolve',
                    'idea-evol.cloud:443:127.0.0.1', 'https://idea-evol.cloud/readyz', capture=True)
        assert json.loads(check).get('deploymentSha') == sha, 'Release health check mismatch'
        temporary = BASE / 'current.next'
        temporary.unlink(missing_ok=True)
        temporary.symlink_to(release)
        temporary.replace(current_link)
        state_file.write_text(json.dumps({'deployed': sha, 'previous': str(previous)}))
        print('DEPLOYED ' + sha, flush=True)
    except Exception:
        if activated:
            print('Restoring previous application release', flush=True)
            compose(previous, 'up', '-d', '--wait', '--wait-timeout', '120', 'app', 'web')
        state['failed_attempt'] = attempt
        state_file.write_text(json.dumps(state))
        raise


if __name__ == '__main__':
    main()
