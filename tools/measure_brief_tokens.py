#!/usr/bin/env python3
"""Count a fresh, uncached authoring exchange against each matching JSON output."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import tiktoken

ROOT = Path(__file__).resolve().parents[1]
REPORT = ROOT / "docs/evidence/brief-tokens.json"
EXAMPLES = ROOT / "examples/brief"


def cli(*args):
    return subprocess.run(
        ["node", "tools/brief.mjs", *args], cwd=ROOT, check=True,
        stdout=subprocess.PIPE, encoding="utf-8",
    ).stdout.removesuffix("\n")


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def measure(name, encoding):
    def count(text):
        raw = text.encode("utf-8")
        return {"bytes": len(raw), "tokens": len(encoding.encode_ordinary(text)),
                "sha256": sha256(raw).hexdigest()}

    host = EXAMPLES / f"{name}.host.json"
    reply = EXAMPLES / f"{name}.brief.json"
    context = cli("context", host)
    with TemporaryDirectory() as parent:
        output = Path(parent) / "build"
        summary = json.loads(cli("build", host, output, reply))
        tour = (output / "tour.json").read_text(encoding="utf-8").removesuffix("\n")
        bundle = json.loads((output / "project.director").read_text(encoding="utf-8"))
    fields = {
        "context": count(context),
        "reply": count(compact(json.loads(reply.read_text(encoding="utf-8")))),
        "tour": count(tour),
        "project": count(compact(bundle["project"])),
    }
    exchange = {unit: fields["context"][unit] + fields["reply"][unit] for unit in ("bytes", "tokens")}
    fewer = {key: fields[key]["tokens"] - exchange["tokens"] for key in ("tour", "project")}
    fewer["both"] = fields["tour"]["tokens"] + fields["project"]["tokens"] - exchange["tokens"]
    return {"example": name, "scenes": summary["scenes"], **fields,
            "exchange": exchange, "fewerTokensThan": fewer}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare with the checked-in report.")
    args = parser.parse_args()
    encoding = tiktoken.get_encoding("o200k_base")
    report = {
        "tokenizer": {"library": "tiktoken", "version": tiktoken.__version__, "encoding": encoding.name},
        "serialization": "Compact UTF-8 JSON, no framing newline. Each message counted separately.",
        "stories": [measure(name, encoding) for name in ("orbit", "energy", "earth", "sky", "run")],
    }
    text = json.dumps(report, indent=2) + "\n"
    if args.check:
        if text != REPORT.read_text(encoding="utf-8"):
            raise SystemExit("Brief measurements changed. Review the fixtures, compiler and tokenizer version.")
        print("Brief token and byte counts match all five stories.")
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
