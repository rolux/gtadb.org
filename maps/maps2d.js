// GPU 2D renderer. Load maps2d.js instead of maps.js; the public Maps API is unchanged.
(function() {
    "use strict";
    window.gtadb = window.gtadb || {};
    window.gtadb.createWebGPU2D = async function(map) {
        if (!navigator.gpu) return null;
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter) return null;
        const device = await adapter.requestDevice();
        const canvas = document.createElement("canvas");
        canvas.className = "gpu-marker-canvas";
        Object.assign(canvas.style, {position:"absolute",inset:"0",width:"100%",height:"100%",pointerEvents:"none"});
        const context = canvas.getContext("webgpu");
        const format = navigator.gpu.getPreferredCanvasFormat();
        context.configure({device,format,alphaMode:"premultiplied"});
        const module = device.createShaderModule({code: `
            struct View { center: vec2f, viewport: vec2f, ppm: f32, selected: f32, pad: vec2f }
            @group(0) @binding(0) var<uniform> view: View;
            const corners = array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1));
            struct PinOut { @builtin(position) position: vec4f, @location(0) local: vec2f, @location(1) @interpolate(flat) color: vec3f, @location(2) @interpolate(flat) circle: f32 }
            @vertex fn pinVertex(@builtin(vertex_index) vertex: u32, @location(0) point: vec2f, @location(1) color: vec3f, @location(2) index: f32) -> PinOut {
                var out: PinOut;
                out.local = corners[vertex] * 8.0;
                let rotated = vec2f(out.local.x-out.local.y,out.local.x+out.local.y) * 0.70710678118;
                // pin: the tip at the point; circle (view.pad.x = 1): the center at the point
                let screen = (point-view.center)*vec2f(1,-1)*view.ppm + select(vec2f(0,-11.314),vec2f(0),view.pad.x>0.5) + rotated;
                out.position = vec4f(screen/view.viewport*vec2f(2,-2),0,1);
                if (index == view.selected) { out.position = vec4f(3,3,0,1); }
                out.color = color;
                out.circle = view.pad.x;
                return out;
            }
            @fragment fn pinFragment(in: PinOut) -> @location(0) vec4f {
                let radius = select(8.0,0.0,in.local.x>0.0 && in.local.y>0.0 && in.circle<0.5);
                let q = abs(in.local)-vec2f(8)+radius;
                let distance = min(max(q.x,q.y),0.0)+length(max(q,vec2f(0)))-radius;
                let aa = max(fwidth(distance),0.25);
                let alpha = 1.0-smoothstep(-aa,aa,distance);
                let fill = 1.0-smoothstep(-1.0-aa,-1.0+aa,distance);
                return vec4f(mix(vec3f(1),in.color,fill)*alpha,alpha);
            }
            struct TileOut { @builtin(position) position: vec4f, @location(0) uv: vec2f }
            @group(1) @binding(0) var tileSampler: sampler;
            @group(1) @binding(1) var tileTexture: texture_2d<f32>;
            @vertex fn tileVertex(@builtin(vertex_index) vertex: u32, @location(0) rect: vec4f, @location(1) source: vec4f) -> TileOut {
                var out: TileOut;
                let corner = (corners[vertex]+1.0)*0.5;
                let screen = rect.xy+corner*rect.zw;
                out.position = vec4f((screen/view.viewport*2.0-1.0)*vec2f(1,-1),0,1);
                out.uv = source.xy+corner*source.zw;
                return out;
            }
            @fragment fn tileFragment(in: TileOut) -> @location(0) vec4f {
                return textureSample(tileTexture,tileSampler,in.uv);
            }
        `});
        const compilation = await module.getCompilationInfo();
        const errors = compilation.messages.filter(function(message) {return message.type==="error";});
        if (errors.length) { device.destroy(); throw new Error(errors.map(function(message) {return message.message;}).join("\n")); }
        const blend = {color:{srcFactor:"one",dstFactor:"one-minus-src-alpha"},alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"}};
        const viewLayout = device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX,buffer:{type:"uniform"}}]});
        const textureLayout = device.createBindGroupLayout({entries:[
            {binding:0,visibility:GPUShaderStage.FRAGMENT,sampler:{type:"filtering"}},
            {binding:1,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:"float"}}
        ]});
        const markerPipeline = await device.createRenderPipelineAsync({
            layout:device.createPipelineLayout({bindGroupLayouts:[viewLayout]}),
            vertex:{module,entryPoint:"pinVertex",buffers:[{arrayStride:24,stepMode:"instance",attributes:[
                {shaderLocation:0,offset:0,format:"float32x2"},{shaderLocation:1,offset:8,format:"float32x3"},{shaderLocation:2,offset:20,format:"float32"}
            ]}]},fragment:{module,entryPoint:"pinFragment",targets:[{format,blend}]},primitive:{topology:"triangle-list"}
        });
        const tilePipeline = await device.createRenderPipelineAsync({
            layout:device.createPipelineLayout({bindGroupLayouts:[viewLayout,textureLayout]}),
            vertex:{module,entryPoint:"tileVertex",buffers:[{arrayStride:32,stepMode:"instance",attributes:[
                {shaderLocation:0,offset:0,format:"float32x4"},{shaderLocation:1,offset:16,format:"float32x4"}
            ]}]},fragment:{module,entryPoint:"tileFragment",targets:[{format}]},primitive:{topology:"triangle-list"}
        });
        const uniform = device.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
        const viewGroup = device.createBindGroup({layout:viewLayout,entries:[{binding:0,resource:{buffer:uniform}}]});
        const sampler = device.createSampler({magFilter:"linear",minFilter:"linear"});
        let markerBuffer = null, markerCapacity = 0, count = 0;
        let tileBuffer = null, tileCapacity = 0, frame = 0;
        const textures = new Map();
        function textureFor(image) {
            let entry = textures.get(image);
            if (!entry) {
                const texture = device.createTexture({size:[image.naturalWidth,image.naturalHeight],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
                device.queue.copyExternalImageToTexture({source:image},{texture},[image.naturalWidth,image.naturalHeight]);
                const bindGroup = device.createBindGroup({layout:textureLayout,entries:[{binding:0,resource:sampler},{binding:1,resource:texture.createView()}]});
                entry={texture,bindGroup,used:frame};textures.set(image,entry);
            }
            entry.used=frame;
            return entry;
        }
        const backend = {
            canvas,device,
            setData:function(data) {
                count=data.length/6;
                if (data.byteLength>markerCapacity || !markerBuffer) {
                    if (markerBuffer) markerBuffer.destroy();
                    markerCapacity=Math.max(24,data.byteLength);
                    markerBuffer=device.createBuffer({size:markerCapacity,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
                }
                if (data.length) device.queue.writeBuffer(markerBuffer,0,data);
            },
            render:function(tiles,selected) {
                const ratio=window.devicePixelRatio||1;
                const width=Math.round(map.canvas.width*ratio),height=Math.round(map.canvas.height*ratio);
                if (canvas.width!==width || canvas.height!==height) {canvas.width=width;canvas.height=height;}
                frame++;
                device.queue.writeBuffer(uniform,0,new Float32Array([map.x,map.y,map.canvas.width,map.canvas.height,1/map.getMppx(),selected,map.markerStyle=="circle"?1:0,0]));
                const data=new Float32Array(tiles.length*8);
                tiles.forEach(function(tile,index) {data.set(tile.rect.concat(tile.uv),index*8);});
                if (!tileBuffer || data.byteLength>tileCapacity) {
                    if (tileBuffer) tileBuffer.destroy();
                    tileCapacity=Math.max(32,data.byteLength);
                    tileBuffer=device.createBuffer({size:tileCapacity,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
                }
                if (data.length) device.queue.writeBuffer(tileBuffer,0,data);
                const entries=tiles.map(function(tile) {return textureFor(tile.image);});
                const encoder=device.createCommandEncoder();
                const pass=encoder.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),clearValue:{r:0,g:0,b:0,a:0},loadOp:"clear",storeOp:"store"}]});
                pass.setBindGroup(0,viewGroup);
                if (tiles.length) {
                    pass.setPipeline(tilePipeline);pass.setVertexBuffer(0,tileBuffer);
                    entries.forEach(function(entry,index) {pass.setBindGroup(1,entry.bindGroup);pass.draw(6,1,0,index);});
                }
                if (count) {
                    pass.setPipeline(markerPipeline);pass.setVertexBuffer(0,markerBuffer);pass.draw(6,count);
                }
                pass.end();device.queue.submit([encoder.finish()]);
                if (textures.size>256) {
                    const stale=Array.from(textures.entries()).filter(function(pair){return pair[1].used!==frame;}).sort(function(a,b){return a[1].used-b[1].used;});
                    for (const [image,entry] of stale) {if(textures.size<=256)break;entry.texture.destroy();textures.delete(image);}
                }
            }
        };
        return backend;
    };
})();

(function() {
    "use strict";

    const vertexSource = `#version 300 es
        precision highp float;
        layout(location=0) in vec2 corner;
        layout(location=1) in vec2 position;
        layout(location=2) in vec3 color;
        layout(location=3) in float index;
        uniform vec2 center;
        uniform vec2 viewport;
        uniform float pixelsPerMeter;
        uniform float selected;
        uniform float circle;
        out vec2 local;
        flat out vec3 fillColor;
        flat out float circleStyle;
        void main() {
            local = corner * 8.0;
            vec2 rotated = vec2(local.x-local.y, local.x+local.y) * 0.70710678118;
            vec2 screen = (position-center) * vec2(1.0,-1.0) * pixelsPerMeter;
            screen += (circle > 0.5 ? vec2(0.0) : vec2(0.0,-11.314)) + rotated;   // pin: tip at the point; circle: center
            gl_Position = vec4(screen / viewport * vec2(2.0,-2.0),0.0,1.0);
            if (index == selected) gl_Position = vec4(3.0,3.0,0.0,1.0);
            fillColor = color;
            circleStyle = circle;
        }`;
    const fragmentSource = `#version 300 es
        precision highp float;
        in vec2 local;
        flat in vec3 fillColor;
        flat in float circleStyle;
        out vec4 result;
        void main() {
            float radius = local.x > 0.0 && local.y > 0.0 && circleStyle < 0.5 ? 0.0 : 8.0;
            vec2 q = abs(local) - vec2(8.0) + radius;
            float distance = min(max(q.x,q.y),0.0) + length(max(q,0.0)) - radius;
            float aa = max(fwidth(distance),0.25);
            float alpha = 1.0-smoothstep(-aa,aa,distance);
            float fill = 1.0-smoothstep(-1.0-aa,-1.0+aa,distance);
            result = vec4(mix(vec3(1.0),fillColor,fill)*alpha,alpha);
        }`;

    // dx, dy: pixels from the landmark (y down). circle: a circle of radius 8 around it; else the pin above it
    function pinContains(dx, dy, circle) {
        if (circle) return Math.hypot(dx, dy) <= 8;
        const x = (dx + dy + 11.314) * Math.SQRT1_2;
        const y = (-dx + dy + 11.314) * Math.SQRT1_2;
        const radius = x > 0 && y > 0 ? 0 : 8;
        const qx = Math.abs(x) - 8 + radius;
        const qy = Math.abs(y) - 8 + radius;
        return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) <= radius;
    }

    function createLayer(map) {
        const canvas = document.createElement("canvas");
        canvas.className = "gpu-marker-canvas";
        Object.assign(canvas.style, {position:"absolute",inset:"0",width:"100%",height:"100%",pointerEvents:"none"});
        const gl = canvas.getContext("webgl2", {alpha: true, antialias: true, premultipliedAlpha: true});
        if (!gl) return null;
        function shader(type, source) {
            const result = gl.createShader(type);
            gl.shaderSource(result, source);
            gl.compileShader(result);
            if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(result));
            return result;
        }
        const tileProgram = gl.createProgram();
        gl.attachShader(tileProgram, shader(gl.VERTEX_SHADER, `#version 300 es
            precision highp float;
            layout(location=0) in vec2 corner;
            uniform vec2 viewport;
            uniform vec4 rect;
            uniform vec4 source;
            out vec2 uv;
            void main() {
                vec2 point=(corner+1.0)*0.5;
                gl_Position=vec4((rect.xy+point*rect.zw)/viewport*vec2(2.0,-2.0)+vec2(-1.0,1.0),0.0,1.0);
                uv=source.xy+point*source.zw;
            }`));
        gl.attachShader(tileProgram, shader(gl.FRAGMENT_SHADER, `#version 300 es
            precision highp float;
            in vec2 uv;
            uniform sampler2D image;
            out vec4 result;
            void main() { result=texture(image,uv); }`));
        gl.linkProgram(tileProgram);
        if (!gl.getProgramParameter(tileProgram,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(tileProgram));
        const tileUniforms={};
        for (const name of ["viewport","rect","source","image"]) tileUniforms[name]=gl.getUniformLocation(tileProgram,name);
        let tileCommands=[], tileFrame=0, webgpu=null, markerData=new Float32Array();
        const textures=new Map();
        function drawTiles() {
            tileFrame++;
            gl.useProgram(tileProgram);
            gl.uniform2f(tileUniforms.viewport,map.canvas.width,map.canvas.height);
            gl.uniform1i(tileUniforms.image,0);
            gl.activeTexture(gl.TEXTURE0);
            gl.disable(gl.BLEND);
            for (const tile of tileCommands) {
                let entry=textures.get(tile.image);
                if (!entry) {
                    const texture=gl.createTexture();
                    gl.bindTexture(gl.TEXTURE_2D,texture);
                    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
                    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,tile.image);
                    entry={texture,used:tileFrame};textures.set(tile.image,entry);
                }
                entry.used=tileFrame;
                gl.bindTexture(gl.TEXTURE_2D,entry.texture);
                gl.uniform4fv(tileUniforms.rect,tile.rect);
                gl.uniform4fv(tileUniforms.source,tile.uv);
                gl.drawArrays(gl.TRIANGLES,0,6);
            }
            if (textures.size>256) {
                const stale=Array.from(textures.entries()).filter(function(pair){return pair[1].used!==tileFrame;}).sort(function(a,b){return a[1].used-b[1].used;});
                for (const [image,entry] of stale) {if(textures.size<=256)break;gl.deleteTexture(entry.texture);textures.delete(image);}
            }
        }
        const program = gl.createProgram();
        gl.attachShader(program, shader(gl.VERTEX_SHADER, vertexSource));
        gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragmentSource));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const corners = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, corners);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        for (const [location, size, offset] of [[1,2,0],[2,3,8],[3,1,20]]) {
            gl.enableVertexAttribArray(location);
            gl.vertexAttribPointer(location, size, gl.FLOAT, false, 24, offset);
            gl.vertexAttribDivisor(location, 1);
        }
        const uniforms = {};
        for (const name of ["center", "viewport", "pixelsPerMeter", "selected", "circle"]) uniforms[name] = gl.getUniformLocation(program, name);
        map.markersLayer.prepend(canvas);
        const cellSize = 512;
        let records = [], byId = new Map(), grid = new Map(), hover = null, mouseDown = false;
        const pendingPositions = new Map();
        function positionOf(landmark) {
            return pendingPositions.get(landmark.id) || landmark.igCoordinates;
        }
        const stats = {renderer: "WebGL2", count: 0, draws: 0, uploads: 0, lastDrawMs: 0};
        window.gpuMarkerExperiment = stats;
        function ensureMarker(record) {
            map.addMarker(record.landmark);
            const element = map.markers[record.landmark.id];
            element.classList.add("gpu-marker-proxy");
            element.classList.toggle("selected", record.landmark.id === map.l);
            element.style.opacity = record.landmark.id === map.l ? "1" : "0";
            if (!element.classList.contains("dragging")) {
                const point = positionOf(record.landmark);
                const mppx = map.getMppx();
                element.style.left = (map.canvas.width / 2 + (point[0] - map.x) / mppx) + "px";
                element.style.top = (map.canvas.height / 2 + (map.y - point[1]) / mppx) + "px";
            }
            element.style.display = "block";
            element.style.backgroundColor = "#" + record.landmark.color;
            element.title = record.landmark.title;
            return element;
        }
        function cleanProxies() {
            for (const id of Object.keys(map.markers)) {
                if (!byId.has(id) || id !== map.l && id !== hover) map.removeMarker(id);
            }
        }
        function hit(clientX, clientY) {
            const rect = map.canvas.getBoundingClientRect();
            const x = clientX - rect.left, y = clientY - rect.top;
            const mppx = map.getMppx();
            const wx = map.x + (x - map.canvas.width / 2) * mppx;
            const wy = map.y - (y - map.canvas.height / 2) * mppx;
            const radius = 24 * mppx;
            let result = null;
            for (let gx = Math.floor((wx-radius)/cellSize); gx <= Math.floor((wx+radius)/cellSize); gx++) {
                for (let gy = Math.floor((wy-radius)/cellSize); gy <= Math.floor((wy+radius)/cellSize); gy++) {
                    for (const record of grid.get(gx + "," + gy) || []) {
                        const point = positionOf(record.landmark);
                        const dx = (wx - point[0]) / mppx;
                        const dy = (point[1] - wy) / mppx;
                        if (!pinContains(dx, dy, map.markerStyle == "circle")) continue;
                        if (record.landmark.id === map.l) return record;
                        if (!result || record.index > result.index) result = record;
                    }
                }
            }
            return result;
        }
        function pointer(event) {
            const record = hit(event.clientX, event.clientY);
            hover = record ? record.landmark.id : null;
            cleanProxies();
            return record ? ensureMarker(record) : map.markersLayer;
        }
        const layer = {
            setData: function(landmarks) {
                for (const landmark of landmarks) {
                    const pending = pendingPositions.get(landmark.id);
                    if (pending && landmark.igCoordinates && pending.every(function(value,index) {
                        return value === landmark.igCoordinates[index];
                    })) pendingPositions.delete(landmark.id);
                }
                records = landmarks.filter(function(item) { return item.igCoordinates; }).slice().sort(function(a,b) {
                    return positionOf(b)[1] - positionOf(a)[1];
                }).map(function(landmark,index) { return {landmark, index}; });
                byId = new Map(); grid = new Map();
                const data = new Float32Array(records.length * 6);
                records.forEach(function(record) {
                    const item = record.landmark, point = positionOf(item);
                    const color = parseInt(item.color,16);
                    data.set([point[0],point[1],(color>>16&255)/255,(color>>8&255)/255,(color&255)/255,record.index],record.index*6);
                    byId.set(item.id,record);
                    const key = Math.floor(point[0]/cellSize) + "," + Math.floor(point[1]/cellSize);
                    if (!grid.has(key)) grid.set(key,[]);
                    grid.get(key).push(record);
                });
                markerData=data;
                if (webgpu) webgpu.setData(data);
                gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
                stats.uploads++; stats.count = records.length;
                cleanProxies();
            },
            beginTiles: function() { tileCommands=[]; },
            drawTile: function(image, ...args) {
                const cropped=args.length===8;
                tileCommands.push({image,
                    rect:cropped ? args.slice(4) : args,
                    uv:cropped ? [args[0]/image.naturalWidth,args[1]/image.naturalHeight,args[2]/image.naturalWidth,args[3]/image.naturalHeight] : [0,0,1,1]
                });
            },
            render: function() {
                const start = performance.now();
                const ratio = window.devicePixelRatio || 1;
                const width = Math.round(map.canvas.width * ratio), height = Math.round(map.canvas.height * ratio);
                if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
                const selected = byId.get(map.l);
                if (webgpu) {
                    webgpu.render(tileCommands,selected ? selected.index : -1);
                } else {
                    gl.viewport(0,0,width,height);
                    gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
                    gl.bindVertexArray(vao);
                    drawTiles();
                    gl.useProgram(program);
                    gl.uniform2f(uniforms.center,map.x,map.y);
                    gl.uniform2f(uniforms.viewport,map.canvas.width,map.canvas.height);
                    gl.uniform1f(uniforms.pixelsPerMeter,1/map.getMppx());
                    gl.uniform1f(uniforms.selected,selected ? selected.index : -1);
                    gl.uniform1f(uniforms.circle,map.markerStyle=="circle" ? 1 : 0);
                    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
                    gl.drawArraysInstanced(gl.TRIANGLES,0,6,records.length);
                    gl.bindVertexArray(null);
                }
                if (selected) ensureMarker(selected);
                if (hover && hover !== map.l && byId.has(hover)) ensureMarker(byId.get(hover));
                cleanProxies();
                stats.draws++; stats.lastDrawMs = performance.now()-start;
            },
            pointer: pointer,
            stageEdit: function(id, point) {
                pendingPositions.set(id, point.slice());
                layer.setData(records.map(function(record) { return record.landmark; }));
                layer.render();
            },
            select: function(id) {
                cleanProxies();
                const record = byId.get(id);
                if (record) ensureMarker(record);
                layer.render();
            },
            hit: hit,
            stats: stats
        };
        map.markersLayer.addEventListener("mousemove", function(event) {
            if (!mouseDown) pointer(event);
        });
        map.markersLayer.addEventListener("mouseleave", function() {
            if (!mouseDown) { hover = null; cleanProxies(); }
        });
        map.markersLayer.addEventListener("mousedown", function() { mouseDown = true; });
        document.addEventListener("mouseup", function() {
            mouseDown = false;
            requestAnimationFrame(function() { layer.render(); });
        });
        window.addEventListener("gpu-marker-edit-failed", function(event) {
            const pending = pendingPositions.get(event.detail.id);
            if (!pending || !pending.every(function(value,index) { return value === event.detail.value[index]; })) return;
            pendingPositions.delete(event.detail.id);
            layer.setData(records.map(function(record) { return record.landmark; }));
            layer.render();
        });
        canvas.addEventListener("webglcontextlost", function(event) {
            event.preventDefault();
            console.warn("GPU marker context lost. Reload with ?markers=dom to use HTML markers.");
        });
        if (window.gtadb.createWebGPU2D && new URLSearchParams(location.search).get("backend") !== "webgl") {
            window.gtadb.createWebGPU2D(map).then(function(backend) {
                if (!backend) return;
                webgpu=backend;
                webgpu.setData(markerData);
                map.markersLayer.prepend(backend.canvas);
                canvas.style.display="none";
                stats.renderer="WebGPU";
                backend.device.lost.then(function(info) {
                    if (webgpu!==backend) return;
                    webgpu=null;backend.canvas.remove();canvas.style.display="";
                    stats.renderer="WebGL2";
                    console.warn("WebGPU device lost; using WebGL2.",info.message);
                    layer.render();
                });
                backend.device.addEventListener("uncapturederror",function(event) {console.warn("WebGPU renderer:",event.error.message);});
                layer.render();
            }).catch(function(error) {console.warn("WebGPU initialization failed; using WebGL2.",error);});
        }
        return layer;
    }

    window.gtadb = window.gtadb || {};
    window.gtadb.GpuMarkerLayer = createLayer;
    window.gtadb.gpuPinContains = pinContains;
})();

// Map controls and shared 3D/Google Maps integration.
const _root_ = new URL(".", document.currentScript.src)
const _elevationRoot_ = "https://api.gtadb.org/data"

gtadb.Maps = function(options) {

    if (!(this instanceof gtadb.Maps)) {
        return new gtadb.Maps(options)
    }
    
    let that = this
    let self = {
        v: null,
        vs: [4, 5, 6],
        mapMode: "gta",
        mapModes: ["gta", "googlemaps"],
        dimension: "2d",
        dimensions: ["2d", "3d"],
        map3d: null,
        map3d6: null,
        mapW: 32768,
        mapH: 32768,
        minX: -16000,
        maxX: 16000,
        minY: -16000,
        maxY: 16000,
        minZ: 0,
        maxZ: 7,
        markerStyle: "pin",   // "pin" (anchored at its tip) or "circle" (anchored at its center)
        zeroX: 16384,
        zeroY: 16384,
        tileSize: 256,
        tileSetRanges: {
            "original": {
                0: [[1, 1], [2, 2]],
                1: [[3, 3], [4, 4]],
                2: [[6, 6], [9, 8]],
                3: [[13, 13], [18, 17]],
                4: [[27, 27], [37, 34]],
                5: [[54, 54], [75, 68]]
            },
            "elevation": {
                0: [[1, 1], [2, 2]],
                1: [[3, 3], [4, 4]],
                2: [[6, 6], [9, 8]],
                3: [[13, 13], [18, 17]],
                4: [[27, 27], [37, 34]],
                5: [[54, 54], [75, 68]]
            },
            "satellite": {
                0: [[1, 0], [2, 2]],
                1: [[2, 1], [5, 5]],
                2: [[5, 3], [10, 10]],
                3: [[11, 7], [20, 20]],
                4: [[23, 15], [41, 41]],
                5: [[47, 31], [83, 83]],
                6: [[95, 62], [166, 167]]
            },
            "hybrid": {
                0: [[1, 0], [2, 2]],
                1: [[2, 1], [5, 4]],
                2: [[5, 3], [11, 9]],
                3: [[10, 7], [22, 19]],
                4: [[20, 15], [45, 39]],
                5: [[41, 31], [90, 79]]
            },
            "terrain": {
                0: [[1, 0], [2, 2]],
                1: [[2, 1], [5, 5]],
                2: [[5, 3], [10, 10]],
                3: [[11, 7], [20, 20]],
                4: [[23, 15], [41, 41]],
                5: [[47, 31], [83, 83]],
                6: [[95, 62], [166, 167]]
            },
            "roadmap": {
                0: [[1, 0], [2, 2]],
                1: [[2, 1], [5, 4]],
                2: [[5, 3], [11, 9]],
                3: [[10, 7], [22, 19]],
                4: [[20, 15], [45, 39]],
                5: [[41, 31], [90, 79]]
            },
            "radar": {
                0: [[1, 0], [2, 2]],
                1: [[2, 1], [5, 5]],
                2: [[5, 3], [10, 10]],
                3: [[11, 7], [20, 20]],
                4: [[23, 15], [41, 41]],
                5: [[47, 31], [83, 83]],
                6: [[95, 62], [166, 167]]
            },
            "cyber,1":  {
                0: [[0, 0], [2, 3]],
                1: [[1, 1], [4, 6]],
                2: [[2, 2], [9, 12]],
                3: [[5, 5], [19, 24]],
                4: [[10, 10], [39, 49]],
                5: [[21, 21], [79, 99]]
            },
            "dupzor,51": {
                0: [[0, 0], [2, 2]],
                1: [[0, 1], [4, 5]],
                2: [[0, 2], [9, 11]],
                3: [[0, 4], [19, 23]],
                4: [[0, 8], [38, 47]],
                5: [[0, 17], [77, 94]]
            },
            "yanis,15": {
                0: [[0, 0], [2, 2]],
                1: [[0, 1], [4, 5]],
                2: [[0, 2], [9, 11]],
                3: [[0, 4], [19, 23]],
                4: [[0, 8], [38, 47]],
                5: [[0, 17], [77, 95]]
            },
            "yanis,18": {
                0: [[0, 0], [3, 3]],
                1: [[1, 1], [6, 6]],
                2: [[2, 2], [12, 12]],
                3: [[5, 5], [25, 24]],
                4: [[10, 10], [51, 49]],
                5: [[21, 21], [103, 99]]
            },
            "day": {
                0: [[0, 0], [2, 3]],
                1: [[1, 1], [5, 6]],
                2: [[2, 2], [10, 12]],
                3: [[4, 4], [20, 25]],
                4: [[8, 8], [41, 51]],
                5: [[17, 17], [83, 103]],
                6: [[34, 34], [167, 206]]
            },
            "satellite,1": {
                0: [[0, 0], [2, 3]],
                1: [[1, 1], [4, 6]],
                2: [[2, 2], [9, 12]],
                3: [[5, 5], [19, 24]],
                4: [[11, 11], [39, 49]],
                5: [[22, 22], [79, 99]],
                6: [[44, 44], [159, 199]],
                7: [[88, 88], [319, 399]]
            },
            "gtadb,1": {
                0: [[0, 0], [2, 3]],
                1: [[1, 1], [5, 6]],
                2: [[2, 2], [10, 12]],
                3: [[5, 5], [20, 25]],
                4: [[11, 11], [40, 50]],
                5: [[22, 22], [80, 100]],
                6: [[44, 44], [160, 200]]
            }
        },
        tileOverlayRanges: {
            "aiwe,1": {
                0: [[1, 1], [1, 1]],
                1: [[2, 3], [2, 3]],
                2: [[4, 6], [5, 6]],
                3: [[9, 12], [10, 13]],
                4: [[18, 25], [20, 27]],
                5: [[37, 50], [41, 55]]
            },
            "martipk,5": {
                0: [[1, 2], [1, 2]],
                1: [[3, 4], [3, 5]],
                2: [[6, 9], [7, 11]],
                3: [[12, 19], [15, 23]],
                4: [[24, 39], [31, 46]],
                5: [[48, 79], [62, 93]]
            },
            "rickrick,3": {
                0: [[1, 1], [2, 2]],
                1: [[3, 3], [4, 4]],
                2: [[6, 6], [9, 9]],
                3: [[12, 13], [18, 19]],
                4: [[24, 26], [36, 39]],
                5: [[48, 52], [73, 79]]
            }
        },
        x: null,
        y: null,
        z: null,
        l: null,
        targetX: 0,
        targetY: 0,
        targetZ: 0,
        isAnimating: false,
        isDragging: false,
        keys: {},
        keyboardFrame: null,
        keyboardTimestamp: null,
        keyboardPending: false,
        panAmount: 0.025,
        wheelAmount: 0.005,
        zoomAmount: 0.025,
        easeAmount: 0.4,
        landmarks: [],
        landmarksById: {},
        currentLandmarks: [],
        currentLandmarksIndexById: {},
        markers: {},
        editing: false,
        defaults: {
            focused: false,
            googlemaps: {
                lat: 27,
                lng: -81,
                zoom: 8,
                mapType: "satellite",
                mapTypes: [
                    "satellite",
                    "hybrid",
                    "terrain",
                    "roadmap"
                ],
            },
            gta4: {
                x: 0,
                y: 0,
                z: 1,
                tileSet: "original",
                tileSets: [
                    "original",
                    "elevation"
                ]
            },
            gta5: {
                x: -4000,
                y: 2000,
                z: 1,
                tileSet: "satellite",
                tileSets: [
                    "satellite",
                    "hybrid",
                    "terrain",
                    "roadmap",
                    "radar",
                ]
            },
            gta6: {
                x: -4000,
                y: 2000,
                z: 1,
                tileSet: "day",
                tileSets: [
                    "dupzor,51",
                    "yanis,15",
                    "yanis,18",
                    "day",
                    "satellite,1",
                    "gtadb,1",
                ]
            },
            mapMode: "gta",
            mapModes: ["gta", "googlemaps"],
            dimension: "2d",
            dimensions: ["2d", "3d"],
            parentElement: document.body,
            selected: null,
            tileOverlays: 0,
            v: 6,
            vs: [4, 5, 6],
            x: null,
            y: null,
            z: null,
        }
    }
    self.tileSetMaxZ = Object.fromEntries(
        Object.entries(self.tileSetRanges).map(function([tileSet, ranges]) {
            return [tileSet, Math.max(...Object.keys(ranges).map(Number))]
        })
    )
    
    self.options = {...self.defaults, ...(options || {})}
    self.options.googlemaps = {...self.defaults.googlemaps, ...((options || {}).googlemaps || {})}
    self.options.gta4 = {...self.defaults.gta4, ...((options || {}).gta4 || {})}
    self.options.gta5 = {...self.defaults.gta5, ...((options || {}).gta5 || {})}
    self.options.gta6 = {...self.defaults.gta6, ...((options || {}).gta6 || {})}
    Object.entries(self.options).forEach(function([key, value]) {
        self[key] = value
    })

    that.get = function() {
        return {
            editing: self.editing,
            focused: self.focused,
            googlemaps: self.googlemaps,
            gta4: self.gta4,
            gta5: self.gta5,
            gta6: self.gta6,
            isAnimating: self.isAnimating,
            l: self.l,
            landmarks: self.landmarks,
            currentLandmarks: self.currentLandmarks,
            mapMode: self.mapMode,
            dimension: self.dimension,
            parentElement: self.parentElement,
            selected: self.l,
            targetX: self.targetX,
            targetY: self.targetY,
            targetZ: self.targetZ,
            tileOverlays: self.tileOverlays,
            tileSet: self.tileSet,
            v: self.v,
            x: self.x,
            y: self.y,
            z: self.z,
        }
    }

    that.set = function(options) {
        options = options || {}

        if ("focused" in options) {
            self.focused = options.focused
        }
        if ("maxZ" in options) {
            self.maxZ = options.maxZ
        }
        if ("markerStyle" in options) {
            self.markerStyle = options.markerStyle
            self.element.classList.toggle("circle-markers", self.markerStyle == "circle")
            self.renderMarkers()
            ;[self.map3d, self.map3dflat].filter(Boolean).forEach(function(map3d) {
                map3d.set({markerStyle: self.markerStyle})
            })
        }
        if ("editing" in options) {
            self.editing = options.editing
        }

        if ("googlemaps" in options) {
            self.googlemaps = {...self.googlemaps, ...options.googlemaps}
        }
        if ("gta5" in options) {
            self.gta5 = {...self.gta5, ...options.gta5}
        }
        if ("gta6" in options) {
            self.gta6 = {...self.gta6, ...options.gta6}
        }

        if ("landmarks" in options) {
            self.landmarks = options.landmarks
            self.landmarksById = self.landmarks.reduce(function(a, landmark) {
                a[landmark.id] = landmark
                return a
            }, {})
        }

        if ("currentLandmarks" in options) {
            self.currentLandmarks = options.currentLandmarks
        } else if ("landmarks" in options) {
            self.currentLandmarks = self.landmarks.slice()
        }

        if ("landmarks" in options || "currentLandmarks" in options) {
            self.currentLandmarksIndexById = self.currentLandmarks.reduce(function(a, landmark, i) {
                a[landmark.id] = i
                return a
            }, {})
            self.initMarkers()
            self.clearMarkers()
            self.renderMarkers()
            self.updateGooglemapsMarkers()
        }

        if ("v" in options && options.v != self.v) {
            self.setGameVersion(options.v)
        }

        if ("tileSet" in options && options.tileSet != self.tileSet) {
            self.canvas.classList.remove(self.tileSet.replace(",", "-"))
            self.tileSet = options.tileSet
            self.canvas.classList.add(self.tileSet.replace(",", "-"))
            self.renderMap()
        }

        if ("tileOverlays" in options && options.tileOverlays != self.tileOverlays) {
            self.tileOverlays = options.tileOverlays
            self.renderMap()
        }

        if ("mapType" in options && options.mapType != self.googlemaps.mapType) {
            self.setMapType(options.mapType)
        }

        if ("mapMode" in options && options.mapMode != self.mapMode) {
            self.setMapMode(options.mapMode)
        }

        if ("dimension" in options && options.dimension != self.dimension) {
            self.dimension = options.dimension
            self.setMapMode(self.mapMode)
        }

        if ("colorScheme" in options) {
            self.colorScheme = options.colorScheme
            self.canvas.classList.toggle("grayscale", self.colorScheme == "grayscale")
        }

        const selected = "selected" in options ? options.selected : options.l
        if (selected !== void 0) {
            self.setLandmark(selected, options.pan)
            self.selectLandmark(selected)
        }

        if ("x" in options || "y" in options || "z" in options) {
            const x = "x" in options ? options.x : self.targetX
            const y = "y" in options ? options.y : self.targetY
            const z = "z" in options ? options.z : self.targetZ
            if (x != self.targetX || y != self.targetY || z != self.targetZ) {
                self.setTarget(x, y, z, options.immediate)
            } else {
                self.renderMap()
            }
        }

        self.updateMap3dVisibility()

        return that
    }

    that.addEventListener = function(type, listener, options) {
        self.element.addEventListener(type, listener, options)
        return that
    }

    that.removeEventListener = function(type, listener, options) {
        self.element.removeEventListener(type, listener, options)
        return that
    }

    that.getElevation = function(x, y) {

        if (arguments.length === 0) {
           return self.initElevation()
        }
        const elevation = self.elevation[self.v]
        if (elevation === undefined) {
            self.initElevation()
            return false  // still loading
        }
        if (elevation === null) {
            return null
        }

        const heightmapX = elevation.zero[0] + x * elevation.scaleXY
        const heightmapY = elevation.zero[1] - y * elevation.scaleXY
        if (
            heightmapX < 0 || heightmapX > elevation.width - 1 ||
            heightmapY < 0 || heightmapY > elevation.height - 1
        ) {
            return null  // out of bounds
        }

        const x0 = Math.floor(heightmapX)
        const y0 = Math.floor(heightmapY)
        const x1 = Math.min(x0 + 1, elevation.width - 1)
        const y1 = Math.min(y0 + 1, elevation.height - 1)
        const tx = heightmapX - x0
        const ty = heightmapY - y0

        function getValue(x, y) {
            return elevation.pixels[y * elevation.width + x]
        }
        const top = getValue(x0, y0) * (1 - tx) + getValue(x1, y0) * tx
        const bottom = getValue(x0, y1) * (1 - tx) + getValue(x1, y1) * tx
        const value = top * (1 - ty) + bottom * ty

        if (value === 0) {
            return null  // out of bounds
        }

        return value / elevation.scaleZ + elevation.offset

    }

    that.getPlusCode = function(x, y) {
        if (
            !Number.isFinite(x) || !Number.isFinite(y) ||
            x < -13000 || x >= 13000 || y > 13000 || y <= -13000
        ) {
            return null
        }
        let colFloat = (x + 13000) / 26000
        let rowFloat = (y + 13000) / 26000
        let parts = []
        for (let level = 0; level < 3; level++) {
            colFloat *= 26
            rowFloat *= 26
            const col = Math.floor(colFloat)
            const row = Math.floor(rowFloat)
            parts.push(String.fromCharCode(65 + col) + (row + 1))
            colFloat -= col
            rowFloat -= row
        }
        return parts[0] + "+" + parts[1] + parts[2]
    }

    that.panGooglemaps = function(lat, lng) {
        return self.initGooglemaps().then(function(googleMap) {
            googleMap.panTo({lat: lat, lng: lng})
            return that
        })
    }

    that.focusGooglemaps = function(lat, lng, zoom) {
        return self.initGooglemaps().then(function(googleMap) {
            if (self.mapMode == "googlemaps") {
                googleMap.getStreetView().setVisible(false)
                googleMap.moveCamera({center: {lat, lng}, zoom})
            }
            return that
        })
    }

    that.zoomGooglemaps = function(zoom) {
        return self.initGooglemaps().then(function(googleMap) {
            googleMap.setZoom(zoom)
            return that
        })
    }

    that.exitStreetView = function() {
        return self.initGooglemaps().then(function(googleMap) {
            self.googleMap.getStreetView().setVisible(false)
            return that
        })
    }
    
    self.init = function() {

        self.element = document.createElement("div")
        self.element.id = "map"
        self.element.classList.toggle("circle-markers", self.markerStyle == "circle")
        that.element = self.element
        self.canvas = document.createElement("canvas")
        self.canvas.id = "canvas"
        self.element.appendChild(self.canvas)
        self.context = self.canvas.getContext("2d")
        self.markersLayer = document.createElement("div")
        self.markersLayer.id = "markers"
        self.element.appendChild(self.markersLayer)
        self.markers = {}
        {
            try { self.gpuMarkers = gtadb.GpuMarkerLayer(self) }
            catch (error) { console.warn("GPU marker initialization failed; using HTML markers.", error) }
            if (!self.gpuMarkers) console.warn("WebGL2 unavailable; using HTML markers.")
        }
        self.googlemapsLayer = document.createElement("div")
        self.googlemapsLayer.id = "googlemapsLayer"
        self.element.appendChild(self.googlemapsLayer)

        self.streetviewIcon = document.createElement("div")
        self.streetviewIcon.classList.add("icon")
        self.streetviewIcon.id = "streetviewIcon"
        self.streetviewIcon.innerText = "X"
        self.streetviewIcon.title = "ESC"
        self.streetviewIcon.addEventListener("click", function() {
            if (self.googleMap) {
                self.googleMap.getStreetView().setVisible(false)
            }
        })
        self.element.appendChild(self.streetviewIcon)

        self.initElevation()

        function initMap3d(Map3d) {
            if (!Map3d) {
                return null
            }
            let map3d
            try {
                map3d = Map3d({
                    focused: self.focused,
                    getElevation: that.getElevation,
                    landmarks: self.landmarks,
                    currentLandmarks: self.currentLandmarks,
                    parentElement: self.element,
                    selected: self.l,
                    tileSet: self.tileSet,
                    v: self.v,
                    x: self.targetX,
                    y: self.targetY,
                    z: self.targetZ,
                })
            } catch (error) {
                console.warn(error)
                return null
            }
            map3d.addEventListener("mapmousemove", function(e) {
                const {x, y, z} = e.detail
                self.element.dispatchEvent(new CustomEvent("mapmousemove", {
                    detail: {x, y, z, plusCode: that.getPlusCode(x, y)}
                }))
            })
            map3d.addEventListener("select", function(e) {
                self.setLandmark(e.detail.id)
                self.element.dispatchEvent(new CustomEvent("select", {detail: e.detail}))
            })
            function syncMap3dState(e) {
                if (self.dimension != "3d" || map3d != self.getActiveMap3d()) {
                    return
                }
                const state = e.detail || map3d.get()
                self.x = state.x
                self.y = state.y
                self.z = state.z
                self.targetX = state.targetX
                self.targetY = state.targetY
                self.targetZ = state.targetZ
                self.element.dispatchEvent(new CustomEvent(e.type, {detail: state}))
            }
            map3d.addEventListener("mapchange", syncMap3dState)
            map3d.addEventListener("mapchangeend", syncMap3dState)
            map3d.hide()
            return map3d
        }

        if (gtadb.Map3DFlat) {
            self.map3dflat = initMap3d(gtadb.Map3DFlat)
        }
        if (gtadb.Map3D) {
            self.map3d = initMap3d(gtadb.Map3D)
        }

        self.parentElement.appendChild(self.element)

        self.tiles = new Map()
        self.tileFrame = 0

        document.addEventListener("keydown", self.onKeydown)
        document.addEventListener("keyup", self.onKeyup)
        self.markersLayer.addEventListener("mousedown", function(event) {
            if (!self.gpuMarkers) return self.onMousedown(event)
            const target = self.gpuMarkers.pointer(event)
            self.onMousedown({target: target, clientX: event.clientX, clientY: event.clientY,
                metaKey: event.metaKey, ctrlKey: event.ctrlKey, altKey: event.altKey,
                preventDefault: function() { event.preventDefault() }})
        })
        self.markersLayer.addEventListener("mousemove", self.onMousemove)
        window.addEventListener("resize", self.onResize)
        self.markersLayer.addEventListener("wheel", self.onWheel, {passive: false})

        ;["x", "y", "z", "tileSet"].forEach(function(key) {
            self[key] = self["gta" + self.v][key]
        })
        self.targetX = self.x
        self.targetY = self.y
        self.targetZ = self.z
        self.canvas.className = self.tileSet.replace(",", "-")

        self.onResize(true)
        self.initMarkers()
        self.setMapMode(self.mapMode)
        
        return that

    }

    self.initMarkers = function() {
        if (self.gpuMarkers) {
            self.gpuMarkers.setData(self.currentLandmarks)
            self.gpuMarkers.render()
            return
        }
        if (self.markers) {
            self.removeMarkers()
        }
        self.markers = {}
        self.landmarks.filter(function(landmark) {
            return landmark.igCoordinates !== null
        }).sort(function(a, b) {
            return b.igCoordinates[1] - a.igCoordinates[1]
        }).forEach(function(landmark) {
            self.addMarker(landmark)
        })
    }

    self.elevationPromises = {}
    self.elevation = {}

    self.initElevation = function(v = self.v) {

        if (self.elevationPromises[v]) {
            return self.elevationPromises[v]
        }

        const definitions = {
            4: {
                width: 540,
                height: 360,
                scaleXY: 0.1,
                scaleZ: 152.1501888179339,
                zero: [240, 239],
                offset: -41.10032245323038
            },
            5: {
                width: 930,
                height: 1300,
                scaleXY: 0.1,
                scaleZ: 52.11294342920029,
                zero: [410, 839],
                offset: -462.2172786903457
            },
            6: {
                width: 1485,
                height: 1997,
                scaleXY: 0.1,
                scaleZ: 92.466616,
                zero: [1075, 1075],
                offset: -303.1033271360121
            }
        }

        const definition = definitions[v]
        self.elevationPromises[v] = fetch(`${_elevationRoot_}/${v}/elevation.bin`, {
            signal: AbortSignal.timeout(30000)
        }).then(async function(response) {
            if (!response.ok) {
                throw new Error(`Could not load GTA ${v} elevation data (HTTP ${response.status})`)
            }
            const buffer = await response.arrayBuffer()
            if (buffer.byteLength !== definition.width * definition.height * 2) {
                throw new Error(`Unexpected GTA ${v} elevation data size`)
            }
            self.elevation[v] = {...definition, pixels: new Uint16Array(buffer)}
        }).catch(function(error) {
            self.elevation[v] = null
            console.warn(error)
        }).then(function() {
            self.element.dispatchEvent(new CustomEvent("elevationchange", {detail: {v}}))
            return self.elevation
        })
        return self.elevationPromises[v]
    }

    self.googlemapsPromise = null

    self.initGooglemaps = function() {

        if (self.googleMap) {
            return Promise.resolve(self.googleMap)
        }
        if (self.googlemapsPromise) {
            return self.googlemapsPromise
        }

        self.googlemapsPromise = (async function() {
            if (!window.GOOGLE_MAPS_API_KEY) {
                throw new Error("Missing GOOGLE_MAPS_API_KEY")
            }

            (g=>{var h,a,k,p="The Google Maps JavaScript API",c="google",l="importLibrary",
            q="__ib__",m=document,b=window;b=b[c]||(b[c]={});var d=b.maps||(b.maps={}),r=new Set,
            e=new URLSearchParams,u=()=>h||(h=new Promise(async(f,n)=>{await (a=m.createElement("script"));
            e.set("libraries",[...r]+"");for(k in g)e.set(k.replace(/[A-Z]/g,t=>"_"+t[0].toLowerCase()),g[k]);
            e.set("callback",c+".maps."+q);a.src=`https://maps.${c}apis.com/maps/api/js?`+e;d[q]=f;
            a.onerror=()=>h=n(Error(p+" could not load."));a.nonce=m.querySelector("script[nonce]")?.nonce||"";
            m.head.append(a)}));d[l]?console.warn(p+" only loads once. Ignoring:",g):d[l]=(f,...n)=>r.add(f)&&u()
            .then(()=>d[l](f,...n))})({
                key: GOOGLE_MAPS_API_KEY,
                v: "weekly",
            })

            const { Map } = await google.maps.importLibrary("maps")
            const { AdvancedMarkerElement } = await google.maps.importLibrary("marker")
            self.googleMap = new Map(document.getElementById("googlemapsLayer"), {
                mapId: "b7ed25226b73d4cc3e56b039",
                center: {lat: self.googlemaps.lat, lng: self.googlemaps.lng},
                zoom: self.googlemaps.zoom,
                mapTypeId: self.googlemaps.mapType,
                cameraControl: false,
                fullscreenControl: false,
                mapTypeControl: false,
                rotateControl: true,
                rotateControlOptions: {
                    position: google.maps.ControlPosition.TOP_CENTER
                },
                scaleControl: false,
                streetViewControl: true,
                streetViewControlOptions: {
                    position: google.maps.ControlPosition.BOTTOM_CENTER
                },
                zoomControl: false,
            })

            const streetView = self.googleMap.getStreetView()
            streetView.setOptions({
                disableDefaultUI: true,
                enableCloseButton: false,
            })
            streetView.addListener("visible_changed", function() {
                document.body.classList[streetView.getVisible() ? "add" : "remove"]("streetview")
            })

            self.renderGooglemapsMarker = function(landmark) {
                let customMarker = document.createElement("div")
                customMarker.className = "marker googlemaps"
                if (self.l == landmark.id) {
                    customMarker.classList.add("selected")
                }
                customMarker.id = "googlemapsMarker_" + self.normalizeID(landmark.id)
                customMarker.dataset.id = landmark.id
                customMarker.style.backgroundColor = "#" + landmark.color
                customMarker.style.display = "block"
                const googlemapsMarker = new AdvancedMarkerElement({
                    map: self.googleMap,
                    content: customMarker,
                    position: {
                        lat: landmark.rlCoordinates[0],
                        lng: landmark.rlCoordinates[1]
                    },
                    title: landmark.title,
                    gmpClickable: true,
                    zIndex: 10
                })
                googlemapsMarker.addListener("click", function({domEvent}) {
                    const id = landmark.id
                    const isSelected = customMarker.classList.contains("selected")
                    Object.values(self.googlemapsMarkers).forEach(function(gM) {
                        gM.zIndex = 10
                    })
                    googlemapsMarker.zIndex = 100
                    if (isSelected && domEvent.metaKey) {
                        self.setLandmark(null)
                        self.selectLandmark(null)
                        self.element.dispatchEvent(new CustomEvent("select", {
                            detail: {
                                id: null
                            }
                        }))
                    } else if (!isSelected) {
                        self.setLandmark(id)
                        self.selectLandmark(id)
                        self.element.dispatchEvent(new CustomEvent("select", {
                            detail: {
                                id: id
                            }
                        }))
                    }
                })
                return googlemapsMarker
            }

            self.googlemapsMarkers = {}
            self.updateGooglemapsMarkers()

            google.maps.event.addListener(self.googleMap, "idle", function() {
                const center = self.googleMap.getCenter()
                self.googlemaps.lat = center.lat()
                self.googlemaps.lng = center.lng()
                self.googlemaps.zoom = self.googleMap.getZoom()
                self.element.dispatchEvent(new CustomEvent("mapchangeend", {
                    detail: {
                        x: self.targetX,
                        y: self.targetY,
                        z: self.targetZ
                    }
                }))
            })

            return self.googleMap

        })().catch(function(err) {
            self.googlemapsPromise = null
            throw err
        })

        return self.googlemapsPromise

    }

    self.animate = function(immediate=false) {
        if (!immediate) {
            self.isAnimating = true
        }
        const dx = self.targetX - self.x
        const dy = self.targetY - self.y
        const dz = self.targetZ - self.z
        const easeAmount = immediate ? 1 : self.easeAmount
        const done = immediate || (
            Math.abs(dx) <= 0.1 &&
            Math.abs(dy) <= 0.1 &&
            Math.abs(dz) <= 0.01
        )
        if (done) {
            self.x = self.targetX
            self.y = self.targetY
            self.z = self.targetZ
            self.isAnimating = false
        } else {
            self.x += easeAmount * dx
            self.y += easeAmount * dy
            self.z += easeAmount * dz
        }
        self.renderMap()
        self.element.dispatchEvent(new CustomEvent("mapchange", {
            detail: {
                x: self.targetX,
                y: self.targetY,
                z: self.targetZ
            }
        }))
        if (done && !immediate && !Object.values(self.keys).some(Boolean)) {
            self.keyboardPending = false
            self.element.dispatchEvent(new CustomEvent("mapchangeend", {
                detail: {
                    x: self.targetX,
                    y: self.targetY,
                    z: self.targetZ
                }
            }))
        }
        if (!done) {
            requestAnimationFrame(function() {
                self.animate()
            })
        }
    }

    let markerFrame = null // fixme: ugly

    self.renderMarkers = function() {
        if (markerFrame !== null) return
        markerFrame = requestAnimationFrame(function() {
            markerFrame = null
            drawMarkers()
        })
        function drawMarkers() {
            if (self.gpuMarkers) { self.gpuMarkers.render(); return }
            const left = -16
            const right = self.canvas.width + 16
            const top = -24
            const bottom = self.canvas.height + 24
            const mppx = self.getMppx()
            const minX = self.x - mppx * self.canvas.width / 2
            const maxY = self.y + mppx * self.canvas.height / 2
            self.currentLandmarks.forEach(function(landmark) {
                if (landmark.igCoordinates === null) {
                    return
                }
                const markerElement = self.markers[landmark.id]
                const [x, y] = landmark.igCoordinates
                const screenX = (x - minX) / mppx
                const screenY = (maxY - y) / mppx
                if (screenX >= left && screenX <= right && screenY >= top && screenY <= bottom) {
                    const markerLeft = screenX + "px"
                    const markerTop = screenY + "px"
                    if (markerElement.style.left != markerLeft) {
                        markerElement.style.left = markerLeft
                    }
                    if (markerElement.style.top != markerTop) {
                        markerElement.style.top = markerTop
                    }
                    if (markerElement.style.display != "block") {
                        markerElement.style.display = "block"
                    }
                } else if (markerElement.style.display != "none") {
                    markerElement.style.display = "none"
                }
            })
        }

    }

    self.resolveTilePath = function(tileSet, overlay, z, x, y) {
        let path = tileSet
        if (overlay == 1) {
            const overlayString = Object.keys(self.tileOverlayRanges).join(",")
            Object.entries(self.tileOverlayRanges).forEach(function([name, ranges]) {
                const range = ranges[z]
                if (!range) return
                const [[x0,y0],[x1,y1]] = range
                if (x >= x0 && x <= x1 && y >= y0 && y <= y1 &&
                    (x == x0 || x == x1 || y == y0 || y == y1)) path = `${tileSet},${overlayString}`
                else if (x > x0 && x < x1 && y > y0 && y < y1 && path == tileSet) path = name
            })
        }
        return path
    }

    let tileRenderFrame = null
    self.scheduleTileRender = function() {
        if (tileRenderFrame !== null) return
        tileRenderFrame = requestAnimationFrame(function() {
            tileRenderFrame = null
            self.renderMap()
        })
    }

    self.getTile = function(v, tileSet, overlay, z, x, y, load=true) {
        const range = self.tileSetRanges[tileSet][z]
        if (!range || x < range[0][0] || x > range[1][0] || y < range[0][1] || y > range[1][1]) return null
        const path = self.resolveTilePath(tileSet, overlay, z, x, y)
        const key = `${v}/${path}/${z}/${x}/${y}`
        let entry = self.tiles.get(key)
        if (!entry && !load) return null
        if (!entry) {
            const image = new Image()
            image.crossOrigin = "anonymous"
            entry = {image, used: self.tileFrame, v, path, z, x, y}
            self.tiles.set(key, entry)
            image.addEventListener("load", self.scheduleTileRender, {once:true})
            image.addEventListener("error", self.scheduleTileRender, {once:true})
            image.src = `https://maps.gtadb.org/tiles/${v}/${path}/${z}/${z},${y},${x}.jpg`
        }
        entry.used = self.tileFrame
        return entry.image
    }

    self.renderMap = function() {
        self.tileFrame++
        self.context.clearRect(0,0,self.canvas.width,self.canvas.height)
        if (self.gpuMarkers) self.gpuMarkers.beginTiles()
        function draw(image, ...args) {
            if (self.gpuMarkers) self.gpuMarkers.drawTile(image,...args)
            else self.context.drawImage(image,...args)
        }
        const zInt = Math.min(Math.ceil(self.z),self.tileSetMaxZ[self.tileSet])
        const pixelsPerMeter = 1024*Math.pow(2,self.z)/self.mapW
        const tileSize = self.tileSize*Math.pow(2,self.z-zInt)
        const offsetX = self.canvas.width/2-(self.x+self.zeroX)*pixelsPerMeter
        const offsetY = self.canvas.height/2-(self.zeroY-self.y)*pixelsPerMeter
        const overlays = ["day","satellite,1","gtadb,1"].includes(self.tileSet) ? 0 : {4:0,5:0,6:self.tileOverlays}[self.v]
        // A resident base map stays underneath detail tiles during zoom and pan.
        const baseZ=self.minZ
        const baseSize=self.tileSize*Math.pow(2,self.z-baseZ)
        const [[baseX0,baseY0],[baseX1,baseY1]]=self.tileSetRanges[self.tileSet][baseZ]
        for (let y=baseY0;y<=baseY1;y++) {
            for (let x=baseX0;x<=baseX1;x++) {
                const image=self.getTile(self.v,self.tileSet,overlays,baseZ,x,y)
                if (image.complete && image.naturalWidth) draw(image,offsetX+x*baseSize,offsetY+y*baseSize,baseSize,baseSize)
            }
        }
        // Retain already-loaded descendants while coarser replacements are pending.
        const children = new Map()
        for (const entry of self.tiles.values()) {
            if (entry.v!==self.v || entry.z<=zInt || entry.z>zInt+3 || !entry.image.complete || !entry.image.naturalWidth) continue
            const range=self.tileSetRanges[self.tileSet][entry.z]
            if (!range || entry.x<range[0][0] || entry.x>range[1][0] || entry.y<range[0][1] || entry.y>range[1][1]) continue
            if (entry.path!==self.resolveTilePath(self.tileSet,overlays,entry.z,entry.x,entry.y)) continue
            const factor=Math.pow(2,entry.z-zInt)
            const key=Math.floor(entry.x/factor)+","+Math.floor(entry.y/factor)
            let group=children.get(key)
            if (!group || entry.z<group.z) {group={z:entry.z,entries:[]};children.set(key,group)}
            if (entry.z===group.z) group.entries.push(entry)
        }
        if (zInt>baseZ || children.size) {
            for (let y=Math.floor(-offsetY/tileSize);y<=Math.ceil((self.canvas.height-offsetY)/tileSize);y++) {
                for (let x=Math.floor(-offsetX/tileSize);x<=Math.ceil((self.canvas.width-offsetX)/tileSize);x++) {
                    const image = self.getTile(self.v,self.tileSet,overlays,zInt,x,y)
                    if (!image) continue
                    const tx=offsetX+x*tileSize,ty=offsetY+y*tileSize
                    if (image.complete && image.naturalWidth) {
                        draw(image,tx,ty,tileSize,tileSize)
                        continue
                    }
                    self.getTile(self.v,self.tileSet,overlays,zInt-1,Math.floor(x/2),Math.floor(y/2))
                    for (let parentZ=zInt-1;parentZ>=baseZ;parentZ--) {
                        const factor=Math.pow(2,zInt-parentZ)
                        const px=Math.floor(x/factor),py=Math.floor(y/factor)
                        const parent=self.getTile(self.v,self.tileSet,overlays,parentZ,px,py,false)
                        if (!parent || !parent.complete || !parent.naturalWidth) continue
                        const size=self.tileSize/factor
                        draw(parent,(x-px*factor)*size,(y-py*factor)*size,size,size,tx,ty,tileSize,tileSize)
                        break
                    }
                    const retained=children.get(x+","+y)
                    if (retained) {
                        const childSize=tileSize/Math.pow(2,retained.z-zInt)
                        for (const entry of retained.entries) {
                            entry.used=self.tileFrame
                            draw(entry.image,offsetX+entry.x*childSize,offsetY+entry.y*childSize,childSize,childSize)
                        }
                    }
                }
            }
        }
        if (self.tiles.size>384) {
            const stale=Array.from(self.tiles.entries()).filter(function(pair) {
                return pair[1].used!==self.tileFrame && pair[1].image.complete
            }).sort(function(a,b) {return a[1].used-b[1].used})
            for (const [key] of stale) {if(self.tiles.size<=384)break;self.tiles.delete(key)}
        }
        self.renderMarkers()
    }

    self.updateKeyboardNavigation = function(timestamp) {

        if (self.keyboardFrame === null) {
            return
        }

        const frameDuration = 1000 / 60
        const deltaFactor = self.keyboardTimestamp === null
            ? 1
            : Math.min((timestamp - self.keyboardTimestamp) / frameDuration, 2)
        self.keyboardTimestamp = timestamp

        const panStep = self.getMppx(self.targetZ) * self.canvas.height * self.panAmount * deltaFactor
        const zoomStep = self.zoomAmount * deltaFactor

        let targetX = self.targetX
        let targetY = self.targetY
        let targetZ = self.targetZ

        if (self.keys["ArrowDown"]) {
            targetY -= panStep
        }
        if (self.keys["ArrowLeft"]) {
            targetX -= panStep
        }
        if (self.keys["ArrowRight"]) {
            targetX += panStep
        }
        if (self.keys["ArrowUp"]) {
            targetY += panStep
        }
        if (self.keys["-"]) {
            targetZ -= zoomStep
        }
        if (self.keys["="]) {
            targetZ += zoomStep
        }

        self.setTarget(targetX, targetY, targetZ)

        if (Object.values(self.keys).some(Boolean)) {
            self.keyboardFrame = requestAnimationFrame(self.updateKeyboardNavigation)
        } else {
            self.keyboardFrame = null
            self.keyboardTimestamp = null
        }
 
    }

    self.setTarget = function(x, y, z, immediate=false) {
        x = self.clamp(x, self.minX, self.maxX)
        y = self.clamp(y, self.minY, self.maxY)
        z = self.clamp(z, self.minZ, self.maxZ)
        if (x != self.targetX || y != self.targetY || z != self.targetZ) {
            self.targetX = x
            self.targetY = y
            self.targetZ = z
            if (!self.isAnimating || immediate) {
                self.animate(immediate)
            }
        }
    }

    self.selectLandmark = function(id) {
        self.l = id
        if (self.gpuMarkers) self.gpuMarkers.select(id)
        document.querySelectorAll(".marker.selected").forEach(function(element) {
            element.classList.remove("selected")
        })
        if (self.l) {
            const domId = self.normalizeID(self.l)
            document.querySelectorAll(
                `#marker_${domId}, #googlemapsMarker_${domId}`
            ).forEach(function(element) {
                element.classList.add("selected")
            })
        }
    }

    self.setLandmark = function(id, pan) {
        self.l = id
        if (pan && id) {
            const landmark = self.landmarksById[id]
            if (landmark && landmark.igCoordinates) {
                self.targetX = landmark.igCoordinates[0]
                self.targetY = landmark.igCoordinates[1]
                self.targetZ = self.z
            }
        }
    }

    self.addMarker = function(landmark) {
        if (!self.markers[landmark.id]) {
            self.markers[landmark.id] = document.createElement("div")
            self.markers[landmark.id].id = "marker_" + self.normalizeID(landmark.id)
            self.markers[landmark.id].dataset.id = landmark.id
            self.markers[landmark.id].className = "marker"
            self.markers[landmark.id].style.backgroundColor = "#" + landmark.color
            self.markers[landmark.id].title = landmark.title
            self.markersLayer.appendChild(self.markers[landmark.id])
        }
    }

    self.clearMarkers = function() {
        if (self.gpuMarkers) return
        self.landmarks.forEach(function(landmark) {
            if (landmark.igCoordinates === null || self.currentLandmarks.includes(landmark)) {
                return
            }
            let marker = self.markers[landmark.id]
            if (!marker) {
                return
            }
            marker.classList.remove("selected")
            marker.style.display = "none"
        })
    }

    self.removeMarker = function(id) {
        if (self.markers[id]) {
            self.markers[id].remove()
            delete self.markers[id]
        }
    }

    self.removeMarkers = function() {
        Object.keys(self.markers).forEach(function(id) {
            self.removeMarker(id)
        })
    }

    self.updateMarker = function(landmark) {
        if (landmark.igCoordinates) {
            if (self.markers[landmark.id]) {
                self.markers[landmark.id].style.backgroundColor = "#" + landmark.color
                self.markers[landmark.id].title = landmark.title
            } else {
                self.addMarker(landmark)
                if (landmark.id == self.l) {
                    self.markers[landmark.id].classList.add("selected")
                }
            }
        } else if (self.markers[landmark.id]) {
            self.removeMarker(landmark.id)
        }
    }

    self.addGooglemapsMarker = function(landmark) {
        if (!self.googlemapsMarkers || !self.renderGooglemapsMarker) {
            return
        }
        if (!self.googlemapsMarkers[landmark.id] && landmark.rlCoordinates) {
            self.googlemapsMarkers[landmark.id] = self.renderGooglemapsMarker(landmark)
        }
    }

    self.removeGooglemapsMarker = function(id) {
        if (!self.googlemapsMarkers) {
            return
        }
        if (self.googlemapsMarkers[id]) {
            self.googlemapsMarkers[id].map = null
            delete self.googlemapsMarkers[id]
        }
    }

    self.removeGooglemapsMarkers = function() {
        if (!self.googlemapsMarkers) {
            return
        }
        Object.keys(self.googlemapsMarkers).forEach(function(id) {
            self.removeGooglemapsMarker(id)
        })
    }

    self.updateGooglemapsMarker = function(landmark) {
        if (!self.googlemapsMarkers) {
            return
        }
        if (landmark.rlCoordinates) {
            if (self.googlemapsMarkers[landmark.id]) {
                self.googlemapsMarkers[landmark.id].position = {
                    lat: landmark.rlCoordinates[0],
                    lng: landmark.rlCoordinates[1]
                }
                self.googlemapsMarkers[landmark.id].title = landmark.title
                self.googlemapsMarkers[landmark.id].content.style.backgroundColor = "#" + landmark.color
            } else {
                self.addGooglemapsMarker(landmark)
            }
            self.googlemapsMarkers[landmark.id].content.classList.add("selected")
        } else if (self.googlemapsMarkers[landmark.id]) {
            self.removeGooglemapsMarker(landmark.id)
        }
    }

    self.updateGooglemapsMarkers = function() {
        if (!self.googlemapsMarkers) {
            return
        }
        self.landmarks.forEach(function(landmark) {
            if (!self.currentLandmarks.includes(landmark)) {
                self.removeGooglemapsMarker(landmark.id)
            }
        })
        self.currentLandmarks.forEach(function(landmark) {
            self.addGooglemapsMarker(landmark)
        })
    }

    self.onKeydown = function(e) {
        if (!self.focused) {
            return
        }
        if (e.altKey || e.ctrlKey || e.metaKey) {
            return
        }
        const activeElement = document.activeElement
        if (activeElement.matches("input, textarea, [contenteditable]")) {
            return
        }

        if (e.key == "g") {
            self.setMapMode(self.mapMode == "gta" ? "googlemaps" : "gta")
            return
        }
        if (e.key == "Escape" && self.mapMode == "googlemaps" && self.googleMap && self.googleMap.getStreetView().getVisible()) {
            self.googleMap.getStreetView().setVisible(false)
            return
        }

        if (/^[0-9]$/.test(e.key) && Number(e.key) <= self.maxZ && self.mapMode == "gta") {
            self.setTarget(self.targetX, self.targetY, parseInt(e.key))
        } else if ([
            "-", "=", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp"
        ].includes(e.key) && self.mapMode == "gta") {
            e.preventDefault()
            self.keys[e.key] = true
            self.keyboardPending = true
            if (self.keyboardFrame === null) {
                self.keyboardTimestamp = null
                self.keyboardFrame = requestAnimationFrame(self.updateKeyboardNavigation)
            }
        } else if (e.key == "Escape" && self.l) {
            self.setLandmark(null)
            self.selectLandmark(null)
            self.element.dispatchEvent(new CustomEvent("select", {
                detail: {
                    id: null
                }
            }))
        }
    }

    self.onKeyup = function(e) {
        if (e.key in self.keys) {
            self.keys[e.key] = false
            if (!Object.values(self.keys).some(Boolean) && self.keyboardFrame !== null) {
                cancelAnimationFrame(self.keyboardFrame)
                self.keyboardFrame = null
                self.keyboardTimestamp = null
                if (self.keyboardPending && !self.isAnimating) {
                    self.keyboardPending = false
                    self.element.dispatchEvent(new CustomEvent("mapchangeend", {
                        detail: {
                            x: self.targetX,
                            y: self.targetY,
                            z: self.targetZ
                        }
                    }))
                }
            }
        }
    }

    self.onMousedown = function(e) {
        self.focused = true
        if (e.target.classList.contains("marker")) {
            const id = e.target.dataset.id
            const isSelected = e.target.classList.contains("selected")
            if (isSelected && self.editing && self.landmarksById[id] && self.landmarksById[id].igCoordinates) {
                const landmark = self.landmarksById[id]
                const marker = self.markers[id]
                const mppx = self.getMppx()
                const minX = self.x - mppx * self.canvas.width / 2
                const maxY = self.y + mppx * self.canvas.height / 2
                const clientX = e.clientX
                const clientY = e.clientY
                const markerX = parseFloat(marker.style.left) || clientX
                const markerY = parseFloat(marker.style.top) || clientY
                function onMousemove(event) {
                    marker.classList.add("dragging")
                    const screenX = markerX + event.clientX - clientX
                    const screenY = markerY + event.clientY - clientY
                    const nextX = self.clamp(minX + screenX * mppx, self.minX, self.maxX)
                    const nextY = self.clamp(maxY - screenY * mppx, self.minY, self.maxY)
                    marker.style.left = screenX + "px"
                    marker.style.top = screenY + "px"
                    marker.dataset.igX = nextX
                    marker.dataset.igY = nextY
                }
                function onMouseup() {
                    document.removeEventListener("mousemove", onMousemove)
                    document.removeEventListener("mouseup", onMouseup)
                    marker.classList.remove("dragging")
                    if ("igX" in marker.dataset && "igY" in marker.dataset) {
                        if (self.gpuMarkers) self.gpuMarkers.stageEdit(id, [
                            parseFloat(marker.dataset.igX), parseFloat(marker.dataset.igY)
                        ])
                        self.element.dispatchEvent(new CustomEvent("edit", {
                            detail: {
                                id: id,
                                igCoordinates: [
                                    parseFloat(marker.dataset.igX),
                                    parseFloat(marker.dataset.igY)
                                ]
                            }
                        }))
                        delete marker.dataset.igX
                        delete marker.dataset.igY
                    }
                }
                document.addEventListener("mousemove", onMousemove)
                document.addEventListener("mouseup", onMouseup)
                return
            }
            if (isSelected && e.metaKey) {
                setTimeout(function() {
                    self.setLandmark(null)
                    self.selectLandmark(null)
                    self.element.dispatchEvent(new CustomEvent("select", {
                        detail: {
                            id: null
                        }
                    }))
                })
            } else if (!isSelected) {
                setTimeout(function() {
                    self.setLandmark(id)
                    self.selectLandmark(id)
                    self.element.dispatchEvent(new CustomEvent("select", {
                        detail: {
                            id: id
                        }
                    }))
                })
            }
            return
        }
        self.isDragging = false
        const clientX = e.clientX
        const clientY = e.clientY
        const [originalX, originalY, originalZ] = [self.targetX, self.targetY, self.targetZ]
        const mppx = self.getMppx()
        function onMousemove(e) {
            if (!self.isDragging) {
                self.isDragging = true
                self.element.classList.add("dragging")
            }
            self.setTarget(
                originalX - mppx * (e.clientX - clientX),
                originalY + mppx * (e.clientY - clientY),
                originalZ,
                true
            )
        }
        function onMouseup() {
            if (self.mouseTimeout) {
                clearTimeout(self.mouseTimeout)
                self.mouseTimeout = null
                self.setTarget(
                    originalX + mppx * (e.clientX - self.canvas.width / 2),
                    originalY - mppx * (e.clientY - self.canvas.height / 2),
                    originalZ
                )
            } else if (self.isDragging) {
                self.isDragging = false
                self.element.classList.remove("dragging")
                self.element.dispatchEvent(new CustomEvent("mapchangeend", {
                    detail: {
                        x: self.targetX,
                        y: self.targetY,
                        z: self.targetZ
                    }
                }))
            }
            document.removeEventListener("mousemove", onMousemove)
            document.removeEventListener("mouseup", onMouseup)
        }
        self.mouseTimeout = setTimeout(function() {
            document.addEventListener("mousemove", onMousemove)
            self.mouseTimeout = null
        }, 250)
        document.addEventListener("mouseup", onMouseup)
    }

    self.onMousemove = function(e) {
        if (self.mapMode != "gta" || self.dimension != "2d") {
            return
        }
        const rect = self.canvas.getBoundingClientRect()
        const mppx = self.getMppx()
        const x = self.x + (e.clientX - rect.left - rect.width / 2) * mppx
        const y = self.y - (e.clientY - rect.top - rect.height / 2) * mppx
        self.element.dispatchEvent(new CustomEvent("mapmousemove", {
            detail: {
                x: x,
                y: y,
                z: that.getElevation(x, y),
                plusCode: that.getPlusCode(x, y),
                v: self.v
            }
        }))
    }

    self.onResize = function(render=true) {
        self.canvas.width = window.innerWidth
        self.canvas.height = window.innerHeight
        if (render) {
            self.renderMap()
        }
    }

    self.onWheel = function(e) {
        e.preventDefault()
        self.focused = true
        if (self.wheelTimeout) {
            clearTimeout(self.wheelTimeout)
            self.wheelTimeout = null
        }
        const targetZ = self.clamp(self.z - e.deltaY * self.wheelAmount, self.minZ, self.maxZ)
        const mppx = self.getMppx()
        const targetMppx = self.getMppx(targetZ)
        const offsetX = e.clientX - self.canvas.width / 2
        const offsetY = e.clientY - self.canvas.height / 2
        self.setTarget(
            self.x + mppx * offsetX - targetMppx * offsetX,
            self.y - mppx * offsetY + targetMppx * offsetY,
            targetZ,
            true
        )
        self.wheelTimeout = setTimeout(function() {
            self.element.dispatchEvent(new CustomEvent("mapchangeend", {
                detail: {
                    x: self.targetX,
                    y: self.targetY,
                    z: self.targetZ
                }
            }))
            self.wheelTimeout = null
        }, 250)
    }

    self.setGameVersion = function(gameVersion) {
        self.canvas.classList.remove(self.tileSet.replace(",", "-"))
        self.v = gameVersion
        self.initElevation()
        const key = "gta" + self.v
        ;["x", "y", "z", "tileSet"].forEach(function(key) {
            self[key] = self["gta" + self.v][key]
        })
        self.targetX = self.x
        self.targetY = self.y
        self.targetZ = self.z
        self.canvas.classList.add(self.tileSet.replace(",", "-"))
        self.initMarkers()
        if (self.googleMap) {
            self.removeGooglemapsMarkers()
            self.updateGooglemapsMarkers()
        }
        self.renderMap()
        self.selectLandmark(self.l)
    }

    self.setMapMode = function(mapMode) {
        self.mapMode = mapMode
        self.element.dispatchEvent(new CustomEvent("mapmodechange", {
            detail: {
                mapMode: self.mapMode
            }
        }))
        if (self.mapMode == "gta") {
            document.body.classList.add("gta")
            document.body.classList.remove("googlemaps")
            document.body.classList.remove("streetview")
            self.canvas.style.display = "block"
            self.markersLayer.style.display = "block"
            self.googlemapsLayer.style.display = "none"
            if (self.googleMap) {
                self.googleMap.getStreetView().setVisible(false)
            }
        } else {
            document.body.classList.add("googlemaps")
            document.body.classList.remove("gta")
            self.canvas.style.display = "none"
            self.markersLayer.style.display = "none"
            self.googlemapsLayer.style.display = "block"
            self.initGooglemaps().then(function() {
                if (self.mapMode == "gta") {
                    return
                }
                self.selectLandmark(self.l)
            })
        }
        const isGta = self.mapMode == "gta"
        const is3d = isGta && self.dimension == "3d"
        self.canvas.style.display = isGta && !is3d ? "block" : "none"
        self.markersLayer.style.display = isGta && !is3d ? "block" : "none"
        self.googlemapsLayer.style.display = self.mapMode == "googlemaps" ? "block" : "none"
        self.updateMap3dVisibility()
    }

    self.setMapType = function(mapType) {
        self.googlemaps.mapType = mapType
        if (self.googleMap) {
            self.googleMap.setOptions({
                mapTypeId: google.maps.MapTypeId[self.googlemaps.mapType.toUpperCase()]
            })
        }
    }

    self.clamp = function(n, min, max) {
        return Math.min(Math.max(n, min), max)
    }
    self.getMppx = function(z=self.z) {
        return self.mapW / (1024 * Math.pow(2, z))
    }

    self.normalizeID = function(id) {
        return id.toString().replace(/\//g, "-")
    }

    self.panGooglemaps = function(id) {
        if (self.googleMap && self.landmarksById[id] && self.landmarksById[id].rlCoordinates) {
            const [lat, lng] = self.landmarksById[id].rlCoordinates
            self.googleMap.panTo({lat: lat, lng: lng})
        }
    }

    self.getActiveMap3d = function() {
        if (self.map3d && gtadb.Map3D.supports(self.v, self.tileSet)) {
            return self.map3d
        }
        return self.map3dflat
    }

    self.updateMap3dVisibility = function() {
        const active = self.mapMode == "gta" && self.dimension == "3d"
            ? self.getActiveMap3d()
            : null
        ;[self.map3dflat, self.map3d].filter(Boolean).forEach(function(map3d) {
            if (map3d != active) {
                map3d.hide()
                return
            }
            map3d.set({
                colorScheme: self.colorScheme,
                focused: self.focused,
                markerStyle: self.markerStyle,
                landmarks: self.landmarks,
                currentLandmarks: self.currentLandmarks,
                selected: self.l,
                tileSet: self.tileSet,
                v: self.v,
                x: self.targetX,
                y: self.targetY,
                z: self.targetZ,
            })
            map3d.show()
        })
    }

    that._debug = function() {
        return self
    }

    return self.init()

}
