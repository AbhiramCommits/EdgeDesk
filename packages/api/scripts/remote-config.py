"""Write wrangler.remote.toml: the local config with the real ids, and triage by Workers AI instead of the rules."""

import os
from pathlib import Path

API = Path(__file__).resolve().parents[1]
REPLACE = {
    'database_id = "local"': ("D1_DATABASE_ID", 'database_id = "{}"'),
    'id = "00000000000000000000000000000001"': ("KV_NAMESPACE_ID", 'id = "{}"'),
}

config = (API / "wrangler.toml").read_text()
for local, (variable, template) in REPLACE.items():
    value = os.environ.get(variable, "")
    if not value:
        raise SystemExit(f"{variable} is not set")
    if config.count(local) != 1:
        raise SystemExit(f"expected exactly one line {local!r} in wrangler.toml")
    config = config.replace(local, template.format(value))
if config.count('TRIAGE_MODE = "rules"') != 1:
    raise SystemExit("expected exactly one TRIAGE_MODE in wrangler.toml")
config = config.replace('TRIAGE_MODE = "rules"', 'TRIAGE_MODE = "llm"')
config += '\n[ai]\nbinding = "AI"\n'
(API / "wrangler.remote.toml").write_text(config)
print("wrote packages/api/wrangler.remote.toml")
