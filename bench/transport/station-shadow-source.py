"""Compare captured late and settled WGSL. Preserve exact diffs for independent inspection."""
import argparse
import difflib
import hashlib
import json
from pathlib import Path
import re


def tokens(source):
    clean = re.sub(r"/\*.*?\*/|//[^\n]*", " ", source, flags=re.S)
    return re.findall(r"[A-Za-z_]\w*|(?:0[xX])?[0-9][\w.]*|[^\s]", clean)


def canonical(values):
    """Only rename numbered Three.js temporaries and symbols, preserving repeated uses."""
    names = {}
    output = []
    for token in values:
        match = re.fullmatch(r"(nodeVar|nodeUniform|nodeVarying|nodeAttribute|nodeConst)(\d+)", token)
        if match:
            group = names.setdefault(match.group(1), {})
            token = match.group(1) + str(group.setdefault(token, len(group)))
        output.append(token)
    return output


def compare(folder):
    capture = json.loads((folder / "caster-programs.json").read_text())
    findings = json.loads((folder / "caster-findings.json").read_text())
    by_hash = {r["descriptor"]: r for r in capture["recipes"]}
    output = []
    for row in findings["rows"]:
        late = row["request"]
        for previous in row["settledStatesOfCaster"]:
            settled = capture["requests"][previous["requestId"]]
            a = by_hash[settled["descriptor"]]["v"]["source"]
            b = by_hash[late["descriptor"]]["v"]["source"]
            for text, expected in [(a, settled["vertex"]), (b, late["vertex"])]:
                if hashlib.sha256(text.encode()).hexdigest() != expected:
                    raise ValueError("Captured WGSL differs from the native descriptor hash")
            ca, cb = canonical(tokens(a)), canonical(tokens(b))
            name = f"vertex-{late['id']}-vs-{settled['id']}.diff"
            (folder / name).write_text("".join(difflib.unified_diff(
                a.splitlines(True), b.splitlines(True), fromfile=previous["pass"], tofile=late["caster"]["pass"]
            )), encoding="utf-8")
            output.append({"caster":late["caster"]["name"], "earlier":previous["pass"],
                           "current":late["caster"]["pass"], "rawVertexHashes":[settled["vertex"], late["vertex"]],
                           "tokenCounts":[len(ca),len(cb)], "sameTokens":tokens(a)==tokens(b),
                           "sameAfterGeneratedIdentifierRenaming":ca==cb,
                           "differentComponents":previous["different"], "exactDifference":name})
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    rows = compare(args.folder)
    (args.folder / "vertex-comparison.json").write_text(json.dumps(rows, indent=2)+"\n",encoding="utf-8")
    print(f"Compared {len(rows)} same-mesh pairs, {sum(r['sameAfterGeneratedIdentifierRenaming'] for r in rows)} match after renaming")
