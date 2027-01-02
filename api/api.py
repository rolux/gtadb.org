"""api.gtadb.org: map and geo APIs for GTA VI, in the shape of Google's Maps APIs.

Every request: v=1 (the API version) and gta=6 (the only game for now). Answered by gtageolib, its
clone at gtadb.org/gtageolib (next to api/; its js/ and images/ are served there too), or $GTAGEOLIB.
Errors: {"results": [], "status": "INVALID_REQUEST", "error_message": ...}, HTTP 400. pretty=1 indents
the JSON. Not yet: API keys (documented, not checked), logging, rate limiting.

Run locally:  python3 api.py     (http://localhost:8081; GTAGEOLIB=... if the clone is elsewhere)
Server:       gunicorn --workers 2 --preload --bind 127.0.0.1:8081 api:app
"""
from io import BytesIO
import json
import math
import os
import re
import sys

from flask import Flask, redirect, request, send_file

SITE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(SITE_DIR, "api", "data")
GTAGEOLIB = os.environ.get("GTAGEOLIB", os.path.join(SITE_DIR, "gtageolib"))
sys.path.insert(0, os.path.join(GTAGEOLIB, "py"))
import gtageolib  # noqa: E402

API_VERSIONS = [1]
GTA_VERSIONS = [6]
MAX_SIZE = (3840, 2160)
ZERO_RESULTS = {"results": [], "status": "ZERO_RESULTS"}


# ------------------------------------------------------------------------------ data

# GTA VI: everything in one library, loaded once (with --preload shared by the workers)
ICONS = "https://gtadb.org/gtageolib/images/places/"   # iconMaskBaseUri: the public URL, not the local folder
GEO = gtageolib.load(os.path.join(GTAGEOLIB, "data"), land=True, routing=True, icons=ICONS)
GEO.search("")                                  # build the search index now, not on the first request
GEO.router.walk = GEO.router.build_walk()       # and the walking network
GEO.router.walk_goals = GEO.router.build_goals(GEO.router.walk)

with open(os.path.join(SITE_DIR, "map", "data", "6", "landmarks.json")) as f:
    LANDMARKS = json.load(f)                    # for the old /landmarks endpoint
with open(os.path.join(DATA_DIR, "tags.json")) as f:
    TAGS = json.load(f)
PHOTO_URL = "https://raw.githubusercontent.com/rolux/gtadb.org/main/map/photos/6/{},{}.jpg"


# ------------------------------------------------------------------------------ parameters

def param(key, type=str, default=None, required=False):
    value = request.args.get(key)
    if value is None or value == "":
        if required:
            raise ValueError(f"Missing parameter: {key}")
        return default
    try:
        return type(value)
    except ValueError:
        raise ValueError(f"Invalid parameter: {key}={value}") from None


def point(text):
    """"x,y" -> [x, y]."""
    parts = text.split(",")
    if len(parts) != 2:
        raise ValueError(f"Expected x,y, got: {text}")
    return [float(parts[0]), float(parts[1])]


def points(text):
    """"x,y|x,y|..." -> [[x, y], ...]."""
    return [point(p) for p in text.split("|") if p]


def location(key="location"):
    """location=x,y, or x= and y= (as before)."""
    if param(key):
        return point(param(key))
    if "x" in request.args or "y" in request.args:
        return [param("x", float, required=True), param("y", float, required=True)]
    return None


def respond(data, status=200):
    indent = 4 if param("pretty") in ("1", "true") else None
    body = json.dumps(data, indent=indent, separators=None if indent else (",", ":"), ensure_ascii=False)
    return app.response_class(body, status=status, mimetype="application/json")


# ------------------------------------------------------------------------------ app

app = Flask(__name__)


@app.before_request
def check_versions():
    if request.endpoint in (None, "static") or request.method == "OPTIONS":
        return
    v = param("v", int, 1)
    if v not in API_VERSIONS:
        raise ValueError(f"Unknown API version: {v}")
    gta = param("gta", int, required=True)
    if gta not in GTA_VERSIONS:
        raise ValueError(f"Unknown game version: {gta} (only 6 for now)")


@app.after_request
def allow_other_sites(response):
    """The browser sites (gtadb.org/leonida, and local copies) call the API from another origin."""
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    return response


@app.errorhandler(ValueError)
def invalid_request(error):
    return respond({"results": [], "status": "INVALID_REQUEST", "error_message": str(error)}, 400)


@app.errorhandler(RuntimeError)
def no_result(error):
    return respond({"results": [], "status": "ZERO_RESULTS", "error_message": str(error)}, 200)


# ------------------------------------------------------------------------------ Geocoding API

@app.route("/geocode")
def geocode():
    """address=... (forward) or location=x,y (reverse; also x=, y=)."""
    address, at = param("address"), location()
    if (address is None) == (at is None):
        raise ValueError("Expected either address or location")
    if address is not None:
        if not address.strip():
            raise ValueError("Empty address")
        return respond(GEO.geocode(address=address, limit=param("limit", int, 10)))
    return respond(GEO.geocode(location=at))


# ------------------------------------------------------------------------------ Places API

@app.route("/places/details")
def place_details():
    place = GEO.place(param("id", required=True))
    if not place:
        raise ValueError(f"Unknown place: {param('id')}")
    return respond(place)


@app.route("/places/autocomplete")
def place_autocomplete():
    """Autocomplete (New): input=..., limit=. Places, and also roads, areas, water and postal codes."""
    return respond({**GEO.autocomplete(param("input", required=True), param("limit", int, 10)), "status": "OK"})


@app.route("/places/categories")
def place_categories():
    return respond({"results": GEO.get_categories(param("query", default="")), "status": "OK"})


@app.route("/places/photo")
def place_photo():
    """Place Photos: name=places/L172/photos/ig -> the image."""
    url = GEO.photo_url(param("name", required=True))
    if not url:
        raise ValueError(f"Unknown photo: {param('name')}")
    return redirect(url)


# ------------------------------------------------------------------------------ Elevation API

@app.route("/elevation")
def elevation():
    """locations=x,y|x,y (also x=, y=), or path=x,y|x,y and samples=."""
    path = param("path")
    locations = points(param("locations")) if param("locations") else None
    if locations is None and not path:
        at = location()
        if at is None:
            raise ValueError("Expected locations or path")
        locations = [at]
    if path:
        return respond(GEO.get_elevation(path=points(path), samples=param("samples", int, 2)))
    return respond(GEO.get_elevation(locations=locations))


# ------------------------------------------------------------------------------ Routes API

ROUTE_KEYS = ("travelMode", "departureTime", "timeType")


@app.route("/routes", methods=["GET", "POST"])
def routes():
    """POST: Google's computeRoutes JSON body. GET: origin=x,y, destination=x,y, intermediates=x,y|x,y,
    travelMode, allowedTravelModes=BUS,RAIL,..., route modifier flags, departureTime, timeType."""
    if request.method == "POST":
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("Expected a JSON body")
    else:
        body = {"origin": point(param("origin", required=True)),
                "destination": point(param("destination", required=True))}
        if param("intermediates"):
            body["intermediates"] = points(param("intermediates"))
        for key in ROUTE_KEYS:
            if param(key):
                body[key] = param(key)
        game_date, game_minute = param("gameDate"), param("gameMinute")
        if game_date is not None or game_minute is not None:
            if game_date is None or game_minute is None:
                raise ValueError("Expected both gameDate and gameMinute")
            body["gameClock"] = {"date": game_date, "minute": float(game_minute)}
        if param("allowedTravelModes"):
            body["transitPreferences"] = {"allowedTravelModes": param("allowedTravelModes").upper().split(",")}
        modifiers = {key: True for key in ("avoidFerries", "allowBoat", "allowBicycle", "allowHelicopter", "allowPlane")
                     if param(key) in ("1", "true")}
        if modifiers:
            body["routeModifiers"] = modifiers
    for key in ("origin", "destination"):
        if not isinstance(body.get(key), list) or len(body[key]) != 2:
            raise ValueError(f"Expected {key} as [x, y]")
    if str(body.get("travelMode", "DRIVE")).upper() not in ("DRIVE", "WALK", "TRANSIT", "MULTIMODAL"):
        raise ValueError("travelMode must be DRIVE, WALK, TRANSIT or MULTIMODAL")
    return respond(GEO.compute_routes(body))


# ------------------------------------------------------------------------------ Static Maps API

@app.route("/staticmap")
def staticmap():
    """center=x,y or an address, zoom=0..6 (32 m ... 0.5 m per pixel), size=WxH,
    maptype=roadmap | satellite, format=jpg | png, markers=icon:<category>|x,y|... (or place:<id>, or
    color:<#rrggbb>|x,y...; repeatable). The old parameters x, y, w, h (and scale) still work."""
    text = param("center")
    if text and re.fullmatch(r"\s*-?[\d.]+\s*,\s*-?[\d.]+\s*", text):
        center = point(text)
    elif text:                                 # an address
        results = GEO.geocode(address=text, limit=1)["results"]
        if not results:
            raise ValueError(f"Address not found: {text}")
        center = results[0]["geometry"]["location"]
    else:
        center = location("center")
        if center is None:
            raise ValueError("Expected center")
    if param("size"):
        m = re.fullmatch(r"(\d+)x(\d+)", param("size"))
        if not m:
            raise ValueError("size must be WxH")
        size = (int(m[1]), int(m[2]))
    else:
        size = (param("w", int, 640), param("h", int, 640))
    if not (1 <= size[0] <= MAX_SIZE[0] and 1 <= size[1] <= MAX_SIZE[1]):
        raise ValueError(f"size must be at most {MAX_SIZE[0]}x{MAX_SIZE[1]}")
    zoom = param("zoom", int)
    if zoom is None:                           # old: scale = pixels per meter
        scale = param("scale", float, 1)
        zoom = min(6, max(0, round(5 + math.log2(scale))))
    fmt = param("format", default="jpg").lower()
    if fmt not in ("jpg", "jpeg", "png"):
        raise ValueError("format must be jpg or png")
    markers = [parse_marker(m) for m in request.args.getlist("markers")]
    image = GEO.static_map(center, zoom, size, param("maptype", default="roadmap"), markers)
    output = BytesIO()
    if fmt == "png":
        image.save(output, "PNG")
    else:
        image.save(output, "JPEG", quality=90)
    output.seek(0)
    return send_file(output, mimetype="image/png" if fmt == "png" else "image/jpeg")


def parse_marker(text):
    """"icon:atm|x,y|x,y", "place:L172", "color:#ff0000|x,y" -> the library's marker."""
    marker, places = {"points": []}, []
    for part in text.split("|"):
        key, _, value = part.partition(":")
        if key == "icon":
            if "/" in value:
                raise ValueError("icon URLs are not supported yet, only category names")
            marker["icon"] = value
        elif key == "color":
            marker["color"] = value if value.startswith("#") else "#" + value
        elif key == "place":
            places.append(value)
        else:
            marker["points"].append(point(part))
    if places:
        return {"place": places[0]}
    return marker


# ------------------------------------------------------------------------------ Landmarks API (old)

@app.route("/landmarks")
def landmarks():
    """As before, until Leonida uses Places. The address now comes from gtageolib."""
    data = LANDMARKS
    id = param("id")
    if not id:
        return respond({"results": [{"id": id, "ig_coordinates": rounded(v[1], 3),
                                     "types": [t for t in v[6] if t in TAGS]} for id, v in data.items()],
                        "status": "OK"})
    if id not in data:
        raise ValueError(f"ID not found: {id}")
    v = data[id]
    address = v[0]
    if v[1]:
        place = GEO.place(id)
        address = place["formattedAddress"] if place else GEO.get_address(*v[1])
    has_ig_photo = v[2] and not any(re.match(r"^L\d+$", t) for t in v[6])
    return respond({"results": [{
        "ig_address": address, "ig_coordinates": rounded(v[1], 3),
        "ig_photo": PHOTO_URL.format(id, "ig") if has_ig_photo else None,
        "rl_address": v[3], "rl_coordinates": rounded(v[4], 7),
        "rl_photo": PHOTO_URL.format(id, "rl") if v[5] else None,
        "types": [t for t in v[6] if t in TAGS],
    }], "status": "OK"})


def rounded(coordinates, decimals):
    return [round(c, decimals) for c in coordinates] if coordinates else None


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8081)
