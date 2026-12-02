"""
This script creates levels 0 to 5 of 256x256 px tiles (0 to 6 for --official or --gtadb),
centered on (0, 0), so that at level 0, the entire map fits into
1024x1024 px, and at level 5, the map scale is exactly 1 px/m.

It also allows to render overlays without duplicating any tiles.
"""

import math
import os
import sys
from PIL import Image

Image.MAX_IMAGE_PIXELS = None

official = len(sys.argv) > 1 and sys.argv[1] == "--official"
gtadb = len(sys.argv) > 1 and sys.argv[1] == "--gtadb"

aiwe_scale = 0.68
aiwe_pixel = (290, 306)
aiwe_point = (-6420.1, 3062.3)
aiwe_zero = (
    aiwe_pixel[0] - aiwe_point[0] * aiwe_scale,
    aiwe_pixel[1] + aiwe_point[1] * aiwe_scale,
)
print(f"{aiwe_zero=}")

maps = [
    ("cyber", 1, 1.000, (11000, 11000), (78, 167, 196)),
    ("dupzor", 51, 0.558, (9037, 6693), (0, 0, 0)),
    # ("cyber", 0, 0.177424, (1902.278, 1721.760), (78, 167, 196)),
    # ("yanis", 7, 1.000, (16341, 12139), (24, 97, 173)),
    ("yanis", 15, 1.000, (16500, 12000), (44, 103, 164)),
    ("yanis", 18, 1.000, (11000, 11000), (44, 103, 164)),
]
if len(sys.argv) > 1 and sys.argv[1] == "--latest":
    maps = maps[-1:]
elif official:
    maps = [("day", None, 2.000, (24000, 24000), (47, 144, 176))]
elif gtadb:
    maps = [("gtadb", 1, 2.000, (21504, 21504), (178, 178, 255))]   # map v2 (Claude L9 map_v2/render_map.py 2): 2 px/m, open sea color
overlays = [
    ("aiwe", 1, aiwe_scale, aiwe_zero),
    ("martipk", 5, 0.558, (2232, -2232)),
    ("rickrick", 3, 2.5, (10000, 7500)),
    # ("vlad", 1, 1.674, (3000 * 1.674, -3000 * 1.674)),
]
if official or gtadb:
    overlays = []
overlays_string  = ",".join([
    f"{name},{version}" for name, version, scale, zero in overlays
])
tile_size = 256
level_bounds = (
    (-16384, -16384),
    (16384, 16384)
)
max_z = 6 if official or gtadb else 5


def tileset_name(name, version):
    return name if version is None else f"{name},{version}"


def render_tiles(
    map_name, map_version, map_scale, map_zero, map_color,
    base_map_name=None, base_map_version=None
):

    map_id = tileset_name(map_name, map_version)
    map_image = Image.open(f"maps/6/{map_id}.png").convert("RGBA")
    map_mppx = 1 / map_scale
    map_size = map_image.size
    map_bounds = (
        (-map_zero[0] / map_scale, (map_zero[1] - map_size[1]) / map_scale),
        ((map_size[0] - map_zero[0]) / map_scale, map_zero[1] / map_scale)
    )
    print(f"{map_name=} {map_scale=} {map_mppx=} {map_size=} {map_bounds=}")

    tile_ranges = {}
    for z in range(max_z + 1):
        tile_ranges[z] = [[float("inf"), float("inf")], [float("-inf"), float("-inf")]]
        n = 2 ** (z + 10 - int(math.log2(tile_size)))
        mppx = 32768 / (n * tile_size)
        scale = 1 / mppx
        level_size = (n * tile_size, n * tile_size)
        image_size = (
            int(round(map_size[0] / map_scale * scale)),
            int(round(map_size[1] / map_scale * scale))
        )
        image = map_image.resize(image_size, Image.LANCZOS)
        offset = (
            int(round((map_bounds[0][0] - level_bounds[0][0]) * scale)),
            int(round((level_bounds[1][1] - map_bounds[1][1]) * scale))
        )
        print(f"{map_name=} {z=}, {n=}, {mppx=}, {scale=} {image_size=}, {level_size=} {offset=}")
        for y in range(n):
            for x in range(n):
                crop = (
                    x * tile_size - offset[0],
                    y * tile_size - offset[1],
                    (x + 1) * tile_size - offset[0],
                    (y + 1) * tile_size - offset[1],
                )
                if crop[0] > image_size[0] or crop[1] > image_size[1] or crop[2] <= 0 or crop[3] <= 0:
                    continue
                tile_ranges[z] = [[
                    min(tile_ranges[z][0][0], x),
                    min(tile_ranges[z][0][1], y),
                ], [
                    max(tile_ranges[z][1][0], x),
                    max(tile_ranges[z][1][1], y),
                ]]
                filename = f"tiles/6/{map_id}/{z}/{z},{y},{x}.png"
                if os.path.exists(filename):
                    continue
                if base_map_name:
                    base_filename = f"tiles/6/{base_map_name},{base_map_version},{overlays_string}/{z}/{z},{y},{x}.png"
                    if not os.path.exists(base_filename):
                        base_filename =  f"tiles/6/{base_map_name},{base_map_version}/{z}/{z},{y},{x}.png"
                    tile_image = Image.open(base_filename).convert("RGBA")
                else:
                    rgba = tuple(list(map_color) + [255])
                    tile_image = Image.new("RGBA", (tile_size, tile_size), rgba)
                cropped = image.crop(crop)
                tile_image.paste(cropped, (0, 0), cropped)
                tile_image = tile_image.convert("RGB")
                print(f"writing {filename}")
                os.makedirs(os.path.dirname(filename), exist_ok=True)
                tile_image.save(filename)
        if base_map_name:
            src_dirname = f"tiles/6/{map_name},{map_version}/{z}"
            dst_dirname = f"tiles/6/{base_map_name},{base_map_version},{overlays_string}/{z}"
            for y in range(tile_ranges[z][0][1], tile_ranges[z][1][1] + 1):
                for x in range(tile_ranges[z][0][0], tile_ranges[z][1][0] + 1):
                    if x in (tile_ranges[z][0][0], tile_ranges[z][1][0]) \
                            or y in (tile_ranges[z][0][1], tile_ranges[z][1][1]):
                        src_filename = f"{src_dirname}/{z},{y},{x}.png"
                        dst_filename = f"{dst_dirname}/{z},{y},{x}.png"
                        os.makedirs(os.path.dirname(dst_filename), exist_ok=True)
                        print(f"moving {src_filename} to {dst_filename}")
                        os.rename(src_filename, dst_filename)
            if not [f for f in os.listdir(src_dirname)]:
                os.rmdir(src_dirname)

    return tile_ranges


tile_ranges = {}

for map_name, map_version, map_scale, map_zero, map_color in maps:
    tile_ranges[tileset_name(map_name, map_version)] = render_tiles(map_name, map_version, map_scale, map_zero, map_color)

for map_name, map_version, map_scale, map_zero in overlays:
    for base_map_name, base_map_version, base_map_scale, base_map_zero, base_map_color in maps:
        tile_ranges[f"{map_name},{map_version}"] = render_tiles(
            map_name, map_version, map_scale, map_zero, map_color, base_map_name, base_map_version
        )

for path, dirnames, filenames in os.walk("tiles/6/gtadb,1" if gtadb else "tiles"):
    for src_filename in [f"{path}/{filename}" for filename in filenames]:
        if src_filename.endswith(".png"):
            dst_filename = src_filename.replace(".png", ".jpg")
            print(f"encoding {src_filename} as {dst_filename}")
            Image.open(src_filename).save(dst_filename)
            print(f"removing {src_filename}")
            os.remove(src_filename)

print(f"{tile_ranges=}")
