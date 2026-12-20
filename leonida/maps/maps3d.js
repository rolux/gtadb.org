var gtadb = window.gtadb || {};
window.gtadb = gtadb;

const map3d6TileRoot = ["127.0.0.1", "localhost"].includes(location.hostname)
    ? "/tiles"
    : "https://maps.gtadb.org/tiles";
const map3d6MapSize = 32768;
const map3d6MapZero = 16384;
const map3d6Heights = {
    4: {
        width: 540,
        height: 360,
        scale: 0.1,
        zero: [240, 239],
        metersPerValue: 0.006572453230379785,
        elevationOffset: -41.10032245323038,
    },
    5: {
        width: 930,
        height: 1300,
        scale: 0.1,
        zero: [410, 839],
        metersPerValue: 0.019189090736326995,
        elevationOffset: -462.2172786903457,
    },
    6: {
        width: 1485,
        height: 1997,
        scale: 0.1,
        zero: [1075, 1075],
        metersPerValue: 0.010814713959581938,
        elevationOffset: -303.1033271360121,
    },
};
const map3d6Textures = {
    4: {
        "original": {
            background: [93, 124, 141],
        },
        "elevation": {
            background: [255, 234, 215],
        },
    },
    5: {
        "hybrid": {
            background: [10, 30, 54],
        },
        "roadmap": {
            background: [24, 97, 173],
        },
        "radar": {
            background: [56, 73, 80],
        },
        "satellite": {
            background: [13, 43, 79],
        },
        "terrain": {
            background: [78, 177, 208],
        },
    },
    6: {
        "cyber,1": {
            background: [78, 167, 196],
        },
        "yanis,18": {
            background: [44, 103, 164],
        },
        "day": {
            background: [47, 144, 176],
        },
        "satellite,1": {
            background: [5, 28, 34],
        },
        "gtadb,1": {
            background: [44, 104, 164],
        },
    },
};

const map3d6TileSetRanges = {
    "original": {0: [[1, 1], [2, 2]], 1: [[3, 3], [4, 4]], 2: [[6, 6], [9, 8]], 3: [[13, 13], [18, 17]], 4: [[27, 27], [37, 34]], 5: [[54, 54], [75, 68]]},
    "elevation": {0: [[1, 1], [2, 2]], 1: [[3, 3], [4, 4]], 2: [[6, 6], [9, 8]], 3: [[13, 13], [18, 17]], 4: [[27, 27], [37, 34]], 5: [[54, 54], [75, 68]]},
    "satellite": {0: [[1, 0], [2, 2]], 1: [[2, 1], [5, 5]], 2: [[5, 3], [10, 10]], 3: [[11, 7], [20, 20]], 4: [[23, 15], [41, 41]], 5: [[47, 31], [83, 83]], 6: [[95, 62], [166, 167]]},
    "hybrid": {0: [[1, 0], [2, 2]], 1: [[2, 1], [5, 4]], 2: [[5, 3], [11, 9]], 3: [[10, 7], [22, 19]], 4: [[20, 15], [45, 39]], 5: [[41, 31], [90, 79]]},
    "terrain": {0: [[1, 0], [2, 2]], 1: [[2, 1], [5, 5]], 2: [[5, 3], [10, 10]], 3: [[11, 7], [20, 20]], 4: [[23, 15], [41, 41]], 5: [[47, 31], [83, 83]], 6: [[95, 62], [166, 167]]},
    "roadmap": {0: [[1, 0], [2, 2]], 1: [[2, 1], [5, 4]], 2: [[5, 3], [11, 9]], 3: [[10, 7], [22, 19]], 4: [[20, 15], [45, 39]], 5: [[41, 31], [90, 79]]},
    "radar": {0: [[1, 0], [2, 2]], 1: [[2, 1], [5, 5]], 2: [[5, 3], [10, 10]], 3: [[11, 7], [20, 20]], 4: [[23, 15], [41, 41]], 5: [[47, 31], [83, 83]], 6: [[95, 62], [166, 167]]},
    "cyber,1": {0: [[0, 0], [2, 3]], 1: [[1, 1], [4, 6]], 2: [[2, 3], [9, 12]], 3: [[5, 6], [19, 24]], 4: [[11, 13], [39, 48]], 5: [[22, 26], [79, 97]]},
    "yanis,18": {0: [[0, 0], [3, 3]], 1: [[1, 1], [6, 6]], 2: [[2, 2], [12, 12]], 3: [[5, 5], [25, 24]], 4: [[10, 10], [51, 49]], 5: [[21, 21], [103, 99]]},
    "day": {0: [[0, 0], [2, 3]], 1: [[1, 1], [5, 6]], 2: [[2, 2], [10, 12]], 3: [[4, 4], [20, 25]], 4: [[8, 8], [41, 51]], 5: [[17, 17], [83, 103]], 6: [[34, 34], [167, 206]]},
    "satellite,1": {0: [[0, 0], [2, 3]], 1: [[1, 1], [4, 6]], 2: [[2, 2], [9, 12]], 3: [[5, 5], [19, 24]], 4: [[11, 11], [39, 49]], 5: [[22, 22], [79, 99]], 6: [[44, 44], [159, 199]], 7: [[88, 88], [319, 399]]},
    "gtadb,1": {0: [[0, 0], [2, 3]], 1: [[1, 1], [5, 6]], 2: [[2, 2], [10, 12]], 3: [[5, 5], [20, 25]], 4: [[11, 11], [40, 50]], 5: [[22, 22], [80, 100]], 6: [[44, 44], [160, 200]]},
};

const map3d6TileSetMaxZ = Object.fromEntries(
    Object.entries(map3d6TileSetRanges).map(function([tileSet, ranges]) {
        return [tileSet, Math.max(...Object.keys(ranges).map(Number))];
    })
);

function map3d6TextureDefinition(v, tileSet) {
    return map3d6Textures[v] && map3d6Textures[v][tileSet];
}

gtadb.Map3D = function(options) {

    if (!(this instanceof gtadb.Map3D)) {
        return new gtadb.Map3D(options);
    }

    let that = this;
    let self = {
        ambient: 0.50,
        clickMoveTolerance: 5,
        currentLandmarks: null,
        distance: 17000,
        focused: false,
        getElevation: null,
        height: null,
        landmarks: [],
        maxPitch: 1.5,
        maxCachedTiles: 448,
        maxTilesPerLayer: 192,
        maxX: 4000,
        maxY: 12000,
        maxZ: 9,
        minNavigationEyeY: 10,
        minPitch: -1.05,
        minX: -16000,
        minY: -8000,
        minZ: 0,
        parentElement: document.body,
        paths: [],
        selected: null,
        specular: 0.10,
        texture: null,
        tileRoot: map3d6TileRoot,
        tileSet: "day",
        v: 6,
        vfov: 45,
        x: -4000,
        y: 2000,
        yaw: -0.72,
        pitch: 0.92,
        z: 1,
    };

    Object.assign(self, options || {});
    const initialHeight = self.height || map3d6Heights[self.v] || map3d6Heights[6];
    self.height = {...initialHeight, zero: [...initialHeight.zero]};
    self.currentLandmarks = self.currentLandmarks || self.landmarks.slice();
    self.l = self.selected;
    self.target = [self.x, 0, -self.y];
    self.distance = distanceFromZ(self.z);
    self.visible = false;
    self.loaded = false;
    self.loadingPromise = null;
    self.renderPending = false;
    self.heightPixels = null;
    self.heightTexture = null;
    self.backgroundTexture = null;
    self.surfaceDefinition = null;
    self.tiles = new Map();
    self.tileGeneration = 0;
    self.renderFrame = 0;
    self.keys = {};
    self.keyboardFrame = null;
    self.keyboardTimestamp = null;
    self.mousemoveFrame = null;
    self.mousePosition = null;
    self.wheelEndTimer = null;
    self.visibleMarkers = [];
    self.loadRevision = 0;

    const height = self.height;
    function updateHeightBounds() {
        height.minX = -height.zero[0] / height.scale;
        height.maxX = (height.width - height.zero[0]) / height.scale;
        height.minY = (height.zero[1] - height.height) / height.scale;
        height.maxY = height.zero[1] / height.scale;
        height.sizeX = height.maxX - height.minX;
        height.sizeY = height.maxY - height.minY;
        height.pixelMeters = 1 / height.scale;
    }
    updateHeightBounds();

    self.element = document.createElement("div");
    self.element.id = "map3d6";
    that.element = self.element;
    self.scene = document.createElement("canvas");
    self.scene.id = "map3dScene";
    self.overlay = document.createElement("canvas");
    self.overlay.id = "map3d6Overlay";
    self.loading = document.createElement("div");
    self.loading.className = "map3d6-loading";
    self.loading.textContent = "LOADING TERRAIN";
    self.element.appendChild(self.scene);
    self.element.appendChild(self.overlay);
    self.element.appendChild(self.loading);
    self.parentElement.appendChild(self.element);

    function updateBackground() {
        const definition = map3d6TextureDefinition(self.v, self.tileSet);
        if (!definition) return;
        const value = `rgb(${definition.background.join(", ")})`;
        self.element.style.backgroundColor = value;
        self.loading.style.backgroundColor = value;
    }

    updateBackground();

    const gl = self.scene.getContext("webgl2", {
        alpha: false,
        antialias: true,
        depth: true,
    });
    self.ctx = self.overlay.getContext("2d");
    if (!gl) {
        self.element.remove();
        throw new Error("WebGL 2 unavailable");
    }
    self.gl = gl;
    function compileShader(type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            throw new Error(gl.getShaderInfoLog(shader));
        }
        return shader;
    }

    function createProgram(vertex, fragment) {
        const program = gl.createProgram();
        gl.attachShader(program, compileShader(gl.VERTEX_SHADER, vertex));
        gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fragment));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program));
        }
        return program;
    }

    const terrainProgram = createProgram(`#version 300 es
        precision highp float;

        uniform highp usampler2D u_height;
        uniform mat4 u_matrix;
        uniform ivec2 u_mesh_size;
        uniform vec2 u_height_world_min;
        uniform vec2 u_height_world_size;
        uniform vec2 u_world_min;
        uniform vec2 u_world_size;
        uniform vec2 u_texel;
        uniform float u_meters_per_value;
        uniform float u_elevation_offset;
        uniform float u_pixel_meters;

        out vec3 v_normal;
        out vec3 v_position;
        out vec2 v_uv;
        out float v_valid;

        float valueAt(vec2 uv) {
            ivec2 size = textureSize(u_height, 0);
            vec2 pixel = clamp(uv, 0.0, 1.0)
                * vec2(size - 1);
            ivec2 p0 = ivec2(floor(pixel));
            ivec2 p1 = min(p0 + 1, size - 1);
            vec2 amount = fract(pixel);
            float top = mix(
                float(texelFetch(u_height, ivec2(p0.x, p0.y), 0).r),
                float(texelFetch(u_height, ivec2(p1.x, p0.y), 0).r),
                amount.x
            );
            float bottom = mix(
                float(texelFetch(u_height, ivec2(p0.x, p1.y), 0).r),
                float(texelFetch(u_height, ivec2(p1.x, p1.y), 0).r),
                amount.x
            );
            return mix(top, bottom, amount.y);
        }

        float elevationFromValue(float value) {
            return value * u_meters_per_value + u_elevation_offset;
        }

        void main() {
            int column = gl_VertexID / 2;
            int row = gl_InstanceID + gl_VertexID % 2;
            vec2 meshUv = vec2(
                float(column) / float(u_mesh_size.x - 1),
                float(row) / float(u_mesh_size.y - 1)
            );
            vec2 world = u_world_min + meshUv * u_world_size;
            vec2 heightUv = (world - u_height_world_min) / u_height_world_size;
            float centerValue = valueAt(heightUv);
            float leftValue = valueAt(heightUv - vec2(u_texel.x, 0.0));
            float rightValue = valueAt(heightUv + vec2(u_texel.x, 0.0));
            float southValue = valueAt(heightUv - vec2(0.0, u_texel.y));
            float northValue = valueAt(heightUv + vec2(0.0, u_texel.y));
            leftValue = leftValue > 0.0 ? leftValue : centerValue;
            rightValue = rightValue > 0.0 ? rightValue : centerValue;
            southValue = southValue > 0.0 ? southValue : centerValue;
            northValue = northValue > 0.0 ? northValue : centerValue;
            float elevation = elevationFromValue(centerValue);
            float left = elevationFromValue(leftValue);
            float right = elevationFromValue(rightValue);
            float south = elevationFromValue(southValue);
            float north = elevationFromValue(northValue);
            float dx = (right - left) / (2.0 * u_pixel_meters);
            float dy = (north - south) / (2.0 * u_pixel_meters);
            vec3 position = vec3(world.x, elevation, -world.y);

            v_normal = normalize(vec3(-dx, 1.0, dy));
            v_position = position;
            v_uv = meshUv;
            v_valid = centerValue > 0.0
                && all(greaterThanEqual(heightUv, vec2(0.0)))
                && all(lessThanEqual(heightUv, vec2(1.0)))
                ? 1.0 : 0.0;
            gl_Position = u_matrix * vec4(position, 1.0);
        }
    `, `#version 300 es
        precision highp float;

        uniform sampler2D u_surface;
        uniform vec2 u_surface_texel;
        uniform vec2 u_surface_uv_min;
        uniform vec2 u_surface_uv_size;
        uniform vec3 u_eye;
        uniform float u_ambient;
        uniform float u_grayscale;
        uniform float u_specular;

        in vec3 v_normal;
        in vec3 v_position;
        in vec2 v_uv;
        in float v_valid;
        out vec4 outColor;

        void main() {
            if (v_valid < 0.5) discard;
            vec2 inset = u_surface_texel * 0.5;
            vec2 uv = u_surface_uv_min + inset
                + v_uv * (u_surface_uv_size - 2.0 * inset);
            vec3 base = texture(u_surface, uv).rgb;
            float luminance = dot(base, vec3(0.2126, 0.7152, 0.0722));
            base = mix(base, vec3(luminance), u_grayscale);
            vec3 normal = normalize(v_normal);
            vec3 lightDirection = normalize(vec3(0.0, 0.82, 0.57));
            float diffuse = max(dot(normal, lightDirection), 0.0);
            float shade = u_ambient + diffuse * (1.0 - u_ambient);
            vec3 viewDirection = normalize(u_eye - v_position);
            vec3 halfDirection = normalize(lightDirection + viewDirection);
            float highlight = pow(
                max(dot(normal, halfDirection), 0.0),
                48.0
            ) * u_specular;
            outColor = vec4(base * shade + vec3(highlight), 1.0);
        }
    `);

    const uniforms = {
        ambient: gl.getUniformLocation(terrainProgram, "u_ambient"),
        elevationOffset: gl.getUniformLocation(terrainProgram, "u_elevation_offset"),
        eye: gl.getUniformLocation(terrainProgram, "u_eye"),
        grayscale: gl.getUniformLocation(terrainProgram, "u_grayscale"),
        height: gl.getUniformLocation(terrainProgram, "u_height"),
        heightWorldMin: gl.getUniformLocation(terrainProgram, "u_height_world_min"),
        heightWorldSize: gl.getUniformLocation(terrainProgram, "u_height_world_size"),
        matrix: gl.getUniformLocation(terrainProgram, "u_matrix"),
        meshSize: gl.getUniformLocation(terrainProgram, "u_mesh_size"),
        metersPerValue: gl.getUniformLocation(terrainProgram, "u_meters_per_value"),
        pixelMeters: gl.getUniformLocation(terrainProgram, "u_pixel_meters"),
        specular: gl.getUniformLocation(terrainProgram, "u_specular"),
        surface: gl.getUniformLocation(terrainProgram, "u_surface"),
        surfaceTexel: gl.getUniformLocation(terrainProgram, "u_surface_texel"),
        surfaceUvMin: gl.getUniformLocation(terrainProgram, "u_surface_uv_min"),
        surfaceUvSize: gl.getUniformLocation(terrainProgram, "u_surface_uv_size"),
        texel: gl.getUniformLocation(terrainProgram, "u_texel"),
        worldMin: gl.getUniformLocation(terrainProgram, "u_world_min"),
        worldSize: gl.getUniformLocation(terrainProgram, "u_world_size"),
    };
    self.vao = gl.createVertexArray();

    const markerProgram = createProgram(`#version 300 es
        precision highp float;

        layout(location = 0) in vec2 a_point;
        layout(location = 1) in vec3 a_position;
        layout(location = 2) in vec3 a_color;
        // Layer, symbol color mode, border shade, and size in framebuffer pixels.
        layout(location = 3) in vec4 a_style;

        uniform mat4 u_matrix;
        uniform vec2 u_viewport;
        uniform float u_lift;
        uniform vec3 u_eye;
        uniform float u_depthPull;

        out vec2 v_local;
        flat out vec3 v_color;
        flat out vec3 v_style;

        void main() {
            vec2 offset = (a_point + vec2(0.5)) * a_style.w;
            offset.y = u_lift * a_style.w - offset.y;
            vec4 clip = u_matrix * vec4(a_position, 1.0);
            clip.xy += offset * 2.0 / u_viewport * clip.w;
            // Keep the screen anchor and use the slightly nearer depth, as in Maps.
            vec4 pulled = u_matrix * vec4(mix(a_position, u_eye, u_depthPull), 1.0);
            gl_Position = vec4(clip.xy * (pulled.w / clip.w), pulled.z, pulled.w);
            v_local = a_point + vec2(1.0);
            v_color = a_color;
            v_style = a_style.xyz;
        }
    `, `#version 300 es
        precision highp float;

        in vec2 v_local;
        flat in vec3 v_color;
        flat in vec3 v_style;
        uniform highp sampler2DArray u_icons;
        out vec4 outColor;

        void main() {
            bool icon = v_style.x >= 0.0;
            vec2 centered = v_local - vec2(0.5);
            vec2 corner = abs(centered) - vec2(0.5 - 4.0 / 24.0);
            float distance = icon
                ? length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - 4.0 / 24.0
                : length(centered) - 0.5;
            float antialias = fwidth(distance);
            float alpha = 1.0 - smoothstep(-antialias, antialias, distance);
            if (alpha <= 0.0) discard;
            float border = (icon ? 1.0 : 2.0) / 24.0;
            float fill = 1.0 - smoothstep(-border - antialias, -border + antialias, distance);
            vec3 color = mix(vec3(v_style.z), v_color, fill);
            if (icon) {
                vec4 symbol = texture(u_icons, vec3(v_local, v_style.x));
                vec3 ink = v_style.y < 0.5 ? vec3(0.0) : v_style.y > 1.5 ? vec3(1.0) : symbol.rgb;
                color = mix(color, ink, symbol.a * fill);
            }
            outColor = vec4(color, alpha);
        }
    `);
    const markerUniforms = {
        matrix: gl.getUniformLocation(markerProgram, "u_matrix"),
        icons: gl.getUniformLocation(markerProgram, "u_icons"),
        lift: gl.getUniformLocation(markerProgram, "u_lift"),
        eye: gl.getUniformLocation(markerProgram, "u_eye"),
        depthPull: gl.getUniformLocation(markerProgram, "u_depthPull"),
        viewport: gl.getUniformLocation(markerProgram, "u_viewport"),
    };
    self.markerVao = gl.createVertexArray();
    self.markerCornerBuffer = gl.createBuffer();
    self.markerInstanceBuffer = gl.createBuffer();
    gl.bindVertexArray(self.markerVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, self.markerCornerBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
        -1, -1, 0, -1, 0, 0,
        -1, -1, 0, 0, -1, 0,
    ]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, self.markerInstanceBuffer);
    const markerStride = 10 * Float32Array.BYTES_PER_ELEMENT;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, markerStride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(
        2,
        3,
        gl.FLOAT,
        false,
        markerStride,
        3 * Float32Array.BYTES_PER_ELEMENT
    );
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(
        3,
        4,
        gl.FLOAT,
        false,
        markerStride,
        6 * Float32Array.BYTES_PER_ELEMENT
    );
    gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);

    const pathProgram = createProgram(`#version 300 es
        precision highp float;
        layout(location = 0) in vec3 a_position;
        uniform mat4 u_matrix;
        void main() {
            gl_Position = u_matrix * vec4(a_position, 1.0);
        }
    `, `#version 300 es
        precision highp float;
        uniform vec4 u_color;
        out vec4 outColor;
        void main() {
            outColor = u_color;
        }
    `);
    const pathUniforms = {
        color: gl.getUniformLocation(pathProgram, "u_color"),
        matrix: gl.getUniformLocation(pathProgram, "u_matrix"),
    };
    self.pathVao = gl.createVertexArray();
    self.pathBuffer = gl.createBuffer();
    gl.bindVertexArray(self.pathVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, self.pathBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    const wireframeProgram = createProgram(`#version 300 es
        precision highp float;
        layout(location = 0) in vec3 a_start;
        layout(location = 1) in vec3 a_end;
        uniform mat4 u_matrix;
        uniform vec2 u_viewport;
        uniform float u_half_width;
        void main() {
            vec4 start = u_matrix * vec4(a_start, 1.0);
            vec4 end = u_matrix * vec4(a_end, 1.0);
            bool atEnd = gl_VertexID >= 2;
            float side = (gl_VertexID == 0 || gl_VertexID == 2) ? -1.0 : 1.0;
            vec2 startNdc = start.xy / start.w;
            vec2 endNdc = end.xy / end.w;
            vec2 delta = (endNdc - startNdc) * u_viewport;
            vec2 direction = delta / max(length(delta), 0.0001);
            vec2 normal = vec2(-direction.y, direction.x);
            vec2 pixels = normal * side * u_half_width
                + direction * (atEnd ? u_half_width : -u_half_width);
            vec4 position = atEnd ? end : start;
            position.xy += pixels * (2.0 / u_viewport) * position.w;
            position.z -= 0.00002 * position.w;
            gl_Position = position;
        }
    `, `#version 300 es
        precision highp float;
        uniform vec4 u_color;
        out vec4 outColor;
        void main() {
            outColor = u_color;
        }
    `);
    const wireframeUniforms = {
        color: gl.getUniformLocation(wireframeProgram, "u_color"),
        halfWidth: gl.getUniformLocation(wireframeProgram, "u_half_width"),
        matrix: gl.getUniformLocation(wireframeProgram, "u_matrix"),
        viewport: gl.getUniformLocation(wireframeProgram, "u_viewport"),
    };
    self.wireframeVao = gl.createVertexArray();
    self.wireframeBuffer = gl.createBuffer();
    gl.bindVertexArray(self.wireframeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, self.wireframeBuffer);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribDivisor(0, 1);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
    // leonida-wireframes-v2: closed low-poly meshes, flat-shaded (face normal from screen-space derivatives)
    const meshProgram = createProgram(`#version 300 es
        precision highp float;
        layout(location = 0) in vec3 a_position;
        uniform mat4 u_matrix;
        out vec3 v_position;
        void main() {
            v_position = a_position;
            gl_Position = u_matrix * vec4(a_position, 1.0);
        }
    `, `#version 300 es
        precision highp float;
        in vec3 v_position;
        uniform vec3 u_eye;
        uniform vec3 u_color;
        out vec4 outColor;
        void main() {
            vec3 normal = normalize(cross(dFdx(v_position), dFdy(v_position)));
            if (dot(normal, u_eye - v_position) < 0.0) normal = -normal;
            // the terrain's light direction, softened: wrapped ("half-Lambert") so faces turned away still get light;
            // brightness 0.65 (north walls) .. 0.96 (roofs), south walls 0.90
            float light = dot(normal, normalize(vec3(0.0, 0.82, 0.57))) * 0.5 + 0.5;
            outColor = vec4(u_color * (0.55 + 0.45 * light), 1.0);
        }
    `);
    const meshUniforms = {
        matrix: gl.getUniformLocation(meshProgram, "u_matrix"),
        eye: gl.getUniformLocation(meshProgram, "u_eye"),
        color: gl.getUniformLocation(meshProgram, "u_color"),
    };
    self.meshVao = gl.createVertexArray();
    self.meshBuffer = gl.createBuffer();
    self.meshVertexCount = 0;
    gl.bindVertexArray(self.meshVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, self.meshBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    function subtract(a, b) {
        return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    }
    function add(a, b) {
        return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    }
    function scale(value, scalar) {
        return value.map(function(component) { return component * scalar; });
    }
    function dot(a, b) {
        return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    }
    function cross(a, b) {
        return [
            a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0],
        ];
    }
    function normalize(value) {
        const length = Math.hypot(...value) || 1;
        return value.map(function(component) { return component / length; });
    }
    function clamp(value, minimum, maximum) {
        return Math.max(minimum, Math.min(maximum, value));
    }
    function mat4Multiply(a, b) {
        const output = new Float32Array(16);
        for (let row = 0; row < 4; row++) {
            for (let column = 0; column < 4; column++) {
                output[column * 4 + row] =
                    a[row] * b[column * 4]
                    + a[4 + row] * b[column * 4 + 1]
                    + a[8 + row] * b[column * 4 + 2]
                    + a[12 + row] * b[column * 4 + 3];
            }
        }
        return output;
    }
    function perspective(fovy, aspect, near, far) {
        const f = 1 / Math.tan(fovy / 2);
        const nf = 1 / (near - far);
        return new Float32Array([
            f / aspect, 0, 0, 0,
            0, f, 0, 0,
            0, 0, (far + near) * nf, -1,
            0, 0, 2 * far * near * nf, 0,
        ]);
    }
    function lookAt(eye, target, up) {
        const z = normalize(subtract(eye, target));
        const x = normalize(cross(up, z));
        const y = cross(z, x);
        return new Float32Array([
            x[0], y[0], z[0], 0,
            x[1], y[1], z[1], 0,
            x[2], y[2], z[2], 0,
            -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
        ]);
    }
    function transformPoint(matrix, point) {
        const x = point[0], y = point[1], z = point[2];
        const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
        return [
            (matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / w,
            (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / w,
            (matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14]) / w,
        ];
    }
    function distanceFromZ(z) {
        return 34000 / Math.pow(2, z);
    }
    function syncDistanceFromZ() {
        self.z = clamp(self.z, self.minZ, self.maxZ);
        self.distance = distanceFromZ(self.z);
    }
    function worldToGl(x, y, z) {
        return [x, z || 0, -y];
    }
    function loadWireframes(version) {
        if (version !== 6) return Promise.resolve();
        if (self.wireframePromise) return self.wireframePromise;
        self.wireframePromise = fetch("data/" + (["buildings", "_all_buildings"].includes(self.buildings) ? self.buildings : "wireframes") + ".json").then(function(response) {
            if (!response.ok) throw new Error("Could not load building geometry");
            return response.json();
        }).then(function(payload) {
            if (payload.schema === "leonida-wireframes-v2") {
                // meshes: [id, name, [x, y, z, ...], [i, j, k, ...]] in world metres -> one triangle soup
                let count = 0;
                payload.meshes.forEach(function(mesh) { count += mesh[3].length; });
                const soup = new Float32Array(count * 3);
                let at = 0;
                payload.meshes.forEach(function(mesh) {
                    const points = mesh[2];
                    mesh[3].forEach(function(index) {
                        soup.set(worldToGl(points[3 * index], points[3 * index + 1], points[3 * index + 2]), at);
                        at += 3;
                    });
                });
                self.wireframeGroups = [];
                self.meshVertexCount = count;
                gl.bindBuffer(gl.ARRAY_BUFFER, self.meshBuffer);
                gl.bufferData(gl.ARRAY_BUFFER, soup, gl.STATIC_DRAW);
                return;
            }
            if (payload.schema !== "leonida-wireframes-v1") {
                throw new Error("Unexpected wireframe format");
            }
            const vertices = [];
            self.wireframeGroups = [];
            payload.groups.forEach(function(group) {
                const start = vertices.length / 3;
                const values = group[1];
                for (let index = 0; index < values.length; index += 6) {
                    vertices.push(...worldToGl(values[index], values[index + 1], values[index + 2]));
                    vertices.push(...worldToGl(values[index + 3], values[index + 4], values[index + 5]));
                }
                const color = markerColor(group[0]).map(function(value) {
                    return Math.min(1, value + 32 / 255);
                });
                self.wireframeGroups.push({color, start, count: values.length / 3});
            });
            gl.bindBuffer(gl.ARRAY_BUFFER, self.wireframeBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
        });
        return self.wireframePromise;
    }
    function cameraEye() {
        const cp = Math.cos(self.pitch);
        return [
            self.target[0] + Math.sin(self.yaw) * cp * self.distance,
            self.target[1] + Math.sin(self.pitch) * self.distance,
            self.target[2] + Math.cos(self.yaw) * cp * self.distance,
        ];
    }
    function viewProjection() {
        const projection = perspective(
            self.vfov * Math.PI / 180,
            self.width / self.height,
            Math.max(2, self.distance / 10000),
            120000
        );
        if (self.getProjectionOffset) {
            const [x, y] = self.getProjectionOffset();
            // The perspective divide uses -z, so negate the offsets.
            projection[8] = -x;
            projection[9] = -y;
        }
        return mat4Multiply(projection, lookAt(cameraEye(), self.target, [0, 1, 0]));
    }
    function elevationFromValue(value) {
        return value * height.metersPerValue + height.elevationOffset;
    }
    function sampleElevation(worldX, worldY) {
        if (!self.heightPixels) return null;
        const imageX = height.zero[0] + worldX * height.scale;
        const imageY = height.zero[1] - worldY * height.scale;
        if (
            imageX < 0 || imageX > height.width - 1
            || imageY < 0 || imageY > height.height - 1
        ) return null;
        const x0 = Math.floor(imageX);
        const y0 = Math.floor(imageY);
        const x1 = Math.min(height.width - 1, x0 + 1);
        const y1 = Math.min(height.height - 1, y0 + 1);
        const tx = imageX - x0;
        const ty = imageY - y0;
        const valueAt = function(x, y) {
            return self.heightPixels[y * height.width + x];
        };
        const top = valueAt(x0, y0) * (1 - tx) + valueAt(x1, y0) * tx;
        const bottom = valueAt(x0, y1) * (1 - tx) + valueAt(x1, y1) * tx;
        const value = top * (1 - ty) + bottom * ty;
        return value === 0 ? null : elevationFromValue(value);
    }
    function updateTargetHeight() {
        self.target[1] = sampleElevation(self.target[0], -self.target[2]) || 0;
    }
    function clampTarget() {
        self.target[0] = clamp(
            self.target[0],
            Math.max(self.minX, height.minX),
            Math.min(self.maxX, height.maxX)
        );
        const worldY = clamp(
            -self.target[2],
            Math.max(self.minY, height.minY),
            Math.min(self.maxY, height.maxY)
        );
        self.target[2] = -worldY;
        updateTargetHeight();
    }
    function navigationEyeAllowed(previousY, nextY) {
        if (previousY < self.minNavigationEyeY) return nextY >= previousY;
        return nextY >= self.minNavigationEyeY;
    }
    function applyNavigationChange(change) {
        const previous = {
            target: [...self.target],
            z: self.z,
            distance: self.distance,
            yaw: self.yaw,
            pitch: self.pitch,
        };
        const previousY = cameraEye()[1];
        change();
        clampTarget();
        self.pitch = clamp(self.pitch, self.minPitch, self.maxPitch);
        if (navigationEyeAllowed(previousY, cameraEye()[1])) return true;
        self.target = previous.target;
        self.z = previous.z;
        self.distance = previous.distance;
        self.yaw = previous.yaw;
        self.pitch = previous.pitch;
        return false;
    }
    function screenRay(clientX, clientY) {
        const rect = self.scene.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        const [offsetX, offsetY] = self.getProjectionOffset?.() ?? [0, 0];
        const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1 - offsetX;
        const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2 - offsetY;
        const eye = cameraEye();
        const forward = normalize(subtract(self.target, eye));
        let right = cross(forward, [0, 1, 0]);
        if (Math.hypot(...right) < 1e-6) return null;
        right = normalize(right);
        const up = normalize(cross(right, forward));
        const tangent = Math.tan(self.vfov * Math.PI / 360);
        const direction = normalize(add(
            add(forward, scale(right, ndcX * tangent * self.width / self.height)),
            scale(up, ndcY * tangent)
        ));
        return {eye, direction};
    }
    function groundPoint(clientX, clientY) {
        const ray = screenRay(clientX, clientY);
        if (!ray) return null;
        const {eye, direction} = ray;
        if (Math.abs(direction[1]) < 1e-6) return null;
        const distance = (self.target[1] - eye[1]) / direction[1];
        if (distance <= 0) return null;
        return add(eye, scale(direction, distance));
    }
    function terrainPoint(clientX, clientY) {
        if (!self.loaded || typeof self.getElevation !== "function") return null;
        const ray = screenRay(clientX, clientY);
        if (!ray) return null;
        const {eye, direction} = ray;
        let near = 0;
        let far = 120000;
        function clip(origin, delta, minimum, maximum) {
            if (Math.abs(delta) < 1e-9) {
                return origin >= minimum && origin <= maximum;
            }
            let first = (minimum - origin) / delta;
            let last = (maximum - origin) / delta;
            if (first > last) [first, last] = [last, first];
            near = Math.max(near, first);
            far = Math.min(far, last);
            return near <= far;
        }
        if (
            !clip(eye[0], direction[0], height.minX, height.maxX)
            || !clip(eye[2], direction[2], -height.maxY, -height.minY)
            || far <= 0
        ) return null;
        near = Math.max(0, near);
        const horizontalRate = Math.hypot(direction[0], direction[2]);
        const step = height.pixelMeters / Math.max(horizontalRate, 1e-3);
        let previous = null;
        let distance = near;
        while (true) {
            const point = add(eye, scale(direction, distance));
            const elevation = self.getElevation(point[0], -point[2]);
            if (elevation === false) return null;
            if (elevation === null) {
                previous = null;
            } else {
                const delta = point[1] - elevation;
                if (delta <= 0) {
                    if (previous) {
                        let low = previous.distance;
                        let high = distance;
                        for (let i = 0; i < 12; i++) {
                            const middle = (low + high) / 2;
                            const middlePoint = add(eye, scale(direction, middle));
                            const middleElevation = self.getElevation(
                                middlePoint[0],
                                -middlePoint[2]
                            );
                            if (middleElevation !== null && middleElevation !== false
                                && middlePoint[1] > middleElevation) {
                                low = middle;
                            } else {
                                high = middle;
                            }
                        }
                        distance = high;
                    }
                    const hit = add(eye, scale(direction, distance));
                    const hitElevation = self.getElevation(hit[0], -hit[2]);
                    if (hitElevation === null || hitElevation === false) return null;
                    return {x: hit[0], y: -hit[2], z: hitElevation};
                }
                previous = {distance, delta};
            }
            if (distance >= far) break;
            distance = Math.min(distance + step, far);
        }
        return null;
    }
    function panBy(dx, dz) {
        const right = [Math.cos(self.yaw), 0, -Math.sin(self.yaw)];
        const forward = [Math.sin(self.yaw), 0, Math.cos(self.yaw)];
        self.target[0] += right[0] * dx + forward[0] * dz;
        self.target[2] += right[2] * dx + forward[2] * dz;
    }
    function emitMapChange(end) {
        self.element.dispatchEvent(new CustomEvent("mapchange", {detail: that.get()}));
        if (end) {
            self.element.dispatchEvent(new CustomEvent("mapchangeend", {detail: that.get()}));
        }
    }
    function scheduleMapChangeEnd() {
        if (self.wheelEndTimer) clearTimeout(self.wheelEndTimer);
        self.wheelEndTimer = setTimeout(function() {
            self.wheelEndTimer = null;
            emitMapChange(true);
        }, 180);
    }
    async function loadHeight(version) {
        if (typeof self.getElevation !== "function") {
            throw new Error("Elevation service unavailable");
        }
        const elevations = await self.getElevation();
        const elevation = version === 6 && elevations && elevations.pixels
            ? elevations
            : elevations && (elevations[version] || elevations[`gta${version}`]);
        if (!elevation || !(elevation.pixels instanceof Uint16Array)) {
            throw new Error(`Could not load GTA ${version} elevation data`);
        }
        if (elevation.pixels.length !== elevation.width * elevation.height) {
            throw new Error("Unexpected elevation data size");
        }
        return elevation;
    }
    function applyHeight(elevation) {
        height.width = elevation.width;
        height.height = elevation.height;
        height.scale = elevation.scaleXY;
        height.zero = [...elevation.zero];
        height.metersPerValue = 1 / elevation.scaleZ;
        height.elevationOffset = elevation.offset;
        updateHeightBounds();
        self.heightPixels = elevation.pixels;
        if (self.heightTexture) gl.deleteTexture(self.heightTexture);
        self.heightTexture = createHeightTexture(self.heightPixels);
    }
    function createHeightTexture(pixels) {
        // Flip integer rows explicitly; Firefox cannot reliably flip R16UI uploads.
        const flipped = new Uint16Array(pixels.length);
        for (let row = 0; row < height.height; row++) {
            flipped.set(
                pixels.subarray(row * height.width, (row + 1) * height.width),
                (height.height - 1 - row) * height.width
            );
        }
        const unpackAlignment = gl.getParameter(gl.UNPACK_ALIGNMENT);
        const unpackFlipY = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.R16UI,
            height.width,
            height.height,
            0,
            gl.RED_INTEGER,
            gl.UNSIGNED_SHORT,
            flipped
        );
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, unpackAlignment);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, unpackFlipY);
        return texture;
    }
    function createTileTexture(image) {
        const texture = gl.createTexture();
        const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
        return texture;
    }
    function createBackgroundTexture(color) {
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA8,
            1,
            1,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            new Uint8Array([...color, 255])
        );
        return texture;
    }

    function tileUrl(version, tileSet, z, x, y) {
        return `${self.tileRoot}/${version}/${tileSet}/${z}/${z},${y},${x}.jpg`;
    }
    function tileWorldBounds(z, x, y) {
        const tilesPerSide = 4 * Math.pow(2, z);
        const tileMeters = map3d6MapSize / tilesPerSide;
        const west = x * tileMeters - map3d6MapZero;
        const east = west + tileMeters;
        const north = map3d6MapZero - y * tileMeters;
        const south = north - tileMeters;
        return {west, east, north, south, tileMeters};
    }
    function clearTileCache() {
        self.tileGeneration++;
        self.tiles.forEach(function(tile) {
            if (tile.texture) gl.deleteTexture(tile.texture);
        });
        self.tiles.clear();
    }
    function loadTile(version, tileSet, z, x, y) {
        const key = `${version}/${tileSet}/${z}/${x}/${y}`;
        if (self.tiles.has(key)) return self.tiles.get(key);
        const generation = self.tileGeneration;
        const tile = {
            failed: false,
            height: 256,
            key,
            lastUsed: self.renderFrame,
            loaded: false,
            texture: null,
            width: 256,
            x,
            y,
            z,
        };
        tile.promise = new Promise(function(resolve) {
            const image = new Image();
            image.crossOrigin = "anonymous";
            image.onload = function() {
                if (generation !== self.tileGeneration || !self.tiles.has(key)) {
                    resolve(tile);
                    return;
                }
                tile.width = image.naturalWidth;
                tile.height = image.naturalHeight;
                tile.texture = createTileTexture(image);
                tile.loaded = true;
                resolve(tile);
                that.render();
            };
            image.onerror = function() {
                tile.failed = true;
                resolve(tile);
            };
            image.src = tileUrl(version, tileSet, z, x, y);
        });
        self.tiles.set(key, tile);
        return tile;
    }
    function tileKey(version, tileSet, z, x, y) {
        return `${version}/${tileSet}/${z}/${x}/${y}`;
    }
    function tileInRange(z, x, y) {
        const range = map3d6TileSetRanges[self.tileSet]
            && map3d6TileSetRanges[self.tileSet][z];
        if (!range) return false;
        const [[rx0, ry0], [rx1, ry1]] = range;
        return x >= rx0 && x <= rx1 && y >= ry0 && y <= ry1;
    }
    function distanceToSegment(x, y, startX, startY, endX, endY) {
        const dx = endX - startX;
        const dy = endY - startY;
        const lengthSquared = dx * dx + dy * dy;
        if (!lengthSquared) return Math.hypot(x - startX, y - startY);
        const t = clamp(
            ((x - startX) * dx + (y - startY) * dy) / lengthSquared,
            0,
            1
        );
        return Math.hypot(x - (startX + t * dx), y - (startY + t * dy));
    }
    function tileCoordinates(z, radius, limit, eye) {
        const range = map3d6TileSetRanges[self.tileSet]
            && map3d6TileSetRanges[self.tileSet][z];
        if (!range) return [];
        const [[rx0, ry0], [rx1, ry1]] = range;
        const tilesPerSide = 4 * Math.pow(2, z);
        const tileMeters = map3d6MapSize / tilesPerSide;
        const targetX = self.target[0];
        const targetY = -self.target[2];
        const eyeX = eye[0];
        const eyeY = -eye[2];
        const minWorldX = Math.min(targetX, eyeX) - radius;
        const maxWorldX = Math.max(targetX, eyeX) + radius;
        const minWorldY = Math.min(targetY, eyeY) - radius;
        const maxWorldY = Math.max(targetY, eyeY) + radius;
        const minX = clamp(Math.floor((minWorldX + map3d6MapZero) / tileMeters), rx0, rx1);
        const maxX = clamp(Math.floor((maxWorldX + map3d6MapZero) / tileMeters), rx0, rx1);
        const minY = clamp(Math.floor((map3d6MapZero - maxWorldY) / tileMeters), ry0, ry1);
        const maxY = clamp(Math.floor((map3d6MapZero - minWorldY) / tileMeters), ry0, ry1);
        const coordinates = [];
        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                const bounds = tileWorldBounds(z, x, y);
                const centerX = (bounds.west + bounds.east) / 2;
                const centerY = (bounds.south + bounds.north) / 2;
                const distance = distanceToSegment(
                    centerX,
                    centerY,
                    targetX,
                    targetY,
                    eyeX,
                    eyeY
                );
                if (distance <= radius + tileMeters * Math.SQRT1_2) {
                    coordinates.push({x, y, distance});
                }
            }
        }
        coordinates.sort(function(a, b) { return a.distance - b.distance; });
        return coordinates.slice(0, limit);
    }
    function requestTilePyramid(detailZ, radius, limit, eye) {
        const desired = new Map();
        function add(z, coordinates) {
            coordinates.forEach(function(coordinate) {
                let x = coordinate.x;
                let y = coordinate.y;
                for (let level = z; level > 0; level--) {
                    if (tileInRange(level, x, y)) {
                        desired.set(`${level}/${x}/${y}`, {z: level, x, y});
                    }
                    x = Math.floor(x / 2);
                    y = Math.floor(y / 2);
                }
            });
        }
        add(detailZ, tileCoordinates(detailZ, radius, limit, eye));
        if (detailZ > 1) {
            const middleZ = detailZ - 1;
            add(middleZ, tileCoordinates(
                middleZ,
                radius * 1.5,
                Math.ceil(limit * 0.5),
                eye
            ));
        }
        desired.forEach(function(coordinate) {
            const tile = loadTile(
                self.v,
                self.tileSet,
                coordinate.z,
                coordinate.x,
                coordinate.y
            );
            tile.lastUsed = self.renderFrame;
        });
    }
    function currentTileCover(detailZ) {
        const range = map3d6TileSetRanges[self.tileSet]
            && map3d6TileSetRanges[self.tileSet][0];
        if (!range) return [];
        const [[x0, y0], [x1, y1]] = range;
        const cover = [];
        function append(z, x, y, source, uvMin, uvSize) {
            if (!source || !source.loaded) return;
            if (z >= detailZ) {
                cover.push({z, x, y, source, uvMin, uvSize});
                return;
            }
            const childZ = z + 1;
            for (let dy = 0; dy < 2; dy++) {
                for (let dx = 0; dx < 2; dx++) {
                    const childX = x * 2 + dx;
                    const childY = y * 2 + dy;
                    const child = self.tiles.get(tileKey(
                        self.v,
                        self.tileSet,
                        childZ,
                        childX,
                        childY
                    ));
                    if (
                        tileInRange(childZ, childX, childY)
                        && child
                        && child.loaded
                        && child.lastUsed === self.renderFrame
                    ) {
                        append(childZ, childX, childY, child, [0, 0], [1, 1]);
                    } else {
                        const childUvSize = [uvSize[0] / 2, uvSize[1] / 2];
                        const childUvMin = [
                            uvMin[0] + dx * childUvSize[0],
                            uvMin[1] + (1 - dy) * childUvSize[1],
                        ];
                        cover.push({
                            z: childZ,
                            x: childX,
                            y: childY,
                            source,
                            uvMin: childUvMin,
                            uvSize: childUvSize,
                        });
                    }
                }
            }
        }
        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                const tile = self.tiles.get(tileKey(self.v, self.tileSet, 0, x, y));
                append(0, x, y, tile, [0, 0], [1, 1]);
            }
        }
        return cover;
    }
    function currentTileZ() {
        const estimate = Math.round(7.1 - Math.log2(Math.max(900, self.distance) / 850));
        return clamp(estimate, 0, map3d6TileSetMaxZ[self.tileSet]);
    }
    function preloadBaseTiles(version, tileSet) {
        const range = map3d6TileSetRanges[tileSet] && map3d6TileSetRanges[tileSet][0];
        if (!range) return Promise.reject(new Error(`No terrain tiles for ${tileSet}`));
        const [[x0, y0], [x1, y1]] = range;
        const promises = [];
        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                promises.push(loadTile(version, tileSet, 0, x, y).promise);
            }
        }
        return Promise.all(promises).then(function(tiles) {
            if (!tiles.some(function(tile) { return tile.loaded; })) {
                throw new Error(`Could not load terrain tiles for ${tileSet}`);
            }
        });
    }
    function evictTiles() {
        if (self.tiles.size <= self.maxCachedTiles) return;
        const candidates = [...self.tiles.values()]
            .filter(function(tile) {
                return tile.loaded && tile.lastUsed !== self.renderFrame && tile.z !== 0;
            })
            .sort(function(a, b) { return a.lastUsed - b.lastUsed; });
        while (self.tiles.size > self.maxCachedTiles && candidates.length) {
            const tile = candidates.shift();
            gl.deleteTexture(tile.texture);
            self.tiles.delete(tile.key);
        }
    }
    function drawTile(tile, matrix) {
        if (!tile.source.loaded) return;
        const bounds = tileWorldBounds(tile.z, tile.x, tile.y);
        const meshSize = Math.min(
            257,
            Math.max(2, Math.ceil(bounds.tileMeters / height.pixelMeters) + 1)
        );
        gl.uniformMatrix4fv(uniforms.matrix, false, matrix);
        gl.uniform2i(uniforms.meshSize, meshSize, meshSize);
        gl.uniform2f(uniforms.worldMin, bounds.west, bounds.south);
        gl.uniform2f(uniforms.worldSize, bounds.tileMeters, bounds.tileMeters);
        gl.uniform2f(
            uniforms.surfaceTexel,
            1 / tile.source.width,
            1 / tile.source.height
        );
        gl.uniform2fv(uniforms.surfaceUvMin, tile.uvMin);
        gl.uniform2fv(uniforms.surfaceUvSize, tile.uvSize);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, tile.source.texture);
        gl.uniform1i(uniforms.surface, 1);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, meshSize * 2, meshSize - 1);
    }
    function drawBackgroundTerrain(matrix) {
        gl.uniformMatrix4fv(uniforms.matrix, false, matrix);
        gl.uniform2i(uniforms.meshSize, height.width, height.height);
        gl.uniform2f(uniforms.worldMin, height.minX, height.minY);
        gl.uniform2f(uniforms.worldSize, height.sizeX, height.sizeY);
        gl.uniform2f(uniforms.surfaceTexel, 1, 1);
        gl.uniform2f(uniforms.surfaceUvMin, 0, 0);
        gl.uniform2f(uniforms.surfaceUvSize, 1, 1);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, self.backgroundTexture);
        gl.uniform1i(uniforms.surface, 1);
        gl.drawArraysInstanced(
            gl.TRIANGLE_STRIP,
            0,
            height.width * 2,
            height.height - 1
        );
    }
    function requestTerrainLoad() {
        const revision = ++self.loadRevision;
        const version = self.v;
        const tileSet = self.tileSet;
        self.loaded = false;
        self.loading.hidden = false;
        self.loading.textContent = "LOADING TERRAIN";
        self.loading.classList.remove("error");
        clearTileCache();
        const definition = map3d6TextureDefinition(version, tileSet);
        if (!definition) return Promise.reject(new Error(`No terrain texture for ${tileSet}`));
        self.surfaceDefinition = definition;
        if (self.backgroundTexture) gl.deleteTexture(self.backgroundTexture);
        self.backgroundTexture = createBackgroundTexture(definition.background);
        const promise = Promise.all([
            loadHeight(version),
            preloadBaseTiles(version, tileSet),
        ])
            .then(function(results) {
                if (revision !== self.loadRevision) return;
                applyHeight(results[0]);
                self.loaded = true;
                self.loading.hidden = true;
                clampTarget();
                that.render();
            })
            .catch(function(error) {
                if (revision !== self.loadRevision) return;
                self.loading.textContent = error.message;
                self.loading.classList.add("error");
                throw error;
            });
        self.loadingPromise = promise;
        const clearLoadingPromise = function() {
            if (self.loadingPromise === promise) self.loadingPromise = null;
        };
        promise.then(clearLoadingPromise, clearLoadingPromise);
        return promise;
    }
    function ensureLoaded() {
        if (self.loaded) return Promise.resolve();
        if (self.loadingPromise) return self.loadingPromise;
        return requestTerrainLoad();
    }
    function invalidateTerrain() {
        self.loaded = false;
        self.loadRevision++;
        self.loadingPromise = null;
        if (self.visible) requestTerrainLoad();
    }

    function markerColor(value) {
        const match = /^#?([0-9a-f]{6})$/i.exec(value || "");
        const color = parseInt(match ? match[1] : "808080", 16);
        return [
            ((color >> 16) & 255) / 255,
            ((color >> 8) & 255) / 255,
            (color & 255) / 255,
        ];
    }
    function renderMeshes(matrix) {
        if (!self.meshVertexCount) return;
        gl.useProgram(meshProgram);
        gl.uniformMatrix4fv(meshUniforms.matrix, false, matrix);
        gl.uniform3fv(meshUniforms.eye, cameraEye());
        // building base color per style (roofs show at 0.96 of it); gtadb: lighter than its urban ground #d5dad6
        if (self.tileSet === "gtadb,1") gl.uniform3f(meshUniforms.color, 0.957, 0.957, 0.941);   // #f4f4f0
        else gl.uniform3f(meshUniforms.color, 0.86, 0.86, 0.84);   // #dbdbd6
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(self.meshVao);
        gl.drawArrays(gl.TRIANGLES, 0, self.meshVertexCount);
        gl.bindVertexArray(null);
    }
    function renderWireframes(matrix) {
        renderMeshes(matrix);
        if (!self.wireframeGroups?.length) return;
        gl.useProgram(wireframeProgram);
        gl.uniformMatrix4fv(wireframeUniforms.matrix, false, matrix);
        gl.uniform2f(wireframeUniforms.viewport, self.width, self.height);
        const dpr = self.width / Math.max(1, self.element.getBoundingClientRect().width);
        gl.uniform1f(wireframeUniforms.halfWidth, 0.75 * dpr);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.bindVertexArray(self.wireframeVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, self.wireframeBuffer);
        self.wireframeGroups.forEach(function(group) {
            const offset = group.start * 3 * Float32Array.BYTES_PER_ELEMENT;
            const stride = 6 * Float32Array.BYTES_PER_ELEMENT;
            gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, offset);
            gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, offset + 3 * Float32Array.BYTES_PER_ELEMENT);
            gl.uniform4f(wireframeUniforms.color, ...group.color, 0.92);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, group.count / 2);
        });
        gl.bindVertexArray(null);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
    }
    function renderPaths(matrix) {
        if (!self.paths.length) return;
        gl.useProgram(pathProgram);
        gl.uniformMatrix4fv(pathUniforms.matrix, false, matrix);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.bindVertexArray(self.pathVao);
        self.paths.forEach(function(path) {
            const points = path.points || path;
            const halfWidth = (path.width || 10) / 2;
            const vertices = [];
            for (let index = 1; index < points.length; index++) {
                const start = points[index - 1];
                const end = points[index];
                const dx = end[0] - start[0];
                const dy = end[1] - start[1];
                const length = Math.hypot(dx, dy);
                if (!length) continue;
                const ox = -dy / length * halfWidth;
                const oy = dx / length * halfWidth;
                const rawStartElevation = sampleElevation(start[0], start[1]);
                const rawEndElevation = sampleElevation(end[0], end[1]);
                if (rawStartElevation === null || rawEndElevation === null) continue;
                const startElevation = Math.max(0, rawStartElevation);
                const endElevation = Math.max(0, rawEndElevation);
                const a = worldToGl(start[0] + ox, start[1] + oy, startElevation + 4);
                const b = worldToGl(start[0] - ox, start[1] - oy, startElevation + 4);
                const c = worldToGl(end[0] + ox, end[1] + oy, endElevation + 4);
                const d = worldToGl(end[0] - ox, end[1] - oy, endElevation + 4);
                vertices.push(...a, ...b, ...c, ...c, ...b, ...d);
            }
            const roundSegments = 16;
            points.forEach(function(point) {
                const rawElevation = sampleElevation(point[0], point[1]);
                if (rawElevation === null) return;
                const elevation = Math.max(0, rawElevation) + 4;
                const center = worldToGl(point[0], point[1], elevation);
                for (let segment = 0; segment < roundSegments; segment++) {
                    const firstAngle = segment / roundSegments * Math.PI * 2;
                    const secondAngle = (segment + 1) / roundSegments * Math.PI * 2;
                    const first = worldToGl(
                        point[0] + Math.cos(firstAngle) * halfWidth,
                        point[1] + Math.sin(firstAngle) * halfWidth,
                        elevation
                    );
                    const second = worldToGl(
                        point[0] + Math.cos(secondAngle) * halfWidth,
                        point[1] + Math.sin(secondAngle) * halfWidth,
                        elevation
                    );
                    vertices.push(...center, ...first, ...second);
                }
            });
            if (!vertices.length) return;
            const color = path.color || [1, 0, 1, 0.95];
            gl.uniform4fv(pathUniforms.color, color);
            gl.bindBuffer(gl.ARRAY_BUFFER, self.pathBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
            gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 3);
        });
        gl.bindVertexArray(null);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
    }

    const iconTexture = gl.createTexture();
    const iconLayers = new Map();
    const iconLayerSize = 64;
    const iconLayerLimit = Math.min(256, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS));
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, iconTexture);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, iconLayerSize, iconLayerSize, iconLayerLimit);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    function iconLayer(url) {
        if (iconLayers.has(url)) return iconLayers.get(url);
        const layer = iconLayers.size + 1; // layer zero is the blank icon
        if (layer >= iconLayerLimit) return 0;
        iconLayers.set(url, layer);
        const image = new Image();
        image.crossOrigin = "anonymous";
        image.onload = function() {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = iconLayerSize;
            const context = canvas.getContext("2d");
            const inset = iconLayerSize * 2 / 24;
            const size = iconLayerSize - 2 * inset;
            context.drawImage(image, inset, inset, size, size);
            const pixels = context.getImageData(0, 0, iconLayerSize, iconLayerSize).data;
            const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, iconTexture);
            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, iconLayerSize, iconLayerSize, 1,
                gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(pixels.buffer));
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
            that.render();
        };
        image.onerror = function() {
            console.warn("Could not load a 3D place icon", url);
        };
        image.src = url;
        return layer;
    }

    const markerDepthPull = 0.08;

    function markerLift(pitch, maxPitch) {
        // At the steepest angle, center the marker on its location. At the horizon,
        // raise it by half its height so the bottom marks the location.
        const top = Math.cos(maxPitch);
        return 0.5 * Math.max(0, (Math.cos(pitch) - top) / (1 - top));
    }

    function renderMarkers(matrix, eye) {
        const lift = markerLift(self.pitch, self.maxPitch);
        const iconSize = 24 * (1 + clamp(self.z, 0, 9) / 9) * Math.min(2, window.devicePixelRatio || 1);
        self.ctx.clearRect(0, 0, self.width, self.height);
        const markers = [];
        self.currentLandmarks.concat(self.iconLandmarks || []).forEach(function(landmark) {
            if (landmark.igCoordinates === null) return;
            const [x, y] = landmark.igCoordinates;
            const rawElevation = sampleElevation(x, y);
            if (rawElevation === null) return;
            const elevation = Math.max(0, rawElevation);
            const position = worldToGl(x, y, elevation + 0.8);
            const point = transformPoint(matrix, position);
            if (point[2] < -1 || point[2] > 1) return;
            const sx = (point[0] * 0.5 + 0.5) * self.width;
            const size = landmark.icon ? iconSize : 24;
            const sy = (-point[1] * 0.5 + 0.5) * self.height - lift * size;
            if (sx < -size || sx > self.width + size || sy < -size || sy > self.height + size) return;
            const delta = subtract(position, eye);
            markers.push({
                color: markerColor(landmark.color),
                distance: dot(delta, delta),
                landmark: landmark,
                position: position,
                depth: transformPoint(matrix, add(position, scale(subtract(eye, position), markerDepthPull)))[2],
                size: size,
                x: sx,
                y: sy,
            });
        });
        markers.sort(function(a, b) {
            return Number(Boolean(a.landmark.selected)) - Number(Boolean(b.landmark.selected)) || b.distance - a.distance;
        });
        const instances = new Float32Array(markers.length * 10);
        markers.forEach(function(marker, index) {
            const offset = index * 10;
            const landmark = marker.landmark;
            instances.set(marker.position, offset);
            instances.set(marker.color, offset + 3);
            instances[offset + 6] = landmark.icon ? iconLayer(landmark.icon) : -1;
            instances[offset + 7] = landmark.iconMode || 0;
            instances[offset + 8] = !landmark.icon || landmark.selected ? 1 : 0;
            instances[offset + 9] = marker.size;
        });
        gl.bindBuffer(gl.ARRAY_BUFFER, self.markerInstanceBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, instances, gl.DYNAMIC_DRAW);
        gl.useProgram(markerProgram);
        gl.uniformMatrix4fv(markerUniforms.matrix, false, matrix);
        gl.uniform2f(markerUniforms.viewport, self.width, self.height);
        gl.uniform1f(markerUniforms.lift, lift);
        gl.uniform3fv(markerUniforms.eye, eye);
        gl.uniform1f(markerUniforms.depthPull, markerDepthPull);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, iconTexture);
        gl.uniform1i(markerUniforms.icons, 0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.bindVertexArray(self.markerVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, markers.length);
        gl.bindVertexArray(null);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        self.visibleMarkers = markers;
    }

    that.get = function() {
        return {
            focused: self.focused,
            isAnimating: false,
            l: self.l,
            selected: self.l,
            targetX: self.target[0],
            targetY: -self.target[2],
            targetZ: self.z,
            tileSet: self.tileSet,
            v: self.v,
            x: self.target[0],
            y: -self.target[2],
            z: self.z,
        };
    };
    that.set = function(values) {
        values = values || {};
        const previousVersion = self.v;
        const previousTileSet = self.tileSet;
        if ("colorScheme" in values) {
            self.colorScheme = values.colorScheme;
            self.loading.classList.toggle("grayscale", self.colorScheme == "grayscale");
        }
        if ("focused" in values) self.focused = values.focused;
        if ("showBuildings" in values) self.showBuildings = values.showBuildings;
        if ("iconLandmarks" in values) self.iconLandmarks = values.iconLandmarks;
        if ("landmarks" in values) self.landmarks = values.landmarks;
        if ("paths" in values) self.paths = values.paths;
        if ("currentLandmarks" in values) {
            self.currentLandmarks = values.currentLandmarks;
        } else if ("landmarks" in values) {
            self.currentLandmarks = self.landmarks.slice();
        }
        if ("selected" in values) self.l = values.selected;
        if ("v" in values) self.v = values.v;
        if ("tileSet" in values) self.tileSet = values.tileSet;
        if (self.v !== previousVersion || self.tileSet !== previousTileSet) {
            updateBackground();
            invalidateTerrain();
        }
        if ("x" in values || "y" in values || "z" in values) {
            that.setTarget(
                "x" in values ? values.x : self.target[0],
                "y" in values ? values.y : -self.target[2],
                "z" in values ? values.z : self.z,
                true
            );
        } else {
            that.render();
        }
        return that;
    };
    that.addEventListener = function() {
        self.element.addEventListener.apply(self.element, arguments);
    };
    that.removeEventListener = function() {
        self.element.removeEventListener.apply(self.element, arguments);
    };
    that.show = function() {
        self.visible = true;
        self.element.style.display = "block";
        that.onResize(false);
        ensureLoaded().then(that.render);
        if (self.showBuildings && self.v === 6 && !self.wireframePromise) {
            loadWireframes(self.v).then(that.render).catch(function(error) {
                console.warn("Could not load building geometry", error);
            });
        }
    };
    that.hide = function() {
        self.visible = false;
        self.element.style.display = "none";
    };
    that.setTarget = function(x, y, z, immediate) {
        self.target[0] = x;
        self.target[2] = -y;
        self.z = z;
        syncDistanceFromZ();
        clampTarget();
        that.render();
        emitMapChange(immediate);
    };
    that.selectLandmark = function(id) {
        self.l = id;
        that.render();
    };
    that.onResize = function(render) {
        const rect = self.element.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const width = Math.max(1, Math.floor(rect.width * dpr));
        const heightValue = Math.max(1, Math.floor(rect.height * dpr));
        if (self.scene.width !== width || self.scene.height !== heightValue) {
            self.scene.width = width;
            self.scene.height = heightValue;
            self.overlay.width = width;
            self.overlay.height = heightValue;
            self.width = width;
            self.height = heightValue;
            if (render !== false) that.render();
        }
    };
    that.render = function() {
        if (!self.visible || !self.loaded || !self.surfaceDefinition) return;
        if (self.renderPending) return;
        self.renderPending = true;
        requestAnimationFrame(function() {
            self.renderPending = false;
            that.onResize(false);
            const matrix = viewProjection();
            const eye = cameraEye();
            const definition = self.surfaceDefinition;
            const background = definition.background;
            const grayscale = self.colorScheme == "grayscale" ? 1 : 0;
            const backgroundLuminance = (
                background[0] * 0.2126
                + background[1] * 0.7152
                + background[2] * 0.0722
            ) / 255;
            gl.viewport(0, 0, self.width, self.height);
            gl.clearColor(
                grayscale ? backgroundLuminance : background[0] / 255,
                grayscale ? backgroundLuminance : background[1] / 255,
                grayscale ? backgroundLuminance : background[2] / 255,
                1
            );
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            gl.disable(gl.CULL_FACE);
            gl.enable(gl.POLYGON_OFFSET_FILL);
            gl.useProgram(terrainProgram);
            gl.uniform2f(uniforms.heightWorldMin, height.minX, height.minY);
            gl.uniform2f(uniforms.heightWorldSize, height.sizeX, height.sizeY);
            gl.uniform2f(uniforms.texel, 1 / height.width, 1 / height.height);
            gl.uniform1f(uniforms.metersPerValue, height.metersPerValue);
            gl.uniform1f(uniforms.elevationOffset, height.elevationOffset);
            gl.uniform1f(uniforms.pixelMeters, height.pixelMeters);
            gl.uniform3fv(uniforms.eye, eye);
            gl.uniform1f(uniforms.ambient, self.ambient);
            gl.uniform1f(uniforms.grayscale, grayscale);
            gl.uniform1f(uniforms.specular, self.specular);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, self.heightTexture);
            gl.uniform1i(uniforms.height, 0);
            gl.bindVertexArray(self.vao);
            gl.polygonOffset(0, 0);
            drawBackgroundTerrain(matrix);
            gl.clear(gl.DEPTH_BUFFER_BIT);
            self.renderFrame++;
            const detailZ = currentTileZ();
            const detailRadius = clamp(self.distance * 0.45, 600, 2400);
            requestTilePyramid(
                detailZ,
                detailRadius,
                self.maxTilesPerLayer,
                eye
            );
            gl.polygonOffset(-0.35, -1);
            currentTileCover(detailZ).forEach(function(tile) {
                tile.source.lastUsed = self.renderFrame;
                drawTile(tile, matrix);
            });
            gl.bindVertexArray(null);
            gl.disable(gl.POLYGON_OFFSET_FILL);
            evictTiles();
            if (self.showBuildings) renderWireframes(matrix);
            renderPaths(matrix);
            renderMarkers(matrix, eye);
            self.element.dispatchEvent(new CustomEvent("maprender"));
        });
    };

    self.onWheel = function(event) {
        event.preventDefault();
        self.focused = true;
        const before = groundPoint(event.clientX, event.clientY);
        const changed = applyNavigationChange(function() {
            self.z -= event.deltaY * 0.005;
            syncDistanceFromZ();
            const after = before && groundPoint(event.clientX, event.clientY);
            if (before && after) {
                self.target[0] += before[0] - after[0];
                self.target[2] += before[2] - after[2];
            }
        });
        if (changed) {
            that.render();
            emitMapChange(false);
            scheduleMapChangeEnd();
        }
    };
    self.onMousedown = function(event) {
        self.focused = true;
        const hit = that.markerAt(event.clientX, event.clientY);
        if (hit) {
            const icon = Boolean(hit.landmark.icon);
            if (!icon && hit.landmark.id != self.l) {
                that.selectLandmark(hit.landmark.id);
            }
            self.element.dispatchEvent(new CustomEvent("select", {
                detail: {id: hit.landmark.id, icon, metaKey: event.metaKey}
            }));
            return;
        }
        const startX = event.clientX;
        const startY = event.clientY;
        let lastX = event.clientX;
        let lastY = event.clientY;
        let dragGround = groundPoint(event.clientX, event.clientY);
        let dragging = false;
        function onMousemove(moveEvent) {
            if (!dragging && Math.hypot(
                moveEvent.clientX - startX,
                moveEvent.clientY - startY
            ) <= self.clickMoveTolerance) return;
            dragging = true;
            self.element.classList.add("dragging");
            const dx = moveEvent.clientX - lastX;
            const dy = moveEvent.clientY - lastY;
            lastX = moveEvent.clientX;
            lastY = moveEvent.clientY;
            const changed = applyNavigationChange(function() {
                if (moveEvent.metaKey || moveEvent.ctrlKey) {
                    self.yaw -= dx * 0.006;
                    self.pitch += dy * 0.004;
                    dragGround = groundPoint(moveEvent.clientX, moveEvent.clientY);
                } else {
                    const current = dragGround && groundPoint(moveEvent.clientX, moveEvent.clientY);
                    if (current) {
                        self.target[0] += dragGround[0] - current[0];
                        self.target[2] += dragGround[2] - current[2];
                    } else {
                        const amount = self.distance / Math.max(self.width, self.height);
                        panBy(-dx * amount * 1.6, -dy * amount * 1.6);
                    }
                }
            });
            if (changed) {
                that.render();
                emitMapChange(false);
            }
        }
        function onMouseup() {
            self.element.classList.remove("dragging");
            document.removeEventListener("mousemove", onMousemove);
            document.removeEventListener("mouseup", onMouseup);
            if (dragging) emitMapChange(true);
        }
        document.addEventListener("mousemove", onMousemove);
        document.addEventListener("mouseup", onMouseup);
    };
    that.markerAt = function(clientX, clientY, ground) {
        const rect = self.overlay.getBoundingClientRect();
        const x = (clientX - rect.left) * self.width / rect.width;
        const y = (clientY - rect.top) * self.height / rect.height;
        let terrainDepth;
        for (let i = self.visibleMarkers.length - 1; i >= 0; i--) {
            const marker = self.visibleMarkers[i];
            const corner = marker.landmark.icon ? marker.size * 4 / 24 : marker.size / 2;
            const inset = marker.size / 2 - corner;
            const dx = Math.max(0, Math.abs(marker.x - x) - inset);
            const dy = Math.max(0, Math.abs(marker.y - y) - inset);
            if (Math.hypot(dx, dy) > corner) continue;
            if (terrainDepth === undefined) {
                if (ground === undefined) ground = terrainPoint(clientX, clientY);
                terrainDepth = ground
                    ? transformPoint(viewProjection(), worldToGl(ground.x, ground.y, ground.z))[2]
                    : Infinity;
            }
            if (marker.depth <= terrainDepth) return marker;
        }
        return null;
    };
    self.onMousemove = function(event) {
        if (self.element.classList.contains("dragging")) return;
        self.mousePosition = [event.clientX, event.clientY];
        if (self.mousemoveFrame !== null) return;
        self.mousemoveFrame = requestAnimationFrame(function() {
            self.mousemoveFrame = null;
            if (!self.mousePosition) return;
            const [clientX, clientY] = self.mousePosition;
            const point = terrainPoint(clientX, clientY);
            self.element.classList.toggle(
                "marker-hover",
                Boolean(that.markerAt(clientX, clientY, point))
            );
            self.element.dispatchEvent(new CustomEvent("mapmousemove", {
                detail: point || {x: null, y: null, z: null},
            }));
        });
    };
    self.onMouseleave = function() {
        self.mousePosition = null;
        self.element.classList.remove("marker-hover");
        self.element.dispatchEvent(new CustomEvent("mapmousemove", {
            detail: {x: null, y: null, z: null},
        }));
    };
    self.updateKeyboardNavigation = function(timestamp) {
        if (self.keyboardFrame === null) return;
        const factor = self.keyboardTimestamp === null
            ? 1
            : Math.min((timestamp - self.keyboardTimestamp) / (1000 / 60), 2);
        self.keyboardTimestamp = timestamp;
        const step = self.distance * 0.018 * factor;
        const zoomStep = 0.025 * factor;
        const rotateStep = 0.026 * factor;
        const pitchStep = 0.018 * factor;
        let dirty = false;
        const changed = applyNavigationChange(function() {
            if (self.keys.w || self.keys.W) { panBy(0, -step); dirty = true; }
            if (self.keys.s || self.keys.S) { panBy(0, step); dirty = true; }
            if (self.keys.a || self.keys.A) { panBy(-step, 0); dirty = true; }
            if (self.keys.d || self.keys.D) { panBy(step, 0); dirty = true; }
            if (self.keys.q || self.keys.Q) { self.z -= zoomStep; dirty = true; }
            if (self.keys.e || self.keys.E) { self.z += zoomStep; dirty = true; }
            if (self.keys.ArrowLeft) { self.yaw += rotateStep; dirty = true; }
            if (self.keys.ArrowRight) { self.yaw -= rotateStep; dirty = true; }
            if (self.keys.ArrowUp) { self.pitch -= pitchStep; dirty = true; }
            if (self.keys.ArrowDown) { self.pitch += pitchStep; dirty = true; }
            if (self.keys["-"]) { self.z -= zoomStep; dirty = true; }
            if (self.keys["="]) { self.z += zoomStep; dirty = true; }
            syncDistanceFromZ();
        });
        if (dirty && changed) {
            that.render();
            emitMapChange(false);
        }
        self.keyboardFrame = requestAnimationFrame(self.updateKeyboardNavigation);
    };
    self.onKeydown = function(event) {
        if (!self.focused || event.altKey || event.ctrlKey || event.metaKey) return;
        const active = document.activeElement;
        if (active && active.matches("input, textarea, [contenteditable]")) return;
        if ("01234567".includes(event.key)) {
            that.setTarget(self.target[0], -self.target[2], Number(event.key), true);
        } else if ([
            "-", "=", "w", "a", "s", "d", "q", "e",
            "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp",
        ].includes(event.key)) {
            event.preventDefault();
            self.keys[event.key] = true;
            if (self.keyboardFrame === null) {
                self.keyboardTimestamp = null;
                self.keyboardFrame = requestAnimationFrame(self.updateKeyboardNavigation);
            }
        } else if (event.key === "Escape" && self.l) {
            that.selectLandmark(null);
            self.element.dispatchEvent(new CustomEvent("select", {detail: {id: null}}));
        }
    };
    self.onKeyup = function(event) {
        if (!(event.key in self.keys)) return;
        self.keys[event.key] = false;
        if (!Object.values(self.keys).some(Boolean) && self.keyboardFrame !== null) {
            cancelAnimationFrame(self.keyboardFrame);
            self.keyboardFrame = null;
            self.keyboardTimestamp = null;
            emitMapChange(true);
        }
    };

    window.addEventListener("resize", function() { that.onResize(); });
    document.addEventListener("keydown", self.onKeydown);
    document.addEventListener("keyup", self.onKeyup);
    self.element.addEventListener("mousedown", self.onMousedown);
    self.element.addEventListener("mouseleave", self.onMouseleave);
    self.element.addEventListener("mousemove", self.onMousemove);
    self.element.addEventListener("wheel", self.onWheel, {passive: false});
    clampTarget();
    that.hide();

    return that;
};

gtadb.Map3D.supports = function(v, tileSet) {
    if (v === 6 && ["dupzor,51", "yanis,15"].includes(tileSet)) return false;
    return Boolean(map3d6TextureDefinition(v, tileSet));
};
