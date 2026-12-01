"""Load litellm/config.yaml into a LiteLLM Router and call aliases the way the proxy does.

Usage (from the repo root):
  uvx --with pyyaml --from litellm python .claude/skills/litellm-config/scripts/router-probe.py [alias ...]

Defaults to auto, embedding and tts. Reads only the provider keys the config
references from litellm/.env, by itself; prints statuses and sizes, never a key.
Speech output is saved to <system temp>/router-probe/.
"""
import asyncio
import os
import pathlib
import re
import sys
import tempfile

import yaml
from litellm import Router

ROOT = pathlib.Path(__file__).resolve().parents[4]
cfg = yaml.safe_load((ROOT / "litellm/config.yaml").read_text())
for line in (ROOT / "litellm/.env").read_text().splitlines():
    m = re.match(r"^(OPENROUTER_API_KEY|GEMINI_API_KEY)=(.*)$", line)
    if m:
        os.environ[m[1]] = m[2].strip().strip("'\"")

rs = cfg.get("router_settings", {})
router = Router(model_list=cfg["model_list"], model_group_alias=rs.get("model_group_alias", {}),
                fallbacks=rs.get("fallbacks", []), num_retries=0)
keys = [v for k, v in os.environ.items() if k in ("OPENROUTER_API_KEY", "GEMINI_API_KEY") and v]


def redact(s):
    for k in keys:
        s = s.replace(k, "[k]")
    return re.sub(r"\s+", " ", s)[:160]


out = pathlib.Path(tempfile.gettempdir()) / "router-probe"
for alias in sys.argv[1:] or ["auto", "embedding", "tts"]:
    try:
        if alias == "tts" or alias.endswith("-tts"):
            r = asyncio.run(router.aspeech(model=alias, input="Hello from the LiteLLM speech alias.", voice="Kore"))
            out.mkdir(parents=True, exist_ok=True)
            f = out / f"{alias}.wav"
            f.write_bytes(r.content)
            print(f"{alias} | 200 | saved {f} ({f.stat().st_size} bytes)")
        elif alias == "embedding" or "embedding" in alias:
            r = router.embedding(model=alias, input=["hi"])
            print(f"{alias} | 200 | dim {len(r.data[0]['embedding'])} via {r.model}")
        else:
            r = router.completion(model=alias, messages=[{"role": "user", "content": "Say hi in three words."}],
                                  max_tokens=50, timeout=90)
            print(f"{alias} | 200 | text via {r.model}")
    except Exception as e:
        print(f"{alias} | {type(e).__name__} | {redact(str(e))}")
