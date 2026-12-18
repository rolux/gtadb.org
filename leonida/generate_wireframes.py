#!/usr/bin/env python3
"""Convert the original NeutralState wireframes into a compact browser asset."""

import argparse
import hashlib
import json
import math
import re
from collections import defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parent


def normalize_name(name):
    for _ in range(3):
        name = re.sub(r" \([A-Z0-9\?]+\)$", "", name)
        if not name.endswith(")"):
            break
    return name


def name_color(name):
    digest = hashlib.sha1(normalize_name(name or "").encode("utf-8")).hexdigest()[-6:]
    values = [int(int(digest[index:index + 2], 16) * 0.75) for index in (0, 2, 4)]
    return "".join(f"{value:02x}" for value in values)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--wireframes", type=Path, default=ROOT / "untracked" / "building_meshes_procedural.json")
    parser.add_argument("--output", type=Path, default=ROOT / "data" / "wireframes.json")
    args = parser.parse_args()

    meshes = json.loads(args.wireframes.read_text())
    groups = defaultdict(list)
    objects = segments = named = 0

    for name, mesh in meshes.items():
        color = name_color(name)
        named += bool(name)
        found = False
        for edge in mesh.get("world_edges", []):
            if not isinstance(edge, list) or len(edge) != 2:
                continue
            first, second = edge
            if not all(isinstance(point, list) and len(point) == 3 for point in edge):
                continue
            values = [*first, *second]
            if not all(isinstance(value, (int, float)) and math.isfinite(value) for value in values):
                continue
            if first == second:
                continue
            groups[color].extend(values)
            found = True
            segments += 1
        objects += found

    payload = {
        "schema": "leonida-wireframes-v1",
        "objects": objects,
        "named": named,
        "segments": segments,
        "groups": [[color, values] for color, values in groups.items()],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, separators=(",", ":")))
    print(f"{objects} objects, {named} named, {segments} segments, {args.output.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
