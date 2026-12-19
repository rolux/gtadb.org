(function() {
    "use strict";

    // The tile pass from Map GTADB: a screen-space quad and a texture cache.
    gtadb.createTileRenderer2D = function(map) {
        const canvas = document.createElement("canvas");
        canvas.className = "gpu-tiles";
        canvas.setAttribute("aria-hidden", "true");
        const gl = canvas.getContext("webgl2", {alpha: true, antialias: false});
        if (!gl) return null;

        function shader(type, source) {
            const result = gl.createShader(type);
            gl.shaderSource(result, source);
            gl.compileShader(result);
            if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(result));
            return result;
        }

        const program = gl.createProgram();
        const vertex = shader(gl.VERTEX_SHADER, `#version 300 es
            precision highp float;
            uniform vec2 viewport;
            uniform vec4 rect;
            uniform vec4 source;
            out vec2 uv;
            const vec2 corners[6] = vec2[6](vec2(0,0),vec2(1,0),vec2(0,1),vec2(0,1),vec2(1,0),vec2(1,1));
            void main() {
                vec2 corner = corners[gl_VertexID];
                gl_Position = vec4((rect.xy + corner * rect.zw) / viewport * vec2(2,-2) + vec2(-1,1),0,1);
                uv = source.xy + corner * source.zw;
            }`);
        const fragment = shader(gl.FRAGMENT_SHADER, `#version 300 es
            precision highp float;
            in vec2 uv;
            uniform sampler2D image;
            out vec4 result;
            void main() { result = texture(image, uv); }`);
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
        const uniforms = Object.fromEntries(["viewport", "rect", "source", "image"].map(name => [name, gl.getUniformLocation(program, name)]));
        const textures = new Map();
        let frame = 0;

        function textureFor(image) {
            let entry = textures.get(image);
            if (!entry) {
                const texture = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
                entry = {texture, frame};
                textures.set(image, entry);
            }
            entry.frame = frame;
            return entry.texture;
        }

        return {
            canvas,
            begin() {
                frame++;
                const scale = Math.min(2, window.devicePixelRatio || 1);
                const width = Math.round(map.canvas.width * scale);
                const height = Math.round(map.canvas.height * scale);
                if (canvas.width !== width) canvas.width = width;
                if (canvas.height !== height) canvas.height = height;
                gl.viewport(0, 0, width, height);
                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT);
                gl.useProgram(program);
                gl.activeTexture(gl.TEXTURE0);
                gl.uniform1i(uniforms.image, 0);
                gl.uniform2f(uniforms.viewport, map.canvas.width, map.canvas.height);
            },
            draw(image, source, rect) {
                const width = image.naturalWidth;
                const height = image.naturalHeight;
                const uv = source ? [source[0] / width, source[1] / height, source[2] / width, source[3] / height] : [0, 0, 1, 1];
                gl.bindTexture(gl.TEXTURE_2D, textureFor(image));
                gl.uniform4fv(uniforms.source, uv);
                gl.uniform4fv(uniforms.rect, rect);
                gl.drawArrays(gl.TRIANGLES, 0, 6);
            },
            end() {
                if (textures.size <= 256) return;
                const stale = [...textures].filter(([, entry]) => entry.frame !== frame)
                    .sort((a, b) => a[1].frame - b[1].frame);
                for (const [image, entry] of stale) {
                    gl.deleteTexture(entry.texture);
                    textures.delete(image);
                    if (textures.size <= 256) break;
                }
            },
        };
    };
})();
