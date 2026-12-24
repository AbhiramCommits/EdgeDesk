"""Write wrangler.remote.toml: the local config with the real ids and Workers AI."""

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
config += '\n[ai]\nbinding = "AI"\n'
(API / "wrangler.remote.toml").write_text(config)
print("wrote packages/api/wrangler.remote.toml")
