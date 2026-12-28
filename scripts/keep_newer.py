"""Two jobs save data: the Full update and the Release watch. When one saves while the other is still running, this keeps the
newer figures from both, so that the slower job does not put older ones back.

  python scripts/keep_newer.py origin/main     before a commit: bring in what was saved there since this checkout

Each figure has three versions: the one this job started from, the one saved meanwhile, and this job's own. If only one of
the two changed it, the change is kept. If both did, the series that reaches the later date wins, and this job's own if level.
"""
import json
import os
import subprocess
import sys

import common as C

GONE = object()


def last(x):  # the latest date in a series of [date, value] rows
    try:
        return max(str(r[0]) for r in x)
    except (TypeError, IndexError, KeyError, ValueError):
        return ''


def merge(base, theirs, ours):
    if ours == theirs or theirs == base:
        return ours
    if ours == base:
        return theirs
    if isinstance(ours, dict) and isinstance(theirs, dict):
        b = base if isinstance(base, dict) else {}
        out = {}
        for k in [*ours, *(k for k in theirs if k not in ours)]:
            v = merge(b.get(k, GONE), theirs.get(k, GONE), ours.get(k, GONE))
            if v is not GONE:
                out[k] = v
        return out
    if ours is GONE or theirs is GONE:
        return theirs if ours is GONE else ours
    if isinstance(ours, list) and isinstance(theirs, list) and last(theirs) > last(ours):
        return theirs
    return ours


def git(*a):
    r = subprocess.run(['git', *a], cwd=C.ROOT, capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else None


def bring_in(ref):
    """Rewrite the data files that both sides changed; returns their names"""
    base = (git('merge-base', 'HEAD', ref) or '').strip()
    if not base:
        return []
    theirs = set((git('diff', '--name-only', base, ref, '--', 'site/data') or '').split())
    ours = set((git('diff', '--name-only', base, '--', 'site/data') or '').split())
    done = []
    for n in sorted(theirs & ours):
        p = os.path.join(C.ROOT, n)
        if not n.endswith('.json') or os.path.basename(n) == 'status.json' or not os.path.exists(p):
            continue
        try:
            with open(p, encoding='utf-8') as f:
                text = f.read()
            mine = json.loads(text)
            new = merge(json.loads(git('show', f'{base}:{n}') or 'null'), json.loads(git('show', f'{ref}:{n}') or 'null'), mine)
        except ValueError:
            continue
        if new != mine:
            C.write_json(os.path.relpath(n, 'site/data'), new)
            done.append(os.path.relpath(n, 'site/data'))
    return done


if __name__ == '__main__':
    print('newer figures kept in:', ', '.join(bring_in(sys.argv[1])) or 'none needed')
