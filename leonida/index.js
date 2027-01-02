(function() {
    "use strict";

    const NS = "http://www.w3.org/2000/svg";
    const MAP_METERS = 32768;
    const MAX_MAP_ZOOM = 9;
    const DEFAULT_VIEW = {x: -4000, y: 2000, z: 1};
    const STYLE_OPTIONS = {Terrain: "day", Satellite: "satellite,1"};
    const SELECTED_COLOR = "0080ff";
    const categoryStyle = getComputedStyle(document.documentElement);
    const ACCENT_COLOR = categoryStyle.getPropertyValue("--accent").trim();
    const ROUTE_MODE_COLORS = Object.fromEntries(["walk", "swim", "bicycle", "boat"].map(mode =>
        [mode, categoryStyle.getPropertyValue(`--${mode}-color`).trim()]));
    const MARKER_COLOR = ACCENT_COLOR.slice(1);
    const ENTERABLE_COLOR = categoryStyle.getPropertyValue("--category-enterable").trim();
    const OTHER_CATEGORY_COLOR = categoryStyle.getPropertyValue("--category-other").trim();
    // gtageolib (gtadb.org/gtageolib): geocoding, search, places, categories, icons; routing and static
    // map previews come from the API (api.gtadb.org, or the local one at port 8081)
    const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
    const STREET_LABEL_PREVIEW = LOCAL && new URLSearchParams(location.search).get("streetLabels") === "preview";
    const API = LOCAL ? "http://127.0.0.1:8081" : "https://api.gtadb.org";
    // locally (Leonida served from its own folder, tiles at /tiles): a link leonida/_gtageolib to the clone
    // (the leading _ keeps it out of upload-leonida.sh)
    const GEOLIB = LOCAL ? "/_gtageolib/" : "https://gtadb.org/gtageolib/";
    const ICONS = GEOLIB + "images/places/";
    const BUTTON_ICONS = LOCAL ? "_images/" : "https://gtadb.org/images/";
    // icons with a black symbol that turns white when selected (the store icons)
    const RECOLOR = new Set(["bar", "bargain", "beer", "carwash", "casual", "convenience", "deli", "electronics",
        "fastfood", "fleamarket", "flowers", "food", "formal", "gas", "gunrange", "guns", "hair", "ice", "jewels",
        "juice", "liquor", "loans", "modshop", "pawn", "paynspray", "shoes", "snacks", "souvenirs", "sportswear",
        "streetfood", "tattoos", "thrift"]);
    const VEHICLE_MODE = {BUS: "bus", RAIL: "train", SUBWAY: "metro", FERRY: "ferry"};
    const elements = Object.fromEntries([
        "selectedPlaceMarkers", "categoryMarkers", "categoryPlaces", "categoryCount", "addStopButton", "clearButton", "closePhotoButton", "coordinateLine", "directions", "directionsButton", "expandedPhoto", "itinerary",
        "locationLine", "nextPhotoButton", "notice", "panelContent", "panelHeader", "photoAddress", "photoName",
        "photoViewer", "alternatePhotoButton", "alternatePhoto", "preferences",
        "preferencesButton", "previousPhotoButton",
        "reverseButton", "routeDots",
        "routeImages", "routeOverlay", "routeSegments", "routeStatus", "routeSchedule", "routeTimeMode", "routeDate", "routeTime", "searchClearButton", "searchInput", "searchResults",
        "searchView", "selectionAddress", "selectionCard", "selectionImage", "selectionName", "waypointFields",
    ].map(id => [id, document.getElementById(id)]));
    const transportButtons = document.querySelectorAll(".transport-modes button[data-preference]");
    const state = {
        geo: null, category: null, categoryMarkers: [], placeMarkers: [], circlePlaces: new Set(),
        activeWaypoint: null, dimension: "2d", hover: null, map: null, markerPlaces: [], markerSelectedAt: 0, request: 0,
        route: null, routePlaces: [], pendingRoutePlaces: [], routing: false, selected: null, selectedWaypoint: null,
        syncedDimension: null, syncedRoute: null, waypoints: [],
        transitColors: {},
        schedule: {date: "02-07", mode: "depart", value: null, departureBase: null, arrivalBase: null, estimate: null, key: ""},
        geoReady: false, pointerInPanel: false, mapPointerStart: null, preferencesOpen: false,
        gridPreview: LOCAL && new URLSearchParams(location.search).get("grid") === "on",
        preferences: {grid: "off", timeZones: "off", buildings: "wireframes", view: "2d", buildingVisibility: "off", style: "Terrain", distance: "miles", duration: "real-life", car: true, bicycle: false, bus: false, train: false, ferry: false, boat: false, helicopter: false, plane: false, ...DEFAULT_VIEW},
        selectedStep: null,
        syncedSelectedStep: null,
    };

    function setButtonIcon(button, icon) {
        let image = button.firstElementChild;
        if (!image) {
            image = document.createElement("img");
            image.alt = "";
            button.append(image);
        }
        const src = BUTTON_ICONS + "button" + icon + ".png";
        if (image.getAttribute("src") !== src) image.src = src;
    }

    document.querySelectorAll("button[data-icon]").forEach(button => setButtonIcon(button, button.dataset.icon));

    function formatQuantity(value, unit) {
        return `${value.toLocaleString("en-US")}\u00a0${unit}`;
    }

    function formatUnit(value, unit, plural = `${unit}s`) {
        return formatQuantity(value, value === 1 ? unit : plural);
    }

    function formatDistance(meters) {
        if (state.preferences.distance === "miles") {
            const feet = meters * 3.28084;
            const miles = feet / 5280;
            return miles >= 0.1 ? formatQuantity(Number(miles.toFixed(1)), "mi")
                : formatQuantity(Math.round(feet), "ft");
        }
        return formatQuantity(Math.round(meters), "m");
    }

    function formatDuration(seconds) {
        const rounded = Math.max(1, Math.round(seconds));
        const hours = Math.floor(rounded / 3600);
        const minutes = Math.floor(rounded % 3600 / 60);
        const remainder = rounded % 60;
        return [
            hours ? formatQuantity(hours, "h") : "",
            minutes ? formatQuantity(minutes, "min") : "",
            remainder ? formatQuantity(remainder, "sec") : "",
        ].filter(Boolean).join(" ");
    }

    function normalize(value) {
        return value.normalize("NFKD").replace(/\p{Diacritic}/gu, "").toLowerCase();
    }

    function displayPlace(place) {
        return place ? place.label : "";
    }

    function staticMapUrl(place, columns = 1) {
        let [x, y] = place.point;
        let zoom = place.kind === "point_of_interest" ? 4 : 5;
        let widthPx = Math.floor(768 / columns);
        let heightPx = 432;
        if (place.bounds?.length === 4 && place.bounds.every(Number.isFinite)) {
            const [minimumX, minimumY, maximumX, maximumY] = place.bounds;
            const width = maximumX - minimumX;
            const height = maximumY - minimumY;
            if (width >= 0 && height >= 0 && (width || height)) {
                x = (minimumX + maximumX) / 2;
                y = (minimumY + maximumY) / 2;
                const scale = Math.min(widthPx * 0.9 / width, heightPx * 0.9 / height);
                zoom = Math.max(0, Math.min(zoom, Math.floor(5 + Math.log2(scale))));
                // At zoom 0 the API can cover more ground with a larger image, up to 3840 × 2160.
                const sizeMultiplier = Math.max(1, Math.min(5, 2 ** -5 / scale));
                widthPx = Math.ceil(widthPx * sizeMultiplier);
                heightPx = Math.ceil(heightPx * sizeMultiplier);
            }
        }
        const parameters = new URLSearchParams({
            v: "1", gta: "6", center: `${x.toFixed(2)},${y.toFixed(2)}`, zoom, size: `${widthPx}x${heightPx}`,
            maptype: state.preferences.style === "Satellite" ? "satellite" : "roadmap",
        });
        return `${API}/staticmap?${parameters}`;
    }

    // a landmark or a place (ATM, charger, bus stop) by its id (L172, G3935515280)
    function placeFromId(id, bounds) {
        const details = state.geo.place(id);
        if (!details) return null;
        const name = details.displayName.text;
        const viewport = details.viewport;
        const photos = [...details.photos, ...(details.realLife?.photos || [])]
            .map(photo => state.geo.photoUrl(photo.name));
        // label: the full address (search field, card); rest: the address after the name (category list);
        // address: the real-life address (the line below)
        const label = details.formattedAddress || name;
        return {
            id, kind: "point_of_interest", name, label, point: details.location,
            bounds: bounds ?? (viewport ? [...viewport.southwest, ...viewport.northeast] : undefined),
            rest: label.startsWith(name + ", ") ? label.slice(name.length + 2) : "",
            address: details.realLife?.formattedAddress || "", photos,
        };
    }

    // what is at a point of the map: the landmark or place within 25 m, else the point with its address
    function placeAt(point) {
        const top = state.geo.geocode({location: point}).results[0];
        if (top?.types[0] === "point_of_interest") {
            const place = placeFromId(top.place_id);
            if (place) return place;
        }
        return {
            id: `point-${point[0].toFixed(2)}-${point[1].toFixed(2)}`, kind: "point",
            name: top ? top.address_components[0].long_name : "Map point",
            label: top ? top.formatted_address : "Map point", point, photos: [],
        };
    }

    let photoOpener = null;
    let photoMode = "game";

    function routePhotoButtons() {
        return [...elements.routeImages.querySelectorAll(".photo-thumbnail:enabled")];
    }

    function updatePhotoNavigation() {
        const photos = routePhotoButtons();
        const hidden = photos.length < 2 || !photos.includes(photoOpener);
        elements.previousPhotoButton.hidden = hidden;
        elements.nextPhotoButton.hidden = hidden;
    }

    function fitPhotoViewer() {
        if (!elements.photoViewer.open) return;
        const margin = parseFloat(getComputedStyle(document.getElementById("panel")).getPropertyValue("--panel-margin")) || 16;
        const panel = document.getElementById("panel").getBoundingClientRect();
        const mobile = window.matchMedia("(max-width: 700px)").matches;
        const left = mobile ? margin : panel.right + margin;
        const availableWidth = Math.max(1, window.innerWidth - left - margin);
        const availableHeight = mobile ? panel.top - 2 * margin : window.innerHeight - 2 * margin;
        const chrome = elements.photoViewer.scrollHeight - elements.expandedPhoto.offsetHeight;
        const width = Math.min(availableWidth, Math.max(1, availableHeight - chrome) * 16 / 9);
        elements.photoViewer.style.top = margin + "px";
        elements.photoViewer.style.width = width + "px";
        elements.photoViewer.style.left = (left + (availableWidth - width) / 2) + "px";
    }

    function updateAlternatePhoto() {
        const model = photoOpener?.photoModel;
        const available = Boolean(model?.game && model?.real);
        elements.alternatePhotoButton.hidden = !available;
        if (!available) {
            elements.alternatePhoto.removeAttribute("src");
            return;
        }
        const real = photoMode !== "real";
        elements.alternatePhoto.src = real ? model.real : model.game;
        elements.alternatePhotoButton.setAttribute("aria-label", real ? "Show real-life photo" : "Show in-game photo");
        elements.alternatePhoto.alt = real ? "Real-life photo" : "In-game photo";
    }

    function updatePhotoTitles() {
        const image = photoOpener.querySelector("img");
        const address = photoOpener.dataset.address;
        const swapped = photoMode === "real" && address;
        const title = swapped ? address : image.alt;
        const subtitle = swapped ? image.alt : address;
        elements.photoName.textContent = elements.photoName.title = title;
        elements.photoAddress.textContent = elements.photoAddress.title = subtitle;
        elements.photoAddress.hidden = !subtitle;
        elements.expandedPhoto.alt = title;
    }

    function togglePhoto() {
        const model = photoOpener?.photoModel;
        if (!elements.photoViewer.open || !model?.game || !model?.real) return;
        photoMode = photoMode === "real" ? "game" : "real";
        elements.expandedPhoto.src = photoMode === "real" ? model.real : model.game;
        updatePhotoTitles();
        updateAlternatePhoto();
    }

    function openPhoto(button) {
        const image = button.querySelector("img");
        photoOpener = button;
        elements.expandedPhoto.src = image.src;
        photoMode = image.src.includes(",rl.jpg") ? "real" : "game";
        updatePhotoTitles();
        updateAlternatePhoto();
        updatePhotoNavigation();
        if (!elements.photoViewer.open) {
            elements.photoViewer.show();
            elements.closePhotoButton.focus();
        }
        fitPhotoViewer();
    }

    function closePhoto(restoreFocus = false) {
        if (!elements.photoViewer.open) return;
        elements.photoViewer.close();
        elements.expandedPhoto.removeAttribute("src");
        elements.alternatePhoto.removeAttribute("src");
        if (restoreFocus && photoOpener?.isConnected) photoOpener.focus();
        photoOpener = null;
    }

    function cyclePhoto(direction) {
        const photos = routePhotoButtons();
        const index = photos.indexOf(photoOpener);
        if (index < 0 || photos.length < 2) return;
        openPhoto(photos[(index + direction + photos.length) % photos.length]);
    }

    function loadPlaceImage(button, place, onFailure, openWhenLoaded = false, previewColumns = 1) {
        const image = button.querySelector("img");
        const photos = [...new Set(place.photos || [])];
        button.dataset.placeId = place.id;
        button.photoModel = {
            game: photos.find(function(source) { return source.includes(",ig.jpg"); }),
            real: photos.find(function(source) { return source.includes(",rl.jpg"); })
        };
        button.disabled = true;
        button.setAttribute("aria-hidden", "true");
        button.removeAttribute("aria-label");
        button.onclick = null;
        button.dataset.address = place.address || "";
        image.alt = "";
        const name = displayPlace(place);
        let index = 0;
        image.onload = () => {
            const source = image.currentSrc;
            if (!photos.includes(source)) {
                if (openWhenLoaded && elements.photoViewer.open) closePhoto();
                return;
            }
            image.alt = name;
            button.disabled = false;
            button.removeAttribute("aria-hidden");
            button.setAttribute("aria-label", `Enlarge photo of ${name}`);
            button.onclick = () => openPhoto(button);
            if (elements.photoViewer.open && (openWhenLoaded || photoOpener === button)) openPhoto(button);
            else if (elements.photoViewer.open) updatePhotoNavigation();
        };
        let showingPreview = false;
        function loadPreview() {
            const url = staticMapUrl(place, previewColumns);
            image.onerror = () => {
                image.onerror = null;
                image.removeAttribute("src");
                onFailure?.(image);
            };
            if (image.getAttribute("src") !== url) image.src = url;
        }
        button.refreshMapPreview = (columns = previewColumns) => {
            previewColumns = columns;
            if (showingPreview) loadPreview();
        };
        image.onerror = () => {
            if (index < photos.length) image.src = photos[index++];
            else {
                showingPreview = true;
                loadPreview();
            }
        };
        image.onerror();
    }

    // Place labels ------------------------------------------------------------------------------

    const PLACE_LABEL_STYLES = {
        county: {weight: 700, uppercase: true},
        municipality: {weight: 700},
        ocean: {color: "#80c0ff"},
        "major natural": {color: "#80ff80"},
        "major water": {color: "#80c0ff"},
        locality: {weight: 700},
        district: {},
        area: {uppercase: true},
        neighborhood: {},
        natural: {color: "#80ff80"},
        water: {color: "#80c0ff"},
        property: {color: "#ffff80"},
    };
    const labelSize = 16;
    const fade = 0.5;
    const clamp = value => Math.max(0, Math.min(1, value));

    function placeLabelOpacity(minZoom, zoom) {
        const fadeIn = minZoom === 0 ? 1 : clamp((zoom - minZoom + fade) / fade);
        const fadeOut = minZoom === 6 ? 1 : clamp((minZoom + 3 + fade - zoom) / fade);
        return Math.min(fadeIn, fadeOut);
    }

    function landmarkPropertyLabels(geo, labels) {
        const nameKey = name => normalize(name).replace(/['’‘]/g, "").replace(/\s+/g, " ").trim();
        const boundaryNames = new Set(geo.premises.map(premise => nameKey(premise.name)));
        for (const {props} of geo.pieces) {
            if (props.administrative_area_level_3) boundaryNames.add(nameKey(props.administrative_area_level_3));
        }
        for (const label of labels) {
            if (Object.hasOwn(PLACE_LABEL_STYLES, label.kind)) boundaryNames.add(nameKey(label.name));
        }

        const properties = [];
        for (const landmark of geo.landmarks.values()) {
            const isNatural = landmark.tags.some(tag => /^#?(?:park|statepark|naturalfeature)$/.test(tag));
            const isAirport = landmark.tags.includes("airport") || landmark.tags.includes("#airport");
            const isProperty = landmark.tags.includes("property") || landmark.tags.includes("#property");
            if (!isNatural && !isAirport && !isProperty) continue;
            const name = landmark.ig_address.split(",", 1)[0].trim();
            const [x, y] = landmark.ig_coordinates || [];
            if (!name || name === "?" || !Number.isFinite(x) || !Number.isFinite(y)) continue;
            if (boundaryNames.has(nameKey(name))) continue;
            const label = {name, point: [x, y], kind: "property", boxArea: 0, minZoom: 6};
            if (isNatural && !isAirport) {
                label.color = PLACE_LABEL_STYLES.natural.color;
            }
            properties.push(label);
        }
        return properties;
    }

    function labelBoxesOverlap(a, b) {
        return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    }

    function gridVisibility() {
        return state.gridPreview ? "on" : state.preferences.grid;
    }

    const SOLAR_BOUNDARIES = [
        [6439.714, "February 7, 6:00 PM"],
        [-4124.649, "March 5, 6:30 AM"],
        [8809.634, "March 31, 7:30 PM"],
        [7775.872, "April 29, 7:45 PM"],
    ];

    function gridLineWidth(pixelsPerMeter) {
        return Math.max(0.75, Math.min(2, pixelsPerMeter));
    }

    function addMapGrid(map) {
        const cellCount = 26;
        const cellMeters = 1000;
        const extent = cellCount * cellMeters / 2;
        const margin = 8;
        const canvas = document.createElement("canvas");
        canvas.className = "map-grid";
        canvas.setAttribute("aria-hidden", "true");
        canvas.hidden = true;
        map.element.insertBefore(canvas, map.element.querySelector("#markers"));
        const context = canvas.getContext("2d");
        if (!context) { canvas.remove(); return; }

        function draw() {
            const view = map.get();
            const gridOpacity = gridVisibility() === "on" ? 0.5 * clamp((view.z - 1.5) / 0.5) : 0;
            const solarOpacity = state.preferences.timeZones === "on" ? clamp((view.z - 3.5) / 0.5) : 0;
            canvas.hidden = (gridOpacity === 0 && solarOpacity === 0) || view.dimension !== "2d" || view.mapMode !== "gta";
            if (canvas.hidden) return;
            const width = map.element.clientWidth;
            const height = map.element.clientHeight;
            const scale = Math.min(2, window.devicePixelRatio || 1);
            const pixelWidth = Math.round(width * scale);
            const pixelHeight = Math.round(height * scale);
            if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
            if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
            context.setTransform(scale, 0, 0, scale, 0, 0);
            context.clearRect(0, 0, width, height);

            const [[left, bottom], [right, top]] = map.projectPoints([[-extent, -extent], [extent, extent]]);
            const step = (right - left) / cellCount;
            context.lineWidth = gridLineWidth(step / cellMeters);
            const maxLabelWidth = step - 2 * margin;
            context.textAlign = "left";
            context.textBaseline = "bottom";
            if (gridOpacity > 0) {
                context.globalAlpha = gridOpacity;
                context.strokeStyle = "white";
                context.beginPath();
                for (let i = 0; i <= cellCount; i++) {
                    const x = left + i * step;
                    const y = bottom - i * step;
                    context.moveTo(x, top);
                    context.lineTo(x, bottom);
                    context.moveTo(left, y);
                    context.lineTo(right, y);
                }
                context.stroke();

                context.font = `700 ${labelSize}px "Google Sans", sans-serif`;
                context.fillStyle = "white";
                for (let row = 0; row < cellCount; row++) {
                    const y = bottom - row * step - margin;
                    if (y < 0 || y > height + labelSize) continue;
                    for (let column = 0; column < cellCount; column++) {
                        const x = left + column * step + margin;
                        if (x < -maxLabelWidth || x > width) continue;
                        const text = `${String.fromCharCode(65 + column)}${row + 1}`;
                        context.fillText(text, x, y, maxLabelWidth);
                    }
                }
            }

            if (solarOpacity === 0) return;
            const solarPoints = map.projectPoints(SOLAR_BOUNDARIES.map(([y]) => [0, y]));
            context.globalAlpha = solarOpacity;
            context.font = `400 ${labelSize}px "Google Sans", sans-serif`;
            context.strokeStyle = context.fillStyle = "#ffa040";
            context.beginPath();
            for (const [i, [, y]] of solarPoints.entries()) {
                if (y < 0 || y > height + margin + labelSize) continue;
                context.moveTo(left, y);
                context.lineTo(right, y);
                const text = SOLAR_BOUNDARIES[i][1];
                for (let column = 0; column < cellCount; column++) {
                    const x = left + column * step + margin;
                    if (x < -maxLabelWidth || x > width) continue;
                    context.fillText(text, x, y - margin, maxLabelWidth);
                }
            }
            context.stroke();
        }

        map.addEventListener("maprender", draw);
        map.addEventListener("mapmodechange", draw);
        document.fonts?.ready.then(draw);
        draw();
        return draw;
    }

    const ADMINISTRATIVE_TYPES = new Set([
        "administrative_area_level_2", "administrative_area_level_3", "locality",
        "sublocality_level_1", "neighborhood",
    ]);
    const WATER_ADMINISTRATIVE_AREAS = new Set(["Leonida Bay", "Lake Leonida"]);

    function administrativeBounds(place) {
        const bounds = place.bounds;
        if (!ADMINISTRATIVE_TYPES.has(place.kind) || WATER_ADMINISTRATIVE_AREAS.has(place.name)
            || bounds?.length !== 4 || !bounds.every(Number.isFinite)) return null;
        return bounds;
    }

    function administrativeOutline(geo, place) {
        const edges = new Map();
        for (const {props, rings} of geo.piecesWith(place.kind, place.name)) {
            if (geo.key(place.kind, place.name, props) !== place.id) continue;
            for (const ring of rings) {
                for (const [i, start] of ring.entries()) {
                    const end = ring[(i + 1) % ring.length];
                    if (start === end) continue;
                    // GeoLib shares nodes between neighbors. Drop both sides of each interior edge.
                    if (edges.get(end)?.delete(start)) continue;
                    if (!edges.has(start)) edges.set(start, new Set());
                    edges.get(start).add(end);
                }
            }
        }

        const paths = [];
        for (const [start, outgoing] of edges) {
            while (outgoing.size) {
                let point = start;
                let path = "M" + start.join(",");
                do {
                    const nextEdges = edges.get(point);
                    const next = nextEdges?.values().next().value;
                    if (!next) break;
                    nextEdges.delete(next);
                    point = next;
                    path += point === start ? "Z" : "L" + point.join(",");
                } while (point !== start);
                paths.push(path);
            }
        }
        return paths.join(" ");
    }

    function addRestrictedAirspace(map) {
        const layer = document.createElementNS(NS, "svg");
        layer.classList.add("restricted-airspace");
        layer.setAttribute("aria-hidden", "true");
        layer.setAttribute("hidden", "");
        const path = document.createElementNS(NS, "path");
        path.setAttribute("fill", "#ff0000");
        path.setAttribute("fill-opacity", "0.2");
        path.setAttribute("stroke", "#ff0000");
        layer.append(path);
        map.element.insertBefore(layer, map.element.querySelector("#markers"));

        let loaded = false;
        let requested = false;
        function draw() {
            const view = map.get();
            const flightDisplayed = state.route?.points.length > 0
                && state.route.steps.some(step => step.mode === "helicopter" || step.mode === "plane");
            const visible = flightDisplayed && view.dimension === "2d" && view.mapMode === "gta";
            layer.toggleAttribute("hidden", !visible || !loaded);
            if (!visible) return;
            if (!requested) {
                requested = true;
                fetch("data/restricted_airspace.json?v=2").then(response => {
                    if (!response.ok) throw new Error(`Restricted airspace: HTTP ${response.status}`);
                    return response.json();
                }).then(({zones}) => {
                    const outline = zones.flatMap(zone => zone.rings).map(ring => "M" + ring.map(point => point.join(",")).join("L") + "Z");
                    path.setAttribute("d", outline.join(" "));
                    loaded = true;
                    draw();
                }).catch(error => console.warn("Could not load restricted airspace", error));
            }
            if (!loaded) return;
            const [[x, y], [east, north]] = map.projectPoints([[0, 0], [1, 1]]);
            path.setAttribute("transform", `matrix(${east - x} 0 0 ${north - y} ${x} ${y})`);
        }

        map.addEventListener("maprender", draw);
        map.addEventListener("mapmodechange", draw);
        return draw;
    }

    function addSelectionBoundaries(map) {
        const layer = document.createElementNS(NS, "svg");
        layer.classList.add("selection-boundary");
        layer.setAttribute("aria-hidden", "true");
        layer.style.display = "none";
        const path = document.createElementNS(NS, "path");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", ACCENT_COLOR);
        layer.append(path);
        map.element.insertBefore(layer, map.element.querySelector("#markers"));
        let selection = "";
        let outline = "";

        function draw() {
            const view = map.get();
            const visible = Boolean(outline) && view.dimension === "2d" && view.mapMode === "gta";
            layer.style.display = visible ? "" : "none";
            if (!visible) return;
            const [[x, y], [east, north]] = map.projectPoints([[0, 0], [1, 1]]);
            path.setAttribute("transform", `matrix(${east - x} 0 0 ${north - y} ${x} ${y})`);
        }

        map.addEventListener("maprender", draw);
        map.addEventListener("mapmodechange", draw);
        return function update(records) {
            const places = new Map();
            for (const {place} of records) {
                if (administrativeBounds(place)) places.set(place.id, place);
            }
            const nextSelection = JSON.stringify([...places.keys()]);
            if (nextSelection !== selection) {
                selection = nextSelection;
                outline = [...places.values()].map(place => administrativeOutline(state.geo, place)).join("");
                path.setAttribute("d", outline);
            }
            draw();
        };
    }

    const STREET_LABEL_START_ZOOM = 6;
    const STREET_LABEL_SPACING = 256;
    const STREET_LABEL_MIN_SPACING = STREET_LABEL_SPACING * 0.75;
    const STREET_LABEL_SIZE = 14;
    const STREET_LABEL_FONT = `italic 400 ${STREET_LABEL_SIZE}px "Google Sans", sans-serif`;

    function streetLabelStretches(ways, nodes) {
        const neighbors = new Map();
        for (const ids of ways) {
            for (let i = 1; i < ids.length; i++) {
                const a = ids[i - 1], b = ids[i];
                if (a === b) continue;
                if (!neighbors.has(a)) neighbors.set(a, new Set());
                if (!neighbors.has(b)) neighbors.set(b, new Set());
                neighbors.get(a).add(b);
                neighbors.get(b).add(a);
            }
        }

        // At a junction, join the straightest opposing links first so a slip road
        // does not break the main carriageway into short label stretches.
        const continuations = new Map();
        for (const [id, links] of neighbors) {
            if (links.size < 2) continue;
            const pairs = new Map();
            continuations.set(id, pairs);
            const [x, y] = nodes[id];
            const bearings = [...links].map(link => {
                const [nx, ny] = nodes[link];
                return {link, angle: Math.atan2(ny - y, nx - x)};
            });
            const candidates = [];
            for (let i = 0; i < bearings.length; i++) {
                for (let j = i + 1; j < bearings.length; j++) {
                    const a = bearings[i], b = bearings[j];
                    const alignment = Math.cos(a.angle - b.angle);
                    if (links.size === 2 || alignment <= -0.75) {
                        candidates.push({a: a.link, b: b.link, alignment});
                    }
                }
            }
            candidates.sort((a, b) => a.alignment - b.alignment);
            for (const {a, b} of candidates) {
                if (pairs.has(a) || pairs.has(b)) continue;
                pairs.set(a, b);
                pairs.set(b, a);
            }
        }

        const stretches = [];
        function follow(start, next) {
            const stretch = [start];
            let current = start;
            while (next !== undefined && neighbors.get(current).delete(next)) {
                neighbors.get(next).delete(current);
                stretch.push(next);
                const continuation = continuations.get(next)?.get(current);
                current = next;
                next = continuation;
            }
            stretches.push(stretch);
        }
        for (const [id, links] of neighbors) {
            for (const next of links) {
                if (!continuations.get(id)?.has(next)) follow(id, next);
            }
        }
        for (const [id, links] of neighbors) {
            for (const next of links) follow(id, next);
        }
        return stretches;
    }

    function streetLabelPath(ids, nodes) {
        const points = [nodes[ids[0]]], distances = [0];
        let length = 0;
        for (const id of ids.slice(1)) {
            const point = nodes[id], previous = points.at(-1);
            const segment = Math.hypot(point[0] - previous[0], point[1] - previous[1]);
            if (segment === 0) continue;
            length += segment;
            points.push(point);
            distances.push(length);
        }
        return {points, distances, length};
    }

    function streetPointAt({points, distances, length}, distance) {
        const d = Math.max(0, Math.min(length, distance));
        let low = 1, high = distances.length - 1;
        while (low < high) {
            const middle = Math.floor((low + high) / 2);
            if (distances[middle] < d) low = middle + 1;
            else high = middle;
        }
        const [ax, ay] = points[low - 1], [bx, by] = points[low];
        const fraction = (d - distances[low - 1]) / (distances[low] - distances[low - 1]);
        return [ax + (bx - ax) * fraction, ay + (by - ay) * fraction];
    }

    function streetAnchor(path, target, reach, text, span) {
        const half = Math.min(span / 2, path.length / 2);
        let best;
        for (const offset of [0, -0.5, 0.5, -1, 1]) {
            const distance = Math.max(half, Math.min(path.length - half, target + offset * reach));
            const point = streetPointAt(path, distance);
            const [ax, ay] = streetPointAt(path, distance - half);
            const [bx, by] = streetPointAt(path, distance + half);
            const dx = bx - ax, dy = by - ay;
            // Prefer a straight stretch with the anchor close to the center of the chord.
            const score = Math.hypot(dx, dy) / (2 * half)
                - Math.hypot(point[0] - (ax + bx) / 2, point[1] - (ay + by) / 2) / half
                - 0.05 * Math.abs(offset);
            if (best && score <= best.score) continue;
            const angle = Math.atan2(-dy, dx);
            best = {point, text, score, angle: angle > Math.PI / 2 ? angle - Math.PI
                : angle < -Math.PI / 2 ? angle + Math.PI : angle};
        }
        return best;
    }

    function buildStreetLabels(routes, context) {
        const primary = [], nearby = [];
        if (!routes?.roads) return {primary, nearby};
        const {classes, names, roads} = routes;
        const waterIndex = routes.node_flags.indexOf("PNF_WaterNode");
        const waterBit = waterIndex < 0 ? 0 : 1 << waterIndex;
        const byName = new Map();
        for (const [ids, classId, nameId] of roads.ways) {
            if (roads.nodes[ids[0]][3] & waterBit) continue;
            const name = names[nameId];
            if (!name || /unknown/i.test(name) || classes[classId] === "train_track") continue;
            if (!byName.has(name)) byName.set(name, []);
            byName.get(name).push(ids);
        }

        context.font = STREET_LABEL_FONT;
        context.letterSpacing = "0px";
        const metersPerPixel = MAP_METERS / (1024 * 2 ** STREET_LABEL_START_ZOOM);
        const streets = [...byName].map(([name, ways]) => {
            const paths = streetLabelStretches(ways, roads.nodes).map(ids => streetLabelPath(ids, roads.nodes))
                .filter(path => path.length > 0).sort((a, b) => b.length - a.length);
            return {name, paths, span: Math.max(12, context.measureText(name).width * metersPerPixel)};
        }).sort((a, b) => (b.paths[0]?.length ?? 0) - (a.paths[0]?.length ?? 0));

        for (const {name, paths, span} of streets) {
            const anchors = [];
            for (const [index, path] of paths.entries()) {
                // Short branches often inherit the main road's name. Keep one even for a short street.
                if (index > 0 && path.length < Math.max(64, span)) continue;
                const count = Math.max(1, Math.round(path.length / STREET_LABEL_SPACING));
                const step = path.length / count;
                const middle = (count - 1) / 2;
                const intervals = Array.from({length: count}, (_, i) => i)
                    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
                for (const i of intervals) {
                    const start = i * step;
                    const anchor = streetAnchor(path, start + step / 2, step / 4, name, span);
                    const [x, y] = anchor.point;
                    // Separate same-name labels across road stretches, including opposite carriageways.
                    if (!anchors.some(([ax, ay]) => Math.hypot(x - ax, y - ay) < STREET_LABEL_MIN_SPACING)) {
                        anchors.push(anchor.point);
                        primary.push(anchor);
                    } else {
                        nearby.push(anchor);
                    }
                    if (step <= 32) continue;
                    // Give labels another position when a place name or the viewport edge hides the preferred one.
                    for (const fraction of [0.125, 0.375, 0.625, 0.875]) {
                        nearby.push(streetAnchor(path, start + step * fraction, step / 16, name, span));
                    }
                }
            }
        }
        return {primary, nearby};
    }

    function drawStreetLabels(map, context, streets, view, width, height, placed, widths) {
        const opacity = clamp((view.z - STREET_LABEL_START_ZOOM + fade) / fade);
        if (!opacity) return;
        const metersPerPixel = MAP_METERS / (1024 * 2 ** view.z);
        const rangeX = width * metersPerPixel / 2;
        const rangeY = height * metersPerPixel / 2;
        const shownNames = new Map();
        context.font = STREET_LABEL_FONT;
        context.letterSpacing = "0px";
        context.lineWidth = 2;
        context.strokeStyle = "rgba(0, 0, 0, .8)";
        context.fillStyle = "#eee";
        context.globalAlpha = opacity;

        const repeatDistance = Math.max(180, STREET_LABEL_MIN_SPACING / metersPerPixel);

        function draw(candidates) {
            const visible = candidates.filter(({point: [x, y]}) =>
                Math.abs(x - view.x) <= rangeX && Math.abs(y - view.y) <= rangeY);
            const points = map.projectPoints(visible.map(label => label.point));
            for (const [index, {text, angle}] of visible.entries()) {
                const [x, y] = points[index];
                const previous = shownNames.get(text);
                if (previous?.some(([px, py]) => Math.hypot(x - px, y - py) < repeatDistance)) continue;
                let halfTextWidth = widths.get(text);
                if (halfTextWidth === undefined) {
                    halfTextWidth = context.measureText(text).width / 2 + 3;
                    widths.set(text, halfTextWidth);
                }
                const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
                const halfTextHeight = STREET_LABEL_SIZE / 2 + 3;
                const halfWidth = c * halfTextWidth + s * halfTextHeight;
                const halfHeight = s * halfTextWidth + c * halfTextHeight;
                const box = {left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight};
                if (box.left < 0 || box.right > width || box.top < 0 || box.bottom > height) continue;
                if (placed.some(other => labelBoxesOverlap(box, other))) continue;
                placed.push(box);
                if (previous) previous.push([x, y]);
                else shownNames.set(text, [[x, y]]);
                context.save();
                context.translate(x, y);
                context.rotate(angle);
                context.strokeText(text, 0, 0);
                context.fillText(text, 0, 0);
                context.restore();
            }
        }

        draw(streets.primary);
        if (view.z >= STREET_LABEL_START_ZOOM) draw(streets.nearby);
        context.globalAlpha = 1;
    }

    function addPlaceLabels(map) {
        if (new URLSearchParams(location.search).get("labels") === "off") return;
        const canvas = document.createElement("canvas");
        canvas.className = "place-labels";
        canvas.setAttribute("aria-hidden", "true");
        canvas.hidden = map.get().dimension !== "2d";
        map.element.insertBefore(canvas, map.element.querySelector("#markers"));
        const context = canvas.getContext("2d");
        if (!context) { canvas.remove(); return; }
        let labels = [];
        let frame = null;
        const widths = new Map();
        const streetWidths = new Map();
        let streets;

        function draw() {
            const view = map.get();
            if (view.dimension !== "2d" || view.mapMode !== "gta") {
                canvas.hidden = true;
                return;
            }
            canvas.hidden = false;
            const width = map.element.clientWidth;
            const height = map.element.clientHeight;
            const scale = Math.min(2, window.devicePixelRatio || 1);
            const pixelWidth = Math.round(width * scale);
            const pixelHeight = Math.round(height * scale);
            if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
            if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
            context.setTransform(scale, 0, 0, scale, 0, 0);
            context.clearRect(0, 0, width, height);
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.lineJoin = "round";
            context.lineWidth = 3;
            context.strokeStyle = "rgba(0, 0, 0, .85)";

            const candidates = labels.filter(label => placeLabelOpacity(label.minZoom, view.z) > 0);
            const points = map.projectPoints(candidates.map(label => label.point));
            const placed = [];
            for (const [index, label] of candidates.entries()) {
                const [x, y] = points[index];
                if (x < -180 || x > width + 180 || y < -16 || y > height + 16) continue;
                const {text, style} = label;
                context.font = `${style.weight || 400} ${labelSize}px "Google Sans", sans-serif`;
                context.letterSpacing = style.uppercase ? "1.5px" : "0px";
                let halfWidth = widths.get(label);
                if (halfWidth === undefined) {
                    halfWidth = context.measureText(text).width / 2 + 5;
                    widths.set(label, halfWidth);
                }
                const halfHeight = labelSize / 2 + 4;
                const box = {left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight};
                if (box.left < 0 || box.right > width || box.top < 0 || box.bottom > height) continue;
                if (placed.some(other => labelBoxesOverlap(box, other))) continue;
                placed.push(box);
                context.globalAlpha = placeLabelOpacity(label.minZoom, view.z);
                context.fillStyle = label.color || style.color || "white";
                context.strokeText(text, x, y);
                context.fillText(text, x, y);
            }
            context.globalAlpha = 1;
            if (view.z > STREET_LABEL_START_ZOOM - fade) {
                streets ??= buildStreetLabels(state.geo.routesData, context);
                drawStreetLabels(map, context, streets, view, width, height, placed, streetWidths);
            }
        }

        function schedule() {
            if (frame !== null) return;
            frame = requestAnimationFrame(function() {
                frame = null;
                draw();
            });
        }

        map.addEventListener("maprender", draw);
        map.addEventListener("mapmodechange", schedule);
        document.fonts?.ready.then(function() {
            widths.clear();
            streetWidths.clear();
            streets = undefined;
            schedule();
        });
        fetch("data/place_labels.json").then(function(response) {
            if (!response.ok) throw new Error("Could not load place labels");
            return response.json();
        }).then(function(data) {
            const placeLabels = data.labels.concat(landmarkPropertyLabels(state.geo, data.labels));
            labels = placeLabels.filter(label => Object.hasOwn(PLACE_LABEL_STYLES, label.kind)).map(function(label) {
                const style = PLACE_LABEL_STYLES[label.kind];
                return {...label, text: style.uppercase ? label.name.toUpperCase() : label.name, style};
            }).sort((a, b) => Number(b.kind === "county") - Number(a.kind === "county") || b.boxArea - a.boxArea);
            schedule();
        }).catch(console.warn);
    }

    // Map adapter -------------------------------------------------------------------------------

    function markerFor(record, index) {
        return {
            id: `leonida-${index}`, title: displayPlace(record.place),
            color: record.waypointIndex !== null && record.waypointIndex === state.selectedWaypoint
                ? SELECTED_COLOR : MARKER_COLOR,
            igCoordinates: record.place.point,
        };
    }

    function selectedBoardingPoint() {
        const step = state.route?.steps[state.selectedStep];
        return step?.mode === "wait" ? step.points[0] : null;
    }

    function updateMarkers(selectedWaypoint) {
        if (selectedWaypoint !== undefined) state.selectedWaypoint = selectedWaypoint;
        state.markerPlaces = state.routing
            ? state.waypoints.map((place, waypointIndex) => ({place, waypointIndex})).filter(record => record.place)
            : state.selected ? [{place: state.selected, waypointIndex: null}] : [];
        state.updateSelectionBoundaries(state.markerPlaces);
        updatePlaceMarkers();
        const markers = state.markerPlaces.map(markerFor).filter(function(marker, index) {
            return !iconMarkerFor(state.markerPlaces[index].place);
        });
        const markerIndex = state.selectedWaypoint === null ? -1
            : state.markerPlaces.findIndex(record => record.waypointIndex === state.selectedWaypoint);
        const boardingPoint = state.dimension === "3d" && selectedBoardingPoint();
        if (boardingPoint) {
            markers.push({id: "boarding-point", title: "", color: SELECTED_COLOR, igCoordinates: boardingPoint});
        }
        const places = new Set(state.markerPlaces.map(record => record.place.id));
        const iconLandmarks = state.categoryMarkers.concat(state.placeMarkers).map(function(marker) {
            const selected = places.has(marker.place.id);
            const iconMode = selected && RECOLOR.has(marker.symbol) ? 2 : Number(selected || marker.originalColors);
            return {
                id: marker.place.id, igCoordinates: marker.point, icon: marker.icon,
                color: selected ? MARKER_COLOR : marker.enterable ? ENTERABLE_COLOR : OTHER_CATEGORY_COLOR,
                selected, iconMode,
            };
        });
        state.map.set({
            landmarks: markers, currentLandmarks: markers, iconLandmarks,
            selected: boardingPoint ? "boarding-point" : markers.some(function(marker) { return marker.id === `leonida-${markerIndex}`; }) ? `leonida-${markerIndex}` : null,
        });
        updateCategorySelection();
        renderCategoryMarkers();
        renderRouteOverlay();
    }

    function saveMapPosition() {
        if (STREET_LABEL_PREVIEW) return;
        const {x, y, z} = state.map.get();
        if (![x, y, z].every(Number.isFinite)) return;
        const preferences = state.preferences;
        if (x === preferences.x && y === preferences.y && z === preferences.z) return;
        const position = {x, y, z};
        Object.assign(preferences, position);
        savePreferences(position);
    }

    function initializeMap() {
        const {buildings, buildingVisibility, style} = state.preferences;
        const {view, x, y, z} = STREET_LABEL_PREVIEW
            ? {view: "2d", x: -1130, y: -1430, z: 6.5}
            : state.preferences;
        const tileSets = Object.values(STYLE_OPTIONS);
        state.dimension = view;
        state.map = gtadb.Maps({
            buildings, showBuildings: buildingVisibility === "on", clickToPan: false, focused: true, parentElement: document.body, v: 6, dimension: state.dimension,
            mapMode: "gta", maxZ: MAX_MAP_ZOOM, getProjectionOffset, gta6: {x, y, z, tileSet: STYLE_OPTIONS[style], tileSets},
        });
        document.addEventListener("mousedown", function(event) {
            const marker = event.target.closest?.(".marker");
            if (state.routing || !marker?.dataset.id?.startsWith("leonida-")) return;
            const record = state.markerPlaces[Number(marker.dataset.id.slice("leonida-".length))];
            if (record && record.place.id === state.selected?.id) {
                event.preventDefault();
                event.stopPropagation();
            }
        }, true);
        document.addEventListener("click", event => {
            const marker = event.target.closest?.(".marker");
            if (!marker || !state.routing) return;
            const id = marker.dataset.id;
            if (!id?.startsWith("leonida-")) return;
            const record = state.markerPlaces[Number(id.slice("leonida-".length))];
            if (!record || record.waypointIndex === null) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            state.markerSelectedAt = performance.now();
            selectWaypoint(record.waypointIndex, event);
        }, true);
        state.map.addEventListener("mapmousemove", event => {
            state.hover = event.detail;
            scheduleHoverRender();
        });
        document.getElementById("markers").append(elements.categoryMarkers, elements.routeOverlay, elements.selectedPlaceMarkers);
        state.redrawGrid = addMapGrid(state.map);
        state.redrawRestrictedAirspace = addRestrictedAirspace(state.map);
        state.updateSelectionBoundaries = addSelectionBoundaries(state.map);
        addPlaceLabels(state.map);
        elements.routeOverlay.addEventListener("mousedown", function(event) { event.stopPropagation(); });
        state.map.addEventListener("mapchange", renderRouteOverlay);
        state.map.addEventListener("mapchange", scheduleCategoryMarkers);
        state.map.addEventListener("mapchangeend", () => {
            saveMapPosition();
            renderRouteOverlay();
            scheduleCategoryMarkers();
        });
        window.addEventListener("pagehide", saveMapPosition);
        state.map.addEventListener("pointerdown", event => {
            state.mapPointerStart = [event.clientX, event.clientY];
        });
        state.map.addEventListener("click", event => {
            const moved = !state.mapPointerStart || Math.hypot(
                event.clientX - state.mapPointerStart[0],
                event.clientY - state.mapPointerStart[1]
            ) > 5;
            state.mapPointerStart = null;
            if (moved || event.target.closest?.(".marker") || performance.now() - state.markerSelectedAt < 300
                || !state.hover?.plusCode) return;
            useMapPlace(placeAt([state.hover.x, state.hover.y]));
        });
        state.map.addEventListener("select", event => {
            const id = event.detail?.id;
            if (event.detail?.icon) {
                const marker = state.categoryMarkers.concat(state.placeMarkers).find(marker => marker.place.id === id);
                if (marker) {
                    state.markerSelectedAt = performance.now();
                    useCategoryPlace(marker.place, event.detail);
                }
                return;
            }
            if (id?.startsWith("leonida-")) {
                if (performance.now() - state.markerSelectedAt < 300) return;
                const record = state.markerPlaces[Number(id.slice("leonida-".length))];
                if (!record) return;
                if (state.routing && record.waypointIndex !== null) {
                    state.markerSelectedAt = performance.now();
                    selectWaypoint(record.waypointIndex, event.detail);
                }
                return;
            }
            if (!id && state.hover) useMapPlace(placeAt([state.hover.x, state.hover.y]));
        });
    }

    function useMapPlace(place) {
        if (!elements.notice.hidden) return;
        if (state.preferencesOpen) {
            state.preferencesOpen = false;
            renderPreferences();
        }
        const mapPlace = {...place, fromMap: true};
        if (!state.routing) {
            if (state.selected) return clearSelection();
            return selectPlace(mapPlace);
        }
        const empty = state.waypoints.findIndex(waypoint => !waypoint);
        const index = state.activeWaypoint ?? (empty >= 0 ? empty : state.waypoints.length - 1);
        if (state.waypoints[index]) return clearWaypoint(index);
        setWaypoint(index, mapPlace);
    }

    // Search ------------------------------------------------------------------------------------

    function categoryMatches(keyword) {
        return state.geo.placesInCategory(keyword).map(function(point) {
            return {place: placeFromId(point.id), icon: point.icon, enterable: point.enterable};
        }).filter(function(match) { return match.place; });
    }

    function categorySuggestions(query) {
        if (!query.trim()) return [];
        return state.geo.getCategories(query).map(function(category) {
            return {type: "category", id: category.keyword, name: category.keyword,
                detail: formatUnit(category.count, "location")};
        });
    }

    function iconMarkerFor(place) {
        return state.categoryMarkers.concat(state.placeMarkers).find(function(marker) {
            return marker.place.id === place.id;
        });
    }

    function updateCategorySelection() {
        const places = state.routing ? state.waypoints.filter(Boolean) : state.selected ? [state.selected] : [];
        for (const marker of state.categoryMarkers.concat(state.placeMarkers)) {
            const selected = places.some(function(place) { return place.id === marker.place.id; });
            marker.element.classList.toggle("selected", selected);
            marker.element.setAttribute("aria-pressed", String(selected));
            (selected ? elements.selectedPlaceMarkers : elements.categoryMarkers).appendChild(marker.element);
        }
        elements.categoryPlaces.hidden = !state.category || Boolean(state.selected)
            || state.routing || state.preferencesOpen;
        elements.searchView.hidden = state.preferencesOpen || state.routing;
        updateCategoryCount();
        const backToCategory = Boolean(state.category && state.selected);
        elements.searchClearButton.hidden = !state.selected;
        elements.searchClearButton.setAttribute("aria-label", backToCategory ? "Back to category results" : "Clear selection");
        if (elements.searchView.hidden) closeSuggestions(elements.searchInput, elements.searchResults);
    }

    function useCategoryPlace(place, event = null) {
        if (!state.routing) {
            if (state.selected?.id === place.id) return;
            state.markerSelectedAt = performance.now();
            hideSearchResults();
            selectPlace(place);
            return;
        }
        const existing = state.waypoints.findIndex(waypoint => waypoint?.id === place.id);
        if (existing >= 0) return selectWaypoint(existing, event);
        const empty = state.waypoints.findIndex(function(waypoint) { return !waypoint; });
        const index = state.activeWaypoint ?? (empty >= 0 ? empty : state.waypoints.length - 1);
        state.markerSelectedAt = performance.now();
        setWaypoint(index, place);
    }

    function compareCategoryAddresses(first, second) {
        const parts = place => place.label.split(",")
            .map(function(part) { return part.trim(); }).reverse();
        const a = parts(first.place);
        const b = parts(second.place);
        for (let index = 0; index < Math.max(a.length, b.length); index++) {
            const order = (a[index] || "").localeCompare(b[index] || "", "en", {numeric: true, sensitivity: "base"});
            if (order) return order;
        }
        return first.place.id.localeCompare(second.place.id, "en", {numeric: true});
    }

    function renderCategoryPlaces() {
        elements.categoryPlaces.replaceChildren();
        for (const marker of state.categoryMarkers.slice().sort(compareCategoryAddresses)) {
            const row = document.createElement("button");
            row.type = "button";
            row.className = "category-place";
            const icon = document.createElement("span");
            icon.className = "category-place-icon";
            icon.dataset.enterable = marker.element.dataset.enterable;
            icon.appendChild(marker.element.firstElementChild.cloneNode());
            const label = document.createElement("span");
            const title = document.createElement("strong");
            title.textContent = marker.place.name;
            label.append(title, marker.place.rest ? ", " + marker.place.rest : "");
            row.append(icon, label);
            row.addEventListener("click", function() {
                useCategoryPlace(marker.place);
                centerOn(marker.place.point, 5);
                elements.searchClearButton.focus();
            });
            elements.categoryPlaces.appendChild(row);
        }
    }

    function createPlaceMarker(place, definition) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "category-marker";
        button.dataset.enterable = String(definition.enterable);
        button.dataset.recolor = String(RECOLOR.has(definition.icon));
        button.title = displayPlace(place);
        button.setAttribute("aria-label", displayPlace(place));
        const image = document.createElement("img");
        const originalColors = definition.icon === "construction";
        if (originalColors) image.dataset.originalColors = "";
        image.src = ICONS + definition.icon + ".png";
        image.alt = "";
        image.draggable = false;
        button.appendChild(image);
        button.addEventListener("mousedown", function(event) { event.stopPropagation(); });
        button.addEventListener("click", function(event) {
            event.stopPropagation();
            useCategoryPlace(place, event);
        });
        elements.categoryMarkers.appendChild(button);
        return {element: button, point: place.point, place, icon: image.src,
            symbol: definition.icon, enterable: definition.enterable, originalColors};
    }

    function iconDefinitionFor(place) {
        const point = place.kind === "point_of_interest" && state.geo.pointById.get(place.id);
        return point ? {icon: point.icon, enterable: point.enterable} : null;
    }

    function updatePlaceMarkers() {
        for (const marker of state.placeMarkers) marker.element.remove();
        state.placeMarkers = [];
        for (const record of state.markerPlaces) {
            if (state.circlePlaces.has(record.place.id) || state.categoryMarkers.some(function(marker) {
                return marker.place.id === record.place.id;
            }) || state.placeMarkers.some(function(marker) { return marker.place.id === record.place.id; })) continue;
            const definition = iconDefinitionFor(record.place);
            if (definition) state.placeMarkers.push(createPlaceMarker(record.place, definition));
        }
    }

    function pointHasPlaceIcon(point) {
        return state.markerPlaces.some(function(record) {
            return iconMarkerFor(record.place) && Math.hypot(
                record.place.point[0] - point[0], record.place.point[1] - point[1]
            ) < 0.01;
        });
    }

    function updateCategoryCount() {
        elements.categoryCount.hidden = !state.category || Boolean(state.selected)
            || elements.searchInput.value !== state.category;
    }

    function resetCategory() {
        state.category = null;
        for (const marker of state.categoryMarkers) marker.element.remove();
        state.categoryMarkers = [];
        elements.categoryMarkers.hidden = true;
        elements.categoryCount.hidden = true;
        elements.categoryCount.textContent = "";
        elements.categoryPlaces.replaceChildren();
        elements.categoryPlaces.hidden = true;
    }

    function selectCategory(keyword) {
        hideSearchResults();
        resetCategory();
        state.category = keyword;
        elements.searchInput.value = keyword;
        const matches = categoryMatches(keyword);
        elements.categoryCount.textContent = formatUnit(matches.length, "location");
        for (const match of matches) {
            state.categoryMarkers.push(createPlaceMarker(match.place, match));
        }
        renderCategoryPlaces();
        updateMarkers();
        renderCategoryMarkers();
    }

    function renderCategoryMarkers() {
        elements.categoryMarkers.hidden = state.dimension === "3d"
            || !(state.categoryMarkers.length || state.placeMarkers.length);
        elements.selectedPlaceMarkers.hidden = elements.categoryMarkers.hidden;
        if (elements.categoryMarkers.hidden) return;
        const parent = state.map.getOverlayElement();
        const scale = 16 / 24 * (1 + Math.max(0, Math.min(9, state.map.get().z)) / 9);
        const radius = 12 * scale;
        for (const layer of [elements.categoryMarkers, elements.selectedPlaceMarkers]) {
            if (layer.parentElement !== parent) parent.appendChild(layer);
            layer.style.setProperty("--icon-scale", scale);
        }
        const markers = state.categoryMarkers.concat(state.placeMarkers);
        const points = state.map.projectPoints(markers.map(function(marker) { return marker.point; }));
        for (const [index, marker] of markers.entries()) {
            if (!points[index]) {
                marker.element.hidden = true;
                continue;
            }
            const [x, y] = points[index];
            marker.element.hidden = x < -radius || x > innerWidth + radius || y < -radius || y > innerHeight + radius;
            if (!marker.element.hidden) {
                marker.element.style.left = x + "px";
                marker.element.style.top = y + "px";
            }
        }
    }

    let categoryFrame = null;
    function scheduleCategoryMarkers() {
        if (state.dimension === "3d" || !(state.categoryMarkers.length || state.placeMarkers.length)
            || categoryFrame !== null) return;
        categoryFrame = requestAnimationFrame(function() {
            categoryFrame = null;
            renderCategoryMarkers();
        });
    }

    // a search result (gtageolib: {type, id, name, detail, point, bounds}) as a place
    function placeFromSearch(item) {
        if (item.type === "category") return {id: item.id, kind: "category", name: item.name};
        if (item.type === "point_of_interest") {
            const place = placeFromId(item.id, item.bounds);
            if (place) return place;
        }
        return {
            id: item.id, kind: item.type, name: item.name, point: item.point, bounds: item.bounds,
            label: [item.name, item.detail].filter(Boolean).join(", "), photos: [],
        };
    }

    function populateResults(input, container, onSelect, includeCategories = false, excluded = []) {
        const query = input.value.trim();
        const places = query ? state.geo.search(query, 10 + excluded.length) : [];
        const items = [...(includeCategories ? categorySuggestions(input.value) : []),
            ...places.filter(place => !excluded.some(neighbor => sameWaypoint(neighbor, place)))].slice(0, 10);
        renderResults(items, input, container, onSelect);
    }

    function closeSuggestions(input, container) {
        container.hidden = true;
        input.setAttribute("aria-expanded", "false");
        clearSuggestionHighlight(input, container);
    }

    function clearSuggestionHighlight(input, container) {
        input.removeAttribute("aria-activedescendant");
        container.removeAttribute("data-keyboard");
        container.querySelector('[aria-selected="true"]')?.setAttribute("aria-selected", "false");
    }

    function bindSuggestions(input, container) {
        input.addEventListener("focus", () => input.select());
        // A pointer click places the caret after focus fires. Select again only
        // on the click that focused the field so later clicks can move the caret.
        let focusClick = false;
        input.addEventListener("pointerdown", () => {
            focusClick = document.activeElement !== input;
        });
        input.addEventListener("click", event => {
            if (focusClick && event.detail === 1) input.select();
            focusClick = false;
        });
        input.setAttribute("role", "combobox");
        input.setAttribute("aria-autocomplete", "list");
        input.setAttribute("aria-controls", container.id);
        input.setAttribute("aria-expanded", "false");
        container.setAttribute("role", "listbox");
        container.setAttribute("aria-label", "Suggestions");
        container.addEventListener("mousedown", event => {
            if (event.button === 0) event.preventDefault();
        });
        container.addEventListener("pointermove", event => {
            if (event.movementX || event.movementY) clearSuggestionHighlight(input, container);
        });
        input.addEventListener("blur", () => closeSuggestions(input, container));
        input.addEventListener("keydown", event => {
            if (container.hidden || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const options = Array.from(container.children);
            const current = options.findIndex(option => option.id === input.getAttribute("aria-activedescendant"));
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const step = event.key === "ArrowDown" ? 1 : -1;
                const index = current === -1 && step === -1 ? options.length - 1
                    : Math.min(Math.max(current + step, 0), options.length - 1);
                clearSuggestionHighlight(input, container);
                const option = options[index];
                container.setAttribute("data-keyboard", "");
                input.setAttribute("aria-activedescendant", option.id);
                option.setAttribute("aria-selected", "true");
                option.scrollIntoView({block: "nearest"});
            } else if (event.key === "Enter" && current !== -1) {
                event.preventDefault();
                options[current].click();
            }
        });
    }

    function renderResults(items, input, container, onSelect) {
        clearSuggestionHighlight(input, container);
        container.replaceChildren();
        for (const item of items) {
            const button = document.createElement("button");
            button.className = "search-result";
            button.type = "button";
            button.id = container.id + "-" + container.childElementCount;
            button.tabIndex = -1;
            button.setAttribute("role", "option");
            button.setAttribute("aria-selected", "false");
            const title = document.createElement("span");
            // as on the card: the full address, and below it the real-life address (categories: the count)
            const place = item.type === "category" ? null : placeFromSearch(item);
            title.textContent = place ? displayPlace(place) : item.name;
            const detail = document.createElement("small");
            detail.textContent = place ? place.address || "" : item.detail || "";
            button.append(title, detail);
            button.addEventListener("click", () => onSelect(place || placeFromSearch(item)));
            container.appendChild(button);
        }
        container.hidden = !items.length;
        input.setAttribute("aria-expanded", String(!container.hidden));
    }

    function hideSearchResults() {
        document.querySelectorAll('input[aria-controls]').forEach(input => {
            closeSuggestions(input, document.getElementById(input.getAttribute("aria-controls")));
        });
    }

    function renderMainSearch() {
        if (state.category && !state.selected && !elements.searchInput.value.trim()) {
            resetCategory();
            updateMarkers();
        }
        updateCategoryCount();
        populateResults(elements.searchInput, elements.searchResults, place => {
            closeSuggestions(elements.searchInput, elements.searchResults);
            if (place.kind === "category") {
                clearSelection();
                if (state.category !== place.name) selectCategory(place.name);
                return;
            }
            if (state.category && state.selected?.id !== place.id) resetCategory();
            selectPlace(place, true);
            elements.searchInput.value = displayPlace(place);
        }, true);
    }

    // Selection and directions ------------------------------------------------------------------

    function selectPlace(place, pan = false) {
        state.circlePlaces.delete(place.id);
        const keepPhotoOpen = elements.photoViewer.open;
        state.selectedWaypoint = null;
        state.selected = place;
        elements.searchInput.value = state.category || displayPlace(place);
        elements.selectionName.textContent = displayPlace(place);
        elements.selectionImage.hidden = false;
        elements.selectionImage.classList.remove("empty");
        loadPlaceImage(elements.selectionImage, place, () => {
            elements.selectionImage.classList.add("empty");
        }, keepPhotoOpen);
        elements.selectionAddress.hidden = !place.address;
        elements.selectionAddress.textContent = place.address || "";
        elements.selectionCard.hidden = false;
        updateMarkers();
        if (pan) positionOnSearchResult(place);
    }

    function clearSelection() {
        hideSearchResults();
        closePhoto();
        state.selectedWaypoint = null;
        state.selected = null;
        elements.searchInput.value = state.category || "";
        elements.routeImages.replaceChildren();
        elements.routeImages.hidden = true;
        elements.selectionImage.hidden = true;
        elements.selectionAddress.textContent = "";
        elements.selectionAddress.hidden = true;
        elements.selectionCard.hidden = true;
        updateMarkers();
    }

    function clearPlaceAndFocus() {
        clearSelection();
        if (state.category) elements.categoryPlaces.querySelector("button")?.focus();
        else elements.searchInput.focus();
    }

    function beginDirections(focusIndex = 1) {
        if (!state.selected) return;
        state.routing = true;
        if (state.pointerInPanel) renderHoverInfo();
        state.schedule = {date: state.schedule.date, mode: "depart", value: null, departureBase: null, arrivalBase: null, estimate: null, key: ""};
        elements.routeSchedule.hidden = true;
        state.waypoints = [state.selected, null];
        state.selected = null;
        state.activeWaypoint = 1;
        elements.searchView.hidden = true;
        elements.selectionCard.hidden = true;
        elements.directions.hidden = false;
        renderWaypointFields(focusIndex);
        updateMarkers(null);
        updateDirectionActions();
        requestRoute();
    }

    function waypointPlaceholder(index) {
        if (index === 0) return "Start";
        if (index === state.waypoints.length - 1) return "Destination";
        return "via";
    }

    function adjacentWaypoints(index) {
        return [state.waypoints[index - 1], state.waypoints[index + 1]].filter(Boolean);
    }

    function sameWaypoint(first, second) {
        return first.id === second.id || (first.point && second.point
            && first.point[0] === second.point[0] && first.point[1] === second.point[1]);
    }

    function renderWaypointFields(focusIndex = null) {
        elements.waypointFields.replaceChildren();
        state.waypoints.forEach((place, index) => {
            const field = document.createElement("div");
            field.className = "waypoint-field";
            const inputWrap = document.createElement("div");
            inputWrap.className = "waypoint-input";
            const input = document.createElement("input");
            input.type = "search";
            input.autocomplete = "off";
            input.spellcheck = false;
            input.placeholder = waypointPlaceholder(index);
            input.value = displayPlace(place);
            input.setAttribute("aria-label", waypointPlaceholder(index));
            const results = document.createElement("div");
            results.className = "search-results";
            results.id = "waypointResults-" + index;
            results.hidden = true;
            bindSuggestions(input, results);
            input.addEventListener("focus", () => {
                state.activeWaypoint = index;
            });
            input.addEventListener("input", () => {
                if (state.waypoints[index] && input.value !== displayPlace(state.waypoints[index])) {
                    state.waypoints[index] = null;
                    if (state.selectedWaypoint === index) state.selectedWaypoint = null;
                    invalidateRoute();
                    updateMarkers();
                    updateDirectionActions();
                }
                populateResults(input, results, function(selected) {
                    setWaypoint(index, selected, true);
                }, false, adjacentWaypoints(index));
            });
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "waypoint-control icon-button";
            remove.setAttribute("aria-label", `Remove ${waypointPlaceholder(index)}`);
            setButtonIcon(remove, "Remove");
            remove.hidden = state.waypoints.length !== 3;
            remove.addEventListener("click", () => removeWaypoint(index));
            const insert = document.createElement("button");
            insert.type = "button";
            insert.className = "waypoint-control icon-button";
            insert.setAttribute("aria-label", `Add destination after ${waypointPlaceholder(index)}`);
            setButtonIcon(insert, "Add");
            insert.hidden = state.waypoints.length >= 3
                || (state.waypoints.length === 2 && !state.waypoints[1]);
            insert.addEventListener("click", () => insertWaypointAfter(index));
            inputWrap.append(input, results);
            field.append(inputWrap, remove, insert);
            elements.waypointFields.appendChild(field);
        });
        if (focusIndex !== null) requestAnimationFrame(() => {
            elements.waypointFields.querySelectorAll("input")[focusIndex]?.focus();
        });
        renderRouteImages();
    }

    function focusWaypoint(index) {
        state.activeWaypoint = index;
        elements.waypointFields.querySelectorAll("input")[index]?.focus();
    }

    function setWaypoint(index, place, pan = false) {
        if (adjacentWaypoints(index).some(neighbor => sameWaypoint(neighbor, place))) return;
        state.circlePlaces.delete(place.id);
        const preserveRoute = Boolean(state.route);
        if (!preserveRoute) invalidateRoute();
        state.waypoints[index] = place;
        state.activeWaypoint = index;
        state.selectedStep = null;
        hideSearchResults();
        renderWaypointFields();
        updateMarkers(null);
        updateDirectionActions();
        if (pan) positionOnSearchResult(place);
        requestRoute();
    }

    function addStop() {
        const insertAt = Math.max(1, state.waypoints.length - 1);
        state.waypoints.splice(insertAt, 0, null);
        renderWaypointFields(insertAt);
        renderItinerary();
        updateDirectionActions();
    }

    function insertWaypointAfter(index) {
        if (state.waypoints.length >= 3 || (state.waypoints.length === 2 && !state.waypoints[1])) return;
        state.waypoints.splice(index + 1, 0, null);
        renderWaypointFields(index + 1);
        renderItinerary();
        updateMarkers();
        updateDirectionActions();
    }

    function renderRouteImages() {
        const previous = [...elements.routeImages.children];
        const previousOpener = photoOpener;
        const previousIndex = previous.indexOf(previousOpener);
        const available = previous.slice();
        const places = state.waypoints.filter(Boolean).slice(0, 3);
        const slots = places.map(function(place) {
            const index = available.findIndex(function(slot) { return slot.dataset.placeId === place.id; });
            if (index >= 0) {
                const [slot] = available.splice(index, 1);
                slot.refreshMapPreview(places.length);
                return slot;
            }
            const slot = document.createElement("button");
            slot.type = "button";
            slot.className = "photo-thumbnail route-image-slot";
            const image = document.createElement("img");
            image.alt = "";
            slot.appendChild(image);
            loadPlaceImage(slot, place, null, false, places.length);
            return slot;
        });
        elements.routeImages.replaceChildren(...slots);
        elements.routeImages.style.setProperty("--photos", Math.max(1, slots.length));
        elements.routeImages.hidden = !slots.length;
        if (!elements.photoViewer.open) return;
        if (slots.includes(previousOpener)) {
            updatePhotoNavigation();
            return;
        }
        let next = slots.find(function(slot) { return slot.dataset.placeId === previousOpener?.dataset.placeId; });
        for (let offset = 1; !next && offset < previous.length; offset++) {
            const candidate = previous[(previousIndex - offset + previous.length) % previous.length];
            if (slots.includes(candidate)) next = candidate;
        }
        next ||= slots[slots.length - 1];
        if (!next) return closePhoto();
        photoOpener = next;
        if (!next.disabled) openPhoto(next);
        else updatePhotoNavigation();
    }

    function removeWaypoint(index) {
        const reroute = state.waypoints.length > 2;
        if (reroute) state.waypoints.splice(index, 1);
        else state.waypoints[index] = null;
        state.selectedWaypoint = null;
        if (!reroute) invalidateRoute();
        renderWaypointFields(Math.min(index, state.waypoints.length - 1));
        updateMarkers();
        updateDirectionActions();
        requestRoute();
    }

    function clearWaypoint(index) {
        state.waypoints[index] = null;
        state.selectedWaypoint = null;
        state.activeWaypoint = index;
        invalidateRoute();
        renderWaypointFields(index);
        updateMarkers();
        updateDirectionActions();
    }

    function reverseDirections() {
        if (state.selectedWaypoint !== null) {
            state.selectedWaypoint = state.waypoints.length - 1 - state.selectedWaypoint;
        }
        state.waypoints.reverse();
        invalidateRoute();
        const emptyIndex = state.waypoints.findIndex(place => !place);
        state.activeWaypoint = emptyIndex >= 0 ? emptyIndex : null;
        renderWaypointFields(state.activeWaypoint);
        updateMarkers();
        updateDirectionActions();
        requestRoute();
    }

    function clearDirections() {
        closePhoto();
        state.activeWaypoint = null;
        invalidateRoute();
        state.routing = false;
        if (state.pointerInPanel) renderHoverInfo();
        state.selected = null;
        state.waypoints = [];
        elements.directions.hidden = true;
        elements.searchView.hidden = false;
        elements.searchInput.value = state.category || "";
        elements.routeStatus.textContent = "";
        updateDirectionActions();
        updateMarkers();
        elements.searchInput.focus();
    }

    function closeDirections() {
        const origin = state.waypoints[0] || null;
        invalidateRoute();
        state.activeWaypoint = null;
        state.selectedWaypoint = null;
        state.routing = false;
        if (state.pointerInPanel) renderHoverInfo();
        state.waypoints = [];
        elements.directions.hidden = true;
        elements.routeImages.replaceChildren();
        elements.routeImages.hidden = true;
        elements.searchView.hidden = false;
        if (origin) selectPlace(origin);
        else clearSelection();
    }

    // Routing -----------------------------------------------------------------------------------

    function invalidateRoute() {
        state.request += 1;
        const boardingPoint = selectedBoardingPoint();
        state.route = null;
        state.routePlaces = [];
        state.pendingRoutePlaces = [];
        state.selectedStep = null;
        if (boardingPoint && state.dimension === "3d") updateMarkers();
        state.syncedRoute = null;
        state.syncedDimension = null;
        elements.routeStatus.textContent = "";
        elements.routeOverlay.hidden = true;
        elements.routeSegments.replaceChildren();
        elements.routeDots.replaceChildren();
        state.map?.set({paths: []});
        state.redrawRestrictedAirspace?.();
        renderItinerary();
    }

    function updateDirectionActions() {
        const reversible = state.routing && state.waypoints.length >= 2
            && state.waypoints.some(place => place);
        elements.reverseButton.disabled = !reversible;
        elements.addStopButton.hidden = true;
    }

    // routes are computed in the browser (route-worker.js: gtageolib on the pruned network, the same code
    // as api.gtadb.org/routes), so they are there at once
    const worker = new Worker("route-worker.js?v=43");
    const pendingRoutes = new Map();
    let routeCounter = 0;
    let workerQueue = Promise.resolve();
    const workerReady = new Promise(function(resolve, reject) {
        worker.addEventListener("message", function listen(event) {
            if (event.data.type === "ready") resolve();
            else if (event.data.type === "fatal") reject(new Error(event.data.message));
        });
    });
    workerReady.catch(() => {});
    worker.addEventListener("message", event => {
        const message = event.data;
        const pending = pendingRoutes.get(message.id);
        if (!pending) return;
        pendingRoutes.delete(message.id);
        if (message.type === "result") pending.resolve(message.route);
        else pending.reject(new Error(message.message));
    });
    worker.postMessage({type: "init", geolib: new URL(GEOLIB, location.href).href});

    function computeRoutes(body, request) {
        const job = workerQueue.then(async () => {
            if (request !== state.request) return null;
            await workerReady;
            if (request !== state.request) return null;
            const id = ++routeCounter;
            return new Promise(function(resolve, reject) {
                pendingRoutes.set(id, {resolve, reject});
                worker.postMessage({type: "route", id, request: body});
            });
        });
        // Leave at most one obsolete calculation in the worker after a settings change.
        workerQueue = job.catch(() => {});
        return job;
    }

    // "9:41 PM": the user's own clock (real life), or departure + the in-game duration (in-game)
    function formatClock(secondsAfterDeparture) {
        const gameMinute = state.route.gameMinutes.get(secondsAfterDeparture);
        if (Number.isFinite(gameMinute)) return scheduleLabel(gameMinute, true);
        return new Date(state.route.departure + secondsAfterDeparture * 1000)
            .toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit", hour12: true});
    }

    // the timetables run on Leonida (Miami) time; Leonida uses the user's own day and time instead, so the
    // departure is shifted by the difference between the two clocks
    function timetableTime(ms) {
        const parts = {};
        new Intl.DateTimeFormat("en-US", {timeZone: "America/New_York", hourCycle: "h23", year: "numeric",
            month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric"})
            .formatToParts(new Date(ms)).forEach(part => { parts[part.type] = Number(part.value); });
        const miami = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
        const local = ms - new Date(ms).getTimezoneOffset() * 60000;
        return ms + Math.round((local - miami) / 60000) * 60000;
    }

    function seconds(duration) {
        return parseFloat(duration) || 0;
    }

    function bearingDegrees(start, end) {
        return (Math.atan2(end[0] - start[0], end[1] - start[1]) * 180 / Math.PI + 360) % 360;
    }

    function bearing(start, end) {
        const angle = bearingDegrees(start, end);
        const directions = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
        return directions[Math.round(angle / 45) % 8];
    }

    // a route of the Routes API as the itinerary: steps (waits from the gaps before transit steps),
    // points, dots (where the mode changes), stops (after which step a waypoint is passed)
    function itineraryFromRoute(route) {
        const result = {points: route.polyline.points, dots: [], steps: [], stops: [],
            meters: route.distanceMeters, seconds: seconds(route.duration), gameMinutes: new Map()};
        if (route.gameClock) {
            result.gameMinutes.set(0, route.gameClock.startMinute);
            result.gameMinutes.set(result.seconds, route.gameClock.endMinute);
            result.displaySeconds = (route.gameClock.endMinute - route.gameClock.startMinute) * 60;
        }
        const routeStart = Date.parse(route.startTime);
        const elapsed = timestamp => (Date.parse(timestamp) - routeStart) / 1000;
        let previousEnd = routeStart;
        route.legs.forEach(function(leg, legIndex) {
            let previousMode = null;
            const near = step => step.distanceMeters < 25;   // a few meters off the road or the grid
            for (const [stepIndex, step] of leg.steps.entries()) {
                const transit = step.transitDetails;
                const mode = transit ? VEHICLE_MODE[transit.transitLine.vehicle.type] : step.travelMode.toLowerCase();
                const wait = (Date.parse(step.startTime) - previousEnd) / 1000;
                const gameClock = step.gameClock;
                if (gameClock) {
                    result.gameMinutes.set(elapsed(step.startTime), gameClock.startMinute);
                    result.gameMinutes.set(elapsed(step.endTime), gameClock.endMinute);
                }
                if (transit && wait >= 0.5) {
                    result.steps.push({mode: "wait", service: mode, meters: 0, seconds: wait,
                        displaySeconds: gameClock && (gameClock.startMinute - gameClock.waitStartMinute) * 60,
                        start: (previousEnd - routeStart) / 1000, points: [step.startLocation]});
                }
                // a dot where the mode changes, but not right next to the start or the end (the short hop
                // from the road or the grid to the place itself: the path is drawn, the dot left out)
                const hop = (stepIndex === 1 && near(leg.steps[0])) || (stepIndex === leg.steps.length - 1 && near(step));
                if (previousMode !== null && (transit || previousMode !== mode) && !hop) result.dots.push(step.startLocation);
                const points = step.polyline.points;
                const name = transit ? transit.transitLine.name : step.waterBodyName || step.streetName || "";
                result.steps.push({
                    mode, transit: Boolean(transit), start: elapsed(step.startTime), end: elapsed(step.endTime),
                    name, serviceStyle: transit ? transitStyle(mode, name) : null,
                    aviation: step.aviationDetails,
                    meters: step.distanceMeters, seconds: seconds(step.staticDuration), points,
                    displaySeconds: gameClock && (gameClock.endMinute - gameClock.startMinute) * 60,
                    direction: bearing(points[0], points[points.length - 1]),
                    stops: transit && mode !== "ferry" ? transit.stopCount : 0,
                    destination: transit ? transit.headsign : "",
                    stopPoints: transit ? (transit.intermediateStops || []).map(stop => stop.location) : [],
                });
                if (transit) result.dots.push(step.endLocation);
                previousMode = transit ? "transit" : mode;
                previousEnd = Date.parse(step.endTime);
            }
            if (legIndex < route.legs.length - 1) result.stops.push({after: result.steps.length, waypoint: legIndex + 1,
                time: (previousEnd - routeStart) / 1000});
        });
        return result;
    }

    function nextQuarter(minute) {
        return Math.ceil(minute / 15) * 15;
    }

    function scheduleNow() {
        if (state.preferences.duration !== "in-game") return Date.now() / 60000;
        const now = new Date();
        const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        // This only supplies a familiar default; route clocks use the GeoLib profiles.
        return ((now - midnight) / 1000 % 7200) / 5;
    }

    function scheduleLabel(minute, inGame) {
        if (inGame) {
            const clock = Math.floor((minute % 1440 + 1440) % 1440);
            return new Intl.DateTimeFormat("en-US", {hour: "numeric", minute: "2-digit",
                timeZone: "UTC"}).format(new Date(clock * 60000));
        }
        return new Intl.DateTimeFormat("en-US", {hour: "numeric", minute: "2-digit"})
            .format(new Date(minute * 60000));
    }

    function updateScheduleOptions() {
        const schedule = state.schedule;
        const inGame = state.preferences.duration === "in-game";
        elements.routeDate.hidden = !inGame;
        elements.routeTimeMode.value = schedule.mode;
        elements.routeDate.value = schedule.date;
        const base = schedule.mode === "depart" ? schedule.departureBase : schedule.arrivalBase;
        if (base === null) return;
        const selected = schedule.value;
        const key = `${inGame}:${base}`;
        if (elements.routeTime.dataset.options !== key) {
            const today = new Date(base * 60000).getDate();
            elements.routeTime.replaceChildren(...Array.from({length: 96}, (_, index) => {
                const minute = base + index * 15;
                const nextDay = inGame ? Math.floor(minute / 1440) > Math.floor(base / 1440)
                    : new Date(minute * 60000).getDate() !== today;
                return new Option(scheduleLabel(minute, inGame) + (nextDay ? " (+1 day)" : ""), String(minute));
            }));
            elements.routeTime.dataset.options = key;
        }
        const displayed = Math.max(base, Math.min(base + 95 * 15, selected ?? base));
        elements.routeTime.value = String(displayed);
        elements.routeTime.setAttribute("aria-label", schedule.mode === "depart" ? "Departure time" : "Arrival deadline");
    }

    function routeArrival(route, departure) {
        return route.gameClock?.endMinute ?? departure + seconds(route.duration) / 60;
    }

    async function routeByDeadline(solve, deadline, earliest, estimate, timed) {
        const predicted = Math.max(earliest, Math.floor((deadline - estimate) / 15) * 15);
        const first = Math.max(earliest, Math.min(deadline, predicted + (timed ? 15 : 0)));
        let best = null;
        let last = null;
        // A bounded probe avoids one route search per option. Probe down until
        // feasible, or up if the initial estimate was conservative.
        for (let departure = first, attempt = 0; departure >= earliest && departure <= deadline && attempt < 6; attempt++) {
            const route = await solve(departure);
            const arrival = route ? routeArrival(route, departure) : Infinity;
            if (arrival <= deadline) {
                best = {route, departure};
                if (!timed || last !== null && departure < last) break;
                last = departure;
                departure += 15;
            } else {
                if (best) break;
                last = departure;
                departure -= 15;
            }
        }
        return best;
    }

    // Compare driving and enabled transit services. With neither, route on foot.
    async function requestRoute() {
        if (!state.geoReady || state.waypoints.length < 2 || state.waypoints.some(place => !place)) {
            elements.routeStatus.textContent = "";
            elements.routeSchedule.hidden = true;
            return;
        }
        const id = ++state.request;
        elements.routeStatus.textContent = "Calculating…";
        const {car, bicycle, bus, train, ferry, boat, helicopter, plane, duration} = state.preferences;
        const inGame = duration === "in-game";
        const points = state.waypoints.map(place => place.point);
        const schedule = state.schedule;
        const key = JSON.stringify([points, inGame, schedule.date]);
        if (schedule.key !== key) {
            if (schedule.mode === "arrive") schedule.value = null;
            Object.assign(schedule, {key, mode: "depart", arrivalBase: null, estimate: null});
        }
        state.pendingRoutePlaces = state.waypoints.slice();
        // Keep the 24-hour window fixed while the user compares routes.
        schedule.departureBase ??= nextQuarter(scheduleNow());
        const earliest = schedule.departureBase;
        const allowed = [...(bus ? ["BUS"] : []), ...(train ? ["RAIL"] : []), ...(ferry ? ["FERRY"] : [])];
        const travelMode = car ? "MULTIMODAL" : allowed.length ? "TRANSIT" : "WALK";
        const transitPreferences = {allowedTravelModes: allowed};

        async function solve(departure) {
            if (id !== state.request) return null;
            const today = new Date();
            const actual = inGame ? new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
                + departure * 60000 : departure * 60000;
            const request = {origin: points[0], destination: points.at(-1), intermediates: points.slice(1, -1),
                travelMode, transitPreferences,
                departureTime: timetableTime(actual), routeModifiers: {
                    avoidFerries: !ferry, allowBoat: boat, allowBicycle: bicycle, allowHelicopter: helicopter, allowPlane: plane},
                ...(inGame ? {gameClock: {date: schedule.date, minute: departure}} : {})};
            return computeRoutes(request, id).catch(error => {
                if (error.message === "no route") return null;
                throw error;
            });
        }

        try {
            const departure = Math.max(earliest, schedule.value ?? earliest);
            const choice = schedule.mode === "arrive"
                ? await routeByDeadline(solve, schedule.value ?? schedule.arrivalBase, earliest, schedule.estimate, inGame || bus || train)
                : {departure, route: await solve(departure)};
            if (id !== state.request) return;
            if (!choice?.route) {
                invalidateRoute();
                elements.routeStatus.textContent = schedule.mode === "arrive"
                    ? "No route found by that time." : "No route found for the selected travel modes.";
                return;
            }
            const arrival = routeArrival(choice.route, choice.departure);
            schedule.estimate = arrival - choice.departure;
            if (schedule.mode === "depart") {
                schedule.value = choice.departure;
                schedule.arrivalBase = nextQuarter(arrival);
            }
            showRoute({...itineraryFromRoute(choice.route), departure: choice.departure * 60000});
            elements.routeSchedule.hidden = false;
            updateScheduleOptions();
        } catch (error) {
            if (id !== state.request) return;
            invalidateRoute();
            elements.routeStatus.textContent = "No route found for the selected travel modes.";
            console.warn("Could not calculate route", error);
        }
    }

    function transitStyle(mode, serviceName) {
        const name = mode === "ferry" ? "Dalton Island Ferry" : serviceName === "AMLOCO" ? "AmLoco" : serviceName;
        const busNumber = mode === "bus" ? name.split(" ", 1)[0] : "";
        const operator = ["Hamlet Local Services", "Capri Trolley"].find(line => name.startsWith(line + " "));
        const key = operator || (Object.hasOwn(state.transitColors, name) ? name : busNumber);
        const colors = Object.hasOwn(state.transitColors, key) ? state.transitColors[key] : null;
        return {
            badge: colors ? key : name,
            suffix: colors && key !== name ? name.slice(key.length) : "",
            colors,
        };
    }

    function routeSegmentColor(step) {
        if (step.aviation) return "#ffffff";
        return ROUTE_MODE_COLORS[step.mode] || step.serviceStyle?.colors?.background;
    }

    function routeColorRgba(hex) {
        return [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255).concat(1);
    }

    function itineraryBadge(label) {
        const badge = document.createElement("strong");
        badge.className = "transit-badge";
        badge.textContent = label;
        return badge;
    }

    function appendHelicopterTerminal(step, takeoff) {
        const point = takeoff ? step.points[0] : step.points.at(-1);
        const row = document.createElement("button");
        row.type = "button";
        row.className = "itinerary-line itinerary-flight-terminal";
        row.style.setProperty("--segment-color", routeSegmentColor(step));
        const text = document.createDocumentFragment();
        text.append(takeoff ? "Take off from " : "Land at ",
            itineraryBadge(gtageolib.encodePlusCode(point[0], point[1])));
        row.append(itineraryCells(text, null));
        row.addEventListener("click", event => selectItinerary(row, point, null, event));
        elements.itinerary.appendChild(row);
    }

    function setTimelineColor(row, step) {
        if (!step) return;
        const color = step.mode === "wait" ? ROUTE_MODE_COLORS.walk : routeSegmentColor(step);
        if (color) row.style.setProperty("--segment-color", color);
    }

    function renderItinerary() {
        elements.itinerary.replaceChildren();
        elements.routeStatus.textContent = "";
        if (!state.route) return;
        const originPlace = state.routePlaces[0];
        const currentIndex = (place, index) => state.waypoints[index]?.id === place.id
            ? index : state.waypoints.findIndex(waypoint => waypoint?.id === place.id);
        const originIndex = currentIndex(originPlace, 0);
        const origin = document.createElement("button");
        origin.type = "button";
        origin.className = "itinerary-line itinerary-endpoint itinerary-terminal";
        origin.classList.toggle("has-place-icon", Boolean(iconMarkerFor(originPlace)));
        setTimelineColor(origin, state.route.steps.at(0));
        origin.classList.toggle("selected", state.selectedWaypoint === originIndex);
        origin.append(itineraryCells(displayPlace(originPlace), 0));
        origin.dataset.waypoint = originIndex;
        origin.addEventListener("click", event => selectItinerary(
            origin, originPlace.point, originIndex >= 0 ? originIndex : null, event
        ));
        elements.itinerary.appendChild(origin);
        function appendViaStops(after) {
            for (const stop of state.route.stops || []) {
                if (stop.after !== after) continue;
                const viaPlace = state.routePlaces[stop.waypoint];
                const viaIndex = currentIndex(viaPlace, stop.waypoint);
                const via = document.createElement("button");
                via.type = "button";
                via.className = "itinerary-line itinerary-endpoint";
                setTimelineColor(via, state.route.steps.at(after));
                via.classList.toggle("selected", state.selectedWaypoint === viaIndex);
                via.dataset.waypoint = viaIndex;
                via.append(itineraryCells(displayPlace(viaPlace), stop.time));
                via.addEventListener("click", event => selectItinerary(
                    via, viaPlace.point, viaIndex >= 0 ? viaIndex : null, event
                ));
                elements.itinerary.appendChild(via);
            }
        }
        appendViaStops(0);
        for (const [stepIndex, step] of state.route.steps.entries()) {
            const helicopter = step.mode === "helicopter" && step.aviation;
            if (helicopter) appendHelicopterTerminal(step, true);
            const item = document.createElement("button");
            item.type = "button";
            item.className = "itinerary-line itinerary-step";
            item.classList.toggle("selected", stepIndex === state.selectedStep);
            setTimelineColor(item, step);
            const text = document.createDocumentFragment();
            const duration = formatDuration(step.displaySeconds ?? step.seconds);
            const details = step.mode === "wait" ? duration : `${formatDistance(step.meters)}, ${duration}`;
            if (step.mode === "wait") {
                text.append(`Wait for the ${step.service} (${details})`);
            } else if (step.transit) {
                const {badge, suffix, colors} = step.serviceStyle;
                const line = itineraryBadge(badge);
                if (colors) {
                    line.style.setProperty("--transit-text", colors.text);
                } else {
                    line.classList.remove("transit-badge");
                }
                const stops = step.stops ? `${formatUnit(step.stops, "stop")}, ` : "";
                const destination = step.destination ? ` to ${step.destination}` : "";
                text.append("Take the ", line, `${suffix}${destination} (${stops}${details})`);
            } else if (step.aviation) {
                const {action, runway, heading, departurePoint, arrivalPoint, detour} = step.aviation;
                if (action === "takeoff" || action === "land") {
                    const takeoff = action === "takeoff";
                    item.classList.add("itinerary-flight-terminal");
                    text.append(`${takeoff ? "Take off from" : "Land on"} Runway ${runway} at `,
                        itineraryBadge(takeoff ? departurePoint : arrivalPoint));
                } else {
                    const course = heading ?? Math.round(bearingDegrees(step.points[0], step.points.at(detour ? 1 : -1))) % 360;
                    text.append(`Fly heading ${String(course).padStart(3, "0")}°`);
                }
                text.append(` (${details})`);
            } else {
                const action = {drive: "Drive", swim: "Swim", boat: "Navigate", bicycle: "Cycle"}[step.mode] || "Walk";
                const street = step.name ? ` ${step.mode === "walk" ? "along" : "on"} ${step.name}` : "";
                text.append(`${action} ${step.direction}${street} (${details})`);
            }
            item.append(itineraryCells(text, step.transit || step.mode === "wait" ? step.start : null,
                step.transit ? step.end : null));
            item.addEventListener("click", event => {
                const selected = selectItinerary(item, null, null, event);
                if (selected) fitPoints(step.points, step.mode === "wait" ? 7 : 5);
            });
            item.dataset.step = stepIndex;
            elements.itinerary.appendChild(item);
            if (helicopter) appendHelicopterTerminal(step, false);
            appendViaStops(stepIndex + 1);
        }
        const destinationPlace = state.routePlaces.at(-1);
        const destinationIndex = currentIndex(destinationPlace, state.routePlaces.length - 1);
        const destination = document.createElement("button");
        destination.type = "button";
        destination.className = "itinerary-line itinerary-endpoint itinerary-terminal";
        destination.classList.toggle("has-place-icon", Boolean(iconMarkerFor(destinationPlace)));
        setTimelineColor(destination, state.route.steps.at(-1));
        destination.classList.toggle("selected", state.selectedWaypoint === destinationIndex);
        destination.dataset.waypoint = destinationIndex;
        destination.append(itineraryCells(displayPlace(destinationPlace), state.route.seconds));
        destination.addEventListener("click", event => selectItinerary(
            destination, destinationPlace.point, destinationIndex >= 0 ? destinationIndex : null, event
        ));
        elements.itinerary.appendChild(destination);
        elements.routeStatus.textContent = `Total: ${formatDistance(state.route.meters)}, ${formatDuration(state.route.displaySeconds ?? state.route.seconds)}`;
    }

    function itineraryCells(label, elapsed, arrival = null) {
        const time = document.createElement("span");
        time.className = "itinerary-time";
        if (Number.isFinite(elapsed)) time.textContent = formatClock(elapsed);
        if (Number.isFinite(arrival) && formatClock(arrival) !== time.textContent) {
            const end = document.createElement("small");
            end.textContent = formatClock(arrival);
            time.append(end);
        }
        const rail = document.createElement("span");
        rail.className = "itinerary-rail";
        rail.setAttribute("aria-hidden", "true");
        const text = document.createElement("span");
        text.className = "itinerary-text";
        text.append(label);
        const fragment = document.createDocumentFragment();
        fragment.append(time, rail, text);
        return fragment;
    }

    function selectItinerary(element, point = null, waypointIndex = null, event = null) {
        const deselect = Boolean(event?.metaKey && element.classList.contains("selected"));
        elements.itinerary.querySelectorAll(".selected").forEach(item => item.classList.remove("selected"));
        if (!deselect) element.classList.add("selected");
        state.selectedStep = !deselect && element.dataset.step !== undefined ? Number(element.dataset.step) : null;
        elements.routeSegments.querySelectorAll("path").forEach(path => {
            path.classList.toggle("selected", Number(path.dataset.step) === state.selectedStep);
        });
        updateMarkers(deselect ? null : waypointIndex);
        renderRouteOverlay();
        if (!deselect && point) centerOn(point);
        return !deselect;
    }

    function selectMapItinerary(item, waypointIndex, event) {
        const selected = selectItinerary(item, null, waypointIndex, event);
        if (selected && !state.preferencesOpen && !elements.directions.hidden) {
            item.scrollIntoView({block: "nearest", inline: "nearest"});
        }
    }

    function selectWaypoint(index, event = null) {
        state.activeWaypoint = index;
        const item = elements.itinerary.querySelector(`[data-waypoint="${index}"]`);
        if (item) selectMapItinerary(item, index, event);
        else updateMarkers(event?.metaKey && state.selectedWaypoint === index ? null : index);
    }

    function visibleMapViewport() {
        const panel = document.getElementById("panel").getBoundingClientRect();
        const mobile = matchMedia("(max-width: 700px)").matches;
        const left = mobile ? 0 : panel.right;
        return {
            left,
            width: Math.max(1, innerWidth - left),
            height: Math.max(1, mobile ? panel.top : innerHeight),
        };
    }

    function getProjectionOffset() {
        const {left, width, height} = visibleMapViewport();
        return [(2 * left + width) / innerWidth - 1, 1 - height / innerHeight];
    }

    function positionOnMap([x, y], zoom, viewport = visibleMapViewport()) {
        if (state.dimension === "2d") {
            const metersPerPixel = MAP_METERS / (1024 * 2 ** zoom);
            x -= (viewport.left + (viewport.width - innerWidth) / 2) * metersPerPixel;
            y += (viewport.height - innerHeight) / 2 * metersPerPixel;
        }
        state.map.set({x, y, z: zoom});
    }

    function positionOnSearchResult(place) {
        const bounds = administrativeBounds(place);
        if (!bounds) return positionOnMap(place.point, 4);
        const [west, south, east, north] = bounds;
        fitPoints([[west, south], [east, north]], MAX_MAP_ZOOM, 128);
    }

    function centerOn(point, minimumZoom = 0) {
        positionOnMap(point, Math.max(state.map.get().z, minimumZoom));
    }

    function showRoute(route) {
        const boardingPoint = selectedBoardingPoint();
        state.route = route;
        state.routePlaces = state.pendingRoutePlaces;
        state.selectedStep = null;
        if (boardingPoint && state.dimension === "3d") updateMarkers();
        renderItinerary();
        renderRouteOverlay();
        if (!state.waypoints.some(place => place?.fromMap)) fitPoints(state.route.points, 5);
    }

    // Route presentation ------------------------------------------------------------------------

    function screenPoint(point) {
        const mapState = state.map.get();
        const metersPerPixel = MAP_METERS / (1024 * 2 ** mapState.z);
        return [innerWidth / 2 + (point[0] - mapState.x) / metersPerPixel,
            innerHeight / 2 - (point[1] - mapState.y) / metersPerPixel];
    }

    function fitPoints(points, maximumZoom = 5, padding) {
        if (!points?.length) return;
        const viewport = visibleMapViewport();
        const availablePixels = size => padding === undefined ? size * 0.9 : size - 2 * Math.min(padding, size / 4);
        const widthPixels = availablePixels(viewport.width);
        const heightPixels = availablePixels(viewport.height);
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const point of points) {
            minX = Math.min(minX, point[0]); maxX = Math.max(maxX, point[0]);
            minY = Math.min(minY, point[1]); maxY = Math.max(maxY, point[1]);
        }
        const minimumMetersPerPixel = MAP_METERS / (1024 * 2 ** maximumZoom);
        const metersPerPixel = Math.max((maxX - minX) / widthPixels, (maxY - minY) / heightPixels, minimumMetersPerPixel);
        const zoom = Math.max(0, Math.min(maximumZoom, Math.log2(MAP_METERS / (1024 * metersPerPixel))));
        positionOnMap([(minX + maxX) / 2, (minY + maxY) / 2], zoom, viewport);
    }

    function renderRouteOverlay() {
        state.redrawRestrictedAirspace?.();
        const visible = state.dimension === "2d" && state.route?.points.length;
        elements.routeOverlay.hidden = !visible;
        elements.routeOverlay.style.display = visible ? "" : "none";
        if (!visible) {
            elements.routeSegments.replaceChildren();
            elements.routeDots.replaceChildren();
        }
        if (state.syncedRoute !== state.route || state.syncedSelectedStep !== state.selectedStep
            || state.syncedDimension !== state.dimension) {
            state.syncedRoute = state.route;
            state.syncedSelectedStep = state.selectedStep;
            state.syncedDimension = state.dimension;
            state.map.set({paths: state.dimension === "3d" && state.route
                ? state.route.steps.flatMap((step, stepIndex) => step.mode === "wait" ? [] : [{
                    points: step.points,
                    width: 10,
                    color: stepIndex === state.selectedStep ? [0, 0.5, 1, 0.95]
                        : routeColorRgba(routeSegmentColor(step) || ACCENT_COLOR),
                }]) : []});
        }
        if (!visible) return;
        elements.routeOverlay.setAttribute("viewBox", `0 0 ${innerWidth} ${innerHeight}`);
        elements.routeSegments.replaceChildren(...state.route.steps.flatMap((step, stepIndex) => {
            if (step.mode === "wait") return [];
            const path = document.createElementNS(NS, "path");
            let pointerStart = null;
            path.dataset.step = stepIndex;
            const color = routeSegmentColor(step);
            if (color) path.style.setProperty("--segment-color", color);
            path.classList.toggle("selected", stepIndex === state.selectedStep);
            path.setAttribute("d", step.points.map((point, pointIndex) => {
                const [x, y] = screenPoint(point);
                return `${pointIndex ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
            }).join(" "));
            const title = document.createElementNS(NS, "title");
            title.textContent = elements.itinerary.querySelector(`[data-step="${stepIndex}"] .itinerary-text`)?.textContent || "Route segment";
            path.appendChild(title);
            path.addEventListener("pointerdown", event => { pointerStart = [event.clientX, event.clientY]; });
            path.addEventListener("click", event => {
                event.stopPropagation();
                const moved = !pointerStart || Math.hypot(event.clientX - pointerStart[0], event.clientY - pointerStart[1]) > 5;
                pointerStart = null;
                if (moved) return;
                const item = elements.itinerary.querySelector(`[data-step="${stepIndex}"]`);
                if (item) selectMapItinerary(item, null, event);
            });
            return path;
        }));
        const boardingPoint = selectedBoardingPoint();
        const waypointPositions = state.markerPlaces.filter(record => !iconMarkerFor(record.place))
            .map(record => screenPoint(record.place.point));
        function canShowRouteDot(point, [x, y]) {
            // Reserve room for the waypoint circle, the smaller dot, and their outlines.
            return !pointHasPlaceIcon(point)
                && !waypointPositions.some(([wx, wy]) => Math.hypot(wx - x, wy - y) < 16);
        }
        const transitStops = state.route.steps.flatMap(step =>
            (step.stopPoints || []).flatMap(point => {
                const position = screenPoint(point);
                if (!canShowRouteDot(point, position)) return [];
                const [x, y] = position;
                const circle = document.createElementNS(NS, "circle");
                circle.classList.add("transit-stop");
                const color = step.serviceStyle?.colors?.background;
                if (color) circle.style.setProperty("--segment-color", color);
                circle.setAttribute("cx", x);
                circle.setAttribute("cy", y);
                circle.setAttribute("r", 5);
                return circle;
            }));
        // each dot once
        const shown = [];
        const dots = state.route.dots.filter(function(point) {
            const [x, y] = screenPoint(point);
            if (!canShowRouteDot(point, [x, y])
                || shown.some(([sx, sy]) => Math.hypot(sx - x, sy - y) < 1)) return false;
            shown.push([x, y]);
            return true;
        });
        elements.routeDots.replaceChildren(...transitStops, ...dots.map(point => {
            const [x, y] = screenPoint(point);
            const circle = document.createElementNS(NS, "circle");
            circle.setAttribute("cx", x);
            circle.setAttribute("cy", y);
            circle.classList.toggle("selected", Boolean(boardingPoint)
                && Math.hypot(boardingPoint[0] - point[0], boardingPoint[1] - point[1]) < 0.01);
            circle.setAttribute("r", 5);
            return circle;
        }));
    }

    // Coordinates and lifecycle ----------------------------------------------------------------

    let hoverTimer = null;
    let panelClock = null;
    function clearHoverInfo() {
        elements.coordinateLine.textContent = "";
        elements.locationLine.textContent = "";
    }

    function renderHoverInfo() {
        if (!elements.notice.hidden) return;
        elements.coordinateLine.classList.toggle("panel-note", state.pointerInPanel);
        if (state.pointerInPanel) {
            let note = "";
            if (state.preferencesOpen) {
                note = "In-game durations account for quantized seasonal progression, heliocromatic time dilation, and solar time zones.";
            } else {
                const departure = new Date(state.route?.departure ?? Date.now());
                const day = departure.toLocaleDateString("en-US", {weekday: "short"});
                const time = departure.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit", hour12: true})
                    .replace(/\s+/g, "\u00a0");
                note = state.preferences.duration === "in-game" ? "Public transit uses the selected in-game date and time"
                    : `Public transit uses local time (${day},\u00a0${time})`;
            }
            if (elements.coordinateLine.textContent !== note) elements.coordinateLine.textContent = note;
            elements.locationLine.textContent = "";
            return;
        }
        if (!state.hover?.plusCode) {
            clearHoverInfo();
            return;
        }
        const top = state.geo.geocode({location: [state.hover.x, state.hover.y]}).results[0];
        const coordinates = [state.hover.x, state.hover.y, Math.max(0, state.hover.z)]
            .map(value => Number.isFinite(value) ? value.toFixed(1) : "?").join(", ");
        elements.coordinateLine.textContent = `${coordinates}\u00a0\u00a0\u00a0${state.hover.plusCode}`;
        // the full address, without the plus code (already on the line above)
        const address = top ? top.formatted_address : "";
        const plusCode = state.hover.plusCode + ", ";
        elements.locationLine.textContent = address.startsWith(plusCode) ? address.slice(plusCode.length) : address;
    }

    function scheduleHoverRender() {
        if (hoverTimer !== null) return;
        hoverTimer = setTimeout(() => {
            hoverTimer = null;
            renderHoverInfo();
        }, 100);
    }

    function renderPreferences() {
        document.querySelectorAll(".segmented").forEach(control => {
            const name = control.dataset.preference;
            const value = name === "grid" ? gridVisibility() : state.preferences[name];
            control.querySelectorAll("button").forEach(button => {
                const selected = button.dataset.value === value;
                button.classList.toggle("selected", selected);
                button.setAttribute("aria-pressed", String(selected));
            });
        });
        transportButtons.forEach(button => {
            const selected = state.preferences[button.dataset.preference];
            button.classList.toggle("selected", selected);
            button.setAttribute("aria-pressed", String(selected));
        });
        document.querySelectorAll("[data-shortcut-map]").forEach(row => {
            row.hidden = row.dataset.shortcutMap !== state.preferences.view;
        });
        elements.preferences.hidden = !state.preferencesOpen;
        setButtonIcon(elements.preferencesButton, state.preferencesOpen ? "Close" : "Settings");
        elements.preferencesButton.setAttribute("aria-label", state.preferencesOpen ? "Close settings" : "Settings");
        elements.directions.hidden = state.preferencesOpen || !state.routing;
        elements.selectionCard.hidden = state.preferencesOpen || !state.selected || state.routing;
        updateCategorySelection();
        if (state.pointerInPanel) renderHoverInfo();
    }

    function savePreferences(changes) {
        try {
            const saved = changes && JSON.parse(localStorage.getItem("leonidaPreferences") || "{}");
            const preferences = {...state.preferences, ...saved, ...changes};
            localStorage.setItem("leonidaPreferences", JSON.stringify(preferences));
        } catch (_error) {}
    }

    function setPreference(name, value) {
        if (name === "style" && !Object.hasOwn(STYLE_OPTIONS, value)) value = "Terrain";
        if (name === "grid") state.gridPreview = false;
        state.preferences[name] = value;
        savePreferences();
        if (name === "view") {
            state.dimension = value;
            state.map.set({dimension: value});
            renderCategoryMarkers();
            updateMarkers();
        } else if (name === "style") {
            state.map.set({tileSet: STYLE_OPTIONS[value]});
            elements.selectionImage.refreshMapPreview?.();
            for (const slot of elements.routeImages.children) slot.refreshMapPreview();
        } else if (name === "grid" || name === "timeZones") {
            state.redrawGrid?.();
        } else if (name === "buildingVisibility") {
            state.map.set({showBuildings: value === "on"});
        }
        renderPreferences();
        if (name === "duration" && state.routing) {
            state.schedule.departureBase = null;
            state.schedule.value = null;
            invalidateRoute();
            requestRoute();
            return;
        }
        if (["car", "bicycle", "bus", "train", "ferry", "boat", "helicopter", "plane"].includes(name)) {
            invalidateRoute();
            if (state.routing) requestRoute();
            return;
        }
        renderItinerary();
        renderRouteOverlay();
    }

    function showStartupFailure(error) {
        console.error("Leonida startup failed", error);
        elements.notice.textContent = state.geoReady ? "MAP UNAVAILABLE" : "GEODATA UNAVAILABLE";
    }

    function finishLoading() {
        if (!state.map || !state.geoReady || elements.notice.hidden) return;
        bindEvents();
        renderPreferences();
        elements.notice.hidden = true;
        elements.panelHeader.inert = false;
        elements.panelContent.inert = false;
    }

    function bindEvents() {
        const panel = document.getElementById("panel");
        panel.addEventListener("mouseenter", () => {
            if (matchMedia("(hover: hover)").matches) {
                state.pointerInPanel = true;
                renderHoverInfo();
                panelClock = setInterval(() => {
                    if (!state.preferencesOpen) renderHoverInfo();
                }, 1000);
            }
        });
        panel.addEventListener("mouseleave", () => {
            if (!state.pointerInPanel) return;
            state.pointerInPanel = false;
            clearInterval(panelClock);
            clearHoverInfo();
        });
        bindSuggestions(elements.searchInput, elements.searchResults);
        elements.searchInput.addEventListener("input", renderMainSearch);
        elements.searchClearButton.addEventListener("click", clearPlaceAndFocus);
        window.addEventListener("resize", fitPhotoViewer);
        elements.alternatePhotoButton.addEventListener("click", togglePhoto);
        elements.alternatePhotoButton.addEventListener("keydown", function(event) {
            if (event.key === " ") event.preventDefault();
        });
        elements.closePhotoButton.addEventListener("click", () => closePhoto(true));
        elements.previousPhotoButton.addEventListener("click", () => cyclePhoto(-1));
        elements.nextPhotoButton.addEventListener("click", () => cyclePhoto(1));
        elements.photoViewer.addEventListener("cancel", event => {
            event.preventDefault();
            closePhoto(true);
        });
        window.addEventListener("keydown", function(event) {
            if (!elements.photoViewer.open || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
            const arrow = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key);
            const editable = event.target.matches?.("input, textarea, select, [contenteditable='true']");
            if (editable) return;
            if (!arrow && event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            if (event.key === "Escape") closePhoto(true);
            else if (event.key === "ArrowUp" || event.key === "ArrowDown") togglePhoto();
            else cyclePhoto(event.key === "ArrowLeft" ? -1 : 1);
        }, {capture: true});
        elements.directionsButton.addEventListener("click", () => beginDirections());
        elements.routeTimeMode.addEventListener("change", () => {
            state.schedule.mode = elements.routeTimeMode.value;
            state.schedule.value = null;
            updateScheduleOptions();
            state.schedule.value = Number(elements.routeTime.value);
            requestRoute();
        });
        elements.routeDate.addEventListener("change", () => {
            state.schedule.date = elements.routeDate.value;
            state.schedule.departureBase = null;
            state.schedule.value = null;
            requestRoute();
        });
        elements.routeTime.addEventListener("change", () => {
            state.schedule.value = Number(elements.routeTime.value);
            requestRoute();
        });
        elements.addStopButton.addEventListener("click", addStop);
        elements.clearButton.addEventListener("click", closeDirections);
        elements.reverseButton.addEventListener("click", reverseDirections);
        elements.preferencesButton.addEventListener("click", () => {
            state.preferencesOpen = !state.preferencesOpen;
            renderPreferences();
        });
        document.querySelectorAll(".segmented button").forEach(button => button.addEventListener("click", () => {
            setPreference(button.parentElement.dataset.preference, button.dataset.value);
        }));
        transportButtons.forEach(button => button.addEventListener("click", () => {
            const name = button.dataset.preference;
            setPreference(name, !state.preferences[name]);
        }));
        window.addEventListener("resize", renderRouteOverlay);
        window.addEventListener("resize", scheduleCategoryMarkers);
        document.addEventListener("click", event => {
            if (!event.target.closest(".search-result") && !event.target.matches("input[type='search']")) {
                hideSearchResults();
            }
        });
        window.addEventListener("keydown", event => {
            if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
            const editable = event.target.matches?.("input, textarea, select, [contenteditable='true']");
            if (event.key === "Escape" && editable) {
                const results = document.getElementById(event.target.getAttribute("aria-controls"));
                if (results && !results.hidden) {
                    event.preventDefault();
                    closeSuggestions(event.target, results);
                    return;
                }
            }
            if (elements.photoViewer.open) return;
            if (event.key === "Escape") {
                if (state.preferencesOpen) {
                    event.preventDefault();
                    state.preferencesOpen = false;
                    renderPreferences();
                    return;
                }
                if (state.routing) {
                    event.preventDefault();
                    closeDirections();
                    return;
                }
                if (state.selected) {
                    event.preventDefault();
                    clearPlaceAndFocus();
                    return;
                }
            }
            if (editable) return;
            const key = event.key.toLowerCase();
            if (key === "f" && !state.routing) {
                event.preventDefault();
                if (state.preferencesOpen) {
                    state.preferencesOpen = false;
                    renderPreferences();
                }
                elements.searchInput.focus();
            } else if (key === "d" && state.selected && !state.routing) {
                event.preventDefault();
                beginDirections(null);
                window.addEventListener("keyup", () => focusWaypoint(1), {capture: true, once: true});
            } else if (key === "r" && state.routing && !elements.reverseButton.disabled) {
                event.preventDefault();
                reverseDirections();
            } else if (event.key === ",") {
                event.preventDefault();
                state.preferencesOpen = !state.preferencesOpen;
                renderPreferences();
            }
        }, true);
    }

    async function initialize() {
        try {
            try {
                const saved = JSON.parse(localStorage.getItem("leonidaPreferences") || "{}") || {};
                Object.assign(state.preferences, saved);
                for (const [key, value] of Object.entries(DEFAULT_VIEW)) {
                    if (!Number.isFinite(state.preferences[key])) state.preferences[key] = value;
                }
                if (state.preferences.z < 0 || state.preferences.z > MAX_MAP_ZOOM) state.preferences.z = DEFAULT_VIEW.z;
                state.preferences.train = saved.train === true || saved.metro === true;
                delete state.preferences.metro;
            } catch (_error) {}
            if (!["wireframes", "buildings", "_all_buildings"].includes(state.preferences.buildings)) {
                state.preferences.buildings = "wireframes";
            }
            // "map" (2D / 3D) is now "view": the old key is dropped, a missing view is 2D
            delete state.preferences.map;
            if (!["2d", "3d"].includes(state.preferences.view)) state.preferences.view = "2d";
            // The old display switch persisted "on" by default without controlling the renderer.
            delete state.preferences.showBuildings;
            if (!["off", "on"].includes(state.preferences.buildingVisibility)) state.preferences.buildingVisibility = "off";
            if (!["off", "on"].includes(state.preferences.grid)) state.preferences.grid = "off";
            if (!["off", "on"].includes(state.preferences.timeZones)) state.preferences.timeZones = "off";
            savePreferences();
            if (!Object.hasOwn(STYLE_OPTIONS, state.preferences.style)) {
                state.preferences.style = "Terrain";
                savePreferences({style: "Terrain"});
            }
            if (state.preferences.distance === "kilometers") {
                state.preferences.distance = "meters";
                savePreferences();
            }
            await new Promise(function(resolve, reject) {
                const script = document.createElement("script");
                script.src = GEOLIB + "js/gtageolib.js";
                script.onload = resolve;
                script.onerror = () => reject(new Error("Could not load " + script.src));
                document.head.appendChild(script);
            });
            const transitColors = fetch("data/transit_colors.json?v=6").then(response => {
                if (!response.ok) throw new Error(`Transit colors: HTTP ${response.status}`);
                return response.json();
            }).catch(error => {
                console.warn("Could not load transit colors", error);
                return {};
            });
            [state.geo, state.transitColors] = await Promise.all([
                gtageolib.load(GEOLIB + "data/", {icons: ICONS, gameClock: true}), transitColors,
            ]);
            for (const day of state.geo.gameClock?.days || []) elements.routeDate.add(new Option(day.name, day.id));
            state.geoReady = true;
            initializeMap();
            finishLoading();
        } catch (error) {
            showStartupFailure(error);
        }
    }

    initialize();
})();
