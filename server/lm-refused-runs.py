#!/usr/bin/env python3
"""Tallies, hour by hour, how the server answered the runs it was sent.

A refused run leaves no row: only Caddy's access log saw it, and that log keeps
a few hours. lm-daily-counts.sh pipes the log in every hour; the state file
keeps counts by hour, platform and status, never an address or a player.
Prints one JSON object: day (Europe/Brussels) -> counts.

  (zcat access-*.gz; cat access.log) | lm-refused-runs.py <state.json>
"""
import collections
import datetime
import json
import os
import re
import sys
import zoneinfo

KEEP_DAYS = 120
BRUSSELS = zoneinfo.ZoneInfo('Europe/Brussels')
PLATFORM = re.compile(r'platform=([a-z0-9]+)')

path = sys.argv[1]
try:
    with open(path) as file:
        state = json.load(file)
except FileNotFoundError:
    state = {}

seen = collections.defaultdict(collections.Counter)
first, last = None, None
for line in sys.stdin:
    try:
        entry = json.loads(line)
        at, request = entry['ts'], entry['request']
    except (ValueError, KeyError, TypeError):
        continue
    first = at if first is None else min(first, at)
    last = at if last is None else max(last, at)
    if request.get('method') != 'POST' or request.get('uri', '').split('?')[0] != '/rest/v1/runs':
        continue
    client = ' '.join(request.get('headers', {}).get('X-Client-Info', []))
    platform = PLATFORM.search(client)
    seen[int(at // 3600)][f"{platform[1] if platform else 'inconnue'} {entry.get('status', 0)}"] += 1

# Only the hours the log holds whole: a cut one would overwrite a full count.
if first is not None:
    for hour in range(int(first // 3600) + 1, int(last // 3600)):
        state[str(hour)] = dict(seen.get(hour, {}))
    oldest = int(last // 3600) - KEEP_DAYS * 24
    state = {hour: counts for hour, counts in state.items() if int(hour) >= oldest}
    with open(path + '.new', 'w') as file:
        json.dump(state, file)
    os.replace(path + '.new', path)

days = {}
for hour, counts in state.items():
    day = datetime.datetime.fromtimestamp(int(hour) * 3600, BRUSSELS).date().isoformat()
    out = days.setdefault(day, {'heures_relevees': 0, 'tentatives': 0, 'refusees': 0, 'refusees_par_plateforme': {}, 'refusees_par_code': {}})
    out['heures_relevees'] += 1
    for key, count in counts.items():
        platform, status = key.split(' ')
        out['tentatives'] += count
        if not status.startswith('2'):
            out['refusees'] += count
            for name, value in (('refusees_par_plateforme', platform), ('refusees_par_code', status)):
                out[name][value] = out[name].get(value, 0) + count
print(json.dumps(days, sort_keys=True))
