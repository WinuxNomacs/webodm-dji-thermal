// The textured 3D model as a source of temperatures (model3d.js) and the 3D Thermal Inspector's core (inspector3d.js):
// a model WebODM added to its scene, with materials as ODX's GLB has them, coloured from the values the server sends
const Recolour = require("../recolour.js");
const Model3D = require("../model3d.js");
global.window.ThermalRecolour = Recolour;
const Inspector = require("../inspector.js");
const Inspector3D = require("../inspector3d.js");

const TASK = {id: "6bdb19cb-f134-495a-9e4a-9e8691ab72bd", project: 1};
const DESCRIPTION = {version: "v1", unit: "C", palette: "", baseline: null,
                     materials: [{name: "material0001", width: 4, height: 2}, {name: "material0000", width: 2, height: 2}],
                     range: {min: 0, max: 30, low: 5, high: 25}};
const NaN_ = NaN;
// Each material's temperatures, rows from the top (a GLB's), NaN where the texture holds none
const VALUES = [[10, 11, NaN_, NaN_, 14, 15, NaN_, NaN_], [20, 21, 22, 23]];

// three.js as far as the source uses it
const THREE = {
    CanvasTexture: function (canvas) { this.image = canvas; this.dispose = jest.fn(); },
    DataTexture: function (data, width, height) { Object.assign(this, {data, width, height, dispose: jest.fn()}); },
    MeshBasicMaterial: function () { this.dispose = jest.fn(); }
};

function texture(w, h, flipY) { return {image: {width: w, height: h}, flipY: !!flipY, wrapS: 1, wrapT: 2, magFilter: 3, minFilter: 4, dispose: jest.fn()}; }

// A model as GLTFLoader makes one of ODX's GLB: a group of meshes, a material each, unnamed, in the GLB's order
function model(sizes, names, flipY) {
    const meshes = sizes.map(([w, h], i) => ({isMesh: true, material: {name: names ? names[i] : "", map: texture(w, h, flipY)}}));
    return {visible: true, children: meshes, traverse(fn) { fn(this); meshes.forEach(fn); }, meshes};
}

function fakeCanvas() {
    const ctx = {createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}), putImageData: jest.fn(), drawImage: jest.fn()};
    return {getContext: () => ctx, ctx};
}

function json(data, ok = true) { return Promise.resolve({ok, status: ok ? 200 : 404, json: () => Promise.resolve(data)}); }

const flush = () => new Promise((r) => setTimeout(r, 0));
// A palette as WebODM's tiler gives one: 256 levels, here of grey (0xRRGGBBAA)
const GREYS = Array.from({length: 256}, (_, i) => ((i << 24) | (i << 16) | (i << 8) | 255) >>> 0);

describe("matching the model's materials to the server's", () => {
    test("in order, as the GLB has them, each texture's size checked", () => {
        const m = model([[4, 2], [2, 2]]);
        expect(Model3D.matchMaterials(m, DESCRIPTION)).toEqual([m.meshes[0].material, m.meshes[1].material]);
        expect(Model3D.matchMaterials(model([[2, 2], [4, 2]]), DESCRIPTION)).toBeNull();
        expect(Model3D.matchMaterials(model([[4, 2]]), DESCRIPTION)).toBeNull();
    });

    test("by name when the model keeps them (an OBJ's)", () => {
        const m = model([[2, 2], [4, 2]], ["material0000", "material0001"]);
        expect(Model3D.matchMaterials(m, DESCRIPTION)).toEqual([m.meshes[1].material, m.meshes[0].material]);
    });

    test("the point cloud isn't taken for the model", () => {
        const cloud = Object.assign(model([[4, 2], [2, 2]]), {isPoints: true}), m = model([[4, 2], [2, 2]]);
        expect(Model3D.findModel({children: [cloud, m]}, DESCRIPTION).object).toBe(m);
        expect(Model3D.findModel({children: [cloud]}, DESCRIPTION)).toBeNull();
    });
});

describe("a phone's GLB", () => {
    test("may have its textures reduced by a power of two both ways, and is still the model's", () => {
        expect(Model3D.sameTexture([4096, 4096], 4096, 4096)).toBe(true);
        expect(Model3D.sameTexture([1024, 1024], 4096, 4096)).toBe(true);
        expect(Model3D.sameTexture([1024, 2048], 4096, 4096)).toBe(false);
        expect(Model3D.sameTexture([1365, 1365], 4096, 4096)).toBe(false);
        expect(Model3D.matchMaterials(model([[2, 1], [1, 1]]), DESCRIPTION)).not.toBeNull();
    });
});

describe("a texel at texture coordinates", () => {
    test("counts rows from the top for a GLB's texture and from the bottom for an OBJ's", () => {
        expect(Model3D.texelIndex({x: 0.6, y: 0.1}, 4, 2, false)).toBe(2);
        expect(Model3D.texelIndex({x: 0.6, y: 0.1}, 4, 2, true)).toBe(6);
        expect(Model3D.texelIndex({x: 1, y: 1}, 4, 2, false)).toBe(7);       // the far edge is the last texel
        expect(Model3D.texelIndex({x: 1.25, y: -0.75}, 4, 2, false)).toBe(1); // repeated, as three.js wraps
    });
});

describe("the space around a texture's patches", () => {
    test("takes a patch's colours as far as it reaches, and grey beyond", () => {
        // One row: a patch texel, then four without a temperature
        const values = Float32Array.from([5, NaN, NaN, NaN, NaN]);
        const plan = Model3D.fillPlan(values, 5, 1, 2);
        const rgba = new Uint8ClampedArray(5 * 4);
        rgba.set([200, 100, 50, 255], 0);
        Model3D.fill(rgba, plan);
        const px = (i) => Array.from(rgba.slice(i * 4, i * 4 + 4));
        expect(px(1)).toEqual([200, 100, 50, 255]);
        expect(px(2)).toEqual([200, 100, 50, 255]);
        expect(px(3)).toEqual(Model3D.EMPTY_RGB.concat(255));
    });

    test("plans the same fill as looking at every empty texel in each pass, a nearest patch texel in the neighbours' order", () => {
        const NEIGHBOURS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
        function everyTexel(values, w, h, reach) {
            const from = Array.from(values, (v, i) => (v === v ? i : -1)), targets = [], sources = [];
            for (let pass = 0; pass < reach; pass++) {
                const found = [];
                for (let at = 0; at < w * h; at++) {
                    if (from[at] !== -1) continue;
                    const x = at % w, y = (at - x) / w;
                    const d = NEIGHBOURS.find(([dx, dy]) => x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && from[(y + dy) * w + x + dx] !== -1);
                    if (d) found.push([at, from[(y + d[1]) * w + x + d[0]]]);
                }
                found.forEach(([at, src]) => { from[at] = src; targets.push(at); sources.push(src); });
            }
            return {targets, sources};
        }
        let seed = 7;
        const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (const [w, h, empty, reach] of [[31, 17, 0.6, 2], [40, 40, 0.9, 3], [9, 4, 0.3, 1], [6, 6, 1, 2]]) {
            const values = Float32Array.from({length: w * h}, () => (random() < empty ? NaN : 20));
            const plan = Model3D.fillPlan(values, w, h, reach), expected = everyTexel(values, w, h, reach);
            expect(Array.from(plan.targets)).toEqual(expected.targets);
            expect(Array.from(plan.sources)).toEqual(expected.sources);
        }
    });
});

describe("the model as a source", () => {
    let scene, timers, fetchFn, canvases, waits;

    beforeEach(() => {
        scene = {children: []};
        timers = [];
        waits = [];
        canvases = [];
        fetchFn = jest.fn((url) => url.endsWith("/inspector/model") ? json(DESCRIPTION) : Promise.reject(new Error(url)));
        jest.spyOn(Recolour, "fetchValues").mockImplementation((url) => {
            const i = Number(/model\/(\d+)\/values/.exec(url)[1]), d = DESCRIPTION.materials[i];
            return Promise.resolve({values: Float32Array.from(VALUES[i]), flags: null, width: d.width, height: d.height, margin: 0, sigma: 1});
        });
    });
    afterEach(() => jest.restoreAllMocks());

    function make() {
        return Model3D.source({scene: {scene}}, {
            fetchFn, THREE, task: TASK,
            document: {createElement: () => { const c = fakeCanvas(); canvases.push(c); return c; }},
            setInterval: (fn) => { timers.push(fn); return timers.length; }, clearInterval: (id) => { timers[id - 1] = null; },
            setTimeout: (fn, ms) => { waits.push(ms); Promise.resolve().then(fn); }
        });
    }
    const tick = () => timers.forEach((fn) => fn && fn());

    test("asks the server whether the model holds temperatures, and holds none when it says no", async () => {
        fetchFn = jest.fn(() => json({error: "This task has no textured 3D model"}, false));
        await expect(make().ready).resolves.toBeNull();
        expect(fetchFn.mock.calls[0][0]).toBe("/api/plugins/dji-thermal/projects/1/tasks/" + TASK.id + "/inspector/model");
        expect(timers).toHaveLength(0);
    });

    test("waits for WebODM to add the model, then colours each material from its temperatures", async () => {
        const source = make();
        await source.ready;
        source.restyle({colors: GREYS, range: [10, 23], shares: null, steps: null, sharpen: 0, isotherm: null});
        tick();
        expect(source.loaded()).toBe(false);
        const m = model([[4, 2], [2, 2]]);
        const originals = m.meshes.map((x) => x.material.map);
        scene.children.push(m);
        tick();
        await flush();
        await flush();
        expect(source.loaded()).toBe(true);
        expect(timers.every((t) => t === null)).toBe(true);
        expect(Recolour.fetchValues.mock.calls.map((c) => c[0])).toEqual(
            [0, 1].map((i) => "/api/plugins/dji-thermal/projects/1/tasks/" + TASK.id + "/inspector/model/" + i + "/values"));
        m.meshes.forEach((mesh, i) => {
            expect(mesh.material.map).toBeInstanceOf(THREE.CanvasTexture);
            expect(mesh.material.map.flipY).toBe(false);
            expect(mesh.material.map.magFilter).toBe(3);
            expect(mesh.material.needsUpdate).toBe(true);
            expect(originals[i].dispose).toHaveBeenCalled();
        });
        // The first material's hottest texel (15 °C, of 10..23) is a grey of its share; its empty texels take a
        // patch's colours, not black
        const drawn = canvases[0].ctx.putImageData.mock.calls[0][0].data;
        expect(drawn[5 * 4]).toBe(Math.round((15 - 10) / 13 * 255));
        expect(drawn[2 * 4 + 3]).toBe(255);
        expect(drawn[2 * 4]).toBe(drawn[1 * 4]);
        // Coloured again with another style: the same canvas, its texture marked for upload
        source.restyle({colors: [0xff0000ff, 0xff0000ff], range: [10, 23], shares: null, steps: null, sharpen: 0, isotherm: null});
        expect(canvases).toHaveLength(2);
        expect(m.meshes[0].material.map.needsUpdate).toBe(true);
    });

    test("reads the temperature of the texel a ray hit, and says where there is none", async () => {
        const source = make();
        await source.ready;
        const m = model([[4, 2], [2, 2]]);
        scene.children.push(m);
        tick();
        await flush();
        await flush();
        const hit = (mesh, x, y) => ({object: mesh, uv: {x, y}});
        expect(source.reading(hit(m.meshes[1], 0.75, 0.75))).toEqual({valid: true, temperature: 23, reason: null});
        expect(source.reading(hit(m.meshes[0], 0.6, 0.1))).toEqual({valid: false, temperature: null, reason: "nodata"});
        expect(source.reading(hit({material: {}}, 0.5, 0.5)).reason).toBe("outside");
    });

    test("fetches the values before WebODM shows the model (the point cloud reads them), and colours a reduced texture at its size", async () => {
        const source = make();
        await source.ready;
        await flush();
        expect(Recolour.fetchValues).toHaveBeenCalledTimes(2);
        expect(source.valueAt(1, {x: 0.75, y: 0.75})).toBe(23);
        source.restyle({colors: GREYS, range: [10, 23], shares: null, steps: null, sharpen: 0, isotherm: null});
        const m = model([[2, 1], [1, 1]]);       // a phone's: each texture half the size
        scene.children.push(m);
        tick();
        const small = canvases.filter((c) => c.ctx.drawImage && c.ctx.drawImage.mock.calls.length);
        expect(small).toHaveLength(2);
        expect(small[0].ctx.drawImage.mock.calls[0].slice(1)).toEqual([0, 0, 2, 1]);
        expect(m.meshes[0].material.map.image).toBe(small[0]);
    });

    test("reads a hit on the plugin's own copy of the model by its material's index", async () => {
        const source = make();
        await source.ready;
        await flush();
        const copy = {object: {material: {__dtMaterial: 1}}, uv: {x: 0.25, y: 0.25}};
        expect(source.reading(copy)).toEqual({valid: true, temperature: 20, reason: null});
        expect(source.reading({object: {material: {}}, uv: {x: 0, y: 0}}).reason).toBe("outside");
    });

    test("puts the model's own look back when detached", async () => {
        const source = make();
        await source.ready;
        source.restyle({colors: GREYS, range: [10, 23], shares: null, steps: null, sharpen: 0, isotherm: null});
        const m = model([[4, 2], [2, 2]]);
        const originals = m.meshes.map((x) => x.material.map);
        scene.children.push(m);
        tick();
        await flush();
        await flush();
        const swapped = m.meshes[0].material.map;
        source.detach();
        expect(m.meshes.map((x) => x.material.map)).toEqual(originals);
        expect(swapped.dispose).toHaveBeenCalled();
    });

    test("shows the model as WebODM draws it while plain, and coloured again after, in the style set meanwhile", async () => {
        const source = make();
        await source.ready;
        source.restyle({colors: GREYS, range: [10, 23], shares: null, steps: null, sharpen: 0, isotherm: null});
        const m = model([[4, 2], [2, 2]]);
        const originals = m.meshes.map((x) => x.material.map);
        scene.children.push(m);
        tick();
        await flush();
        await flush();
        const coloured = m.meshes.map((x) => x.material.map);
        expect(coloured[0]).not.toBe(originals[0]);
        source.plain(true);
        expect(m.meshes.map((x) => x.material.map)).toEqual(originals);
        // A palette or range changed meanwhile doesn't colour it
        source.restyle({colors: GREYS, range: [0, 50], shares: null, steps: null, sharpen: 0, isotherm: null});
        expect(m.meshes.map((x) => x.material.map)).toEqual(originals);
        source.plain(false);
        expect(m.meshes.map((x) => x.material.map)).toEqual(coloured);
        expect(coloured[0].dispose).not.toHaveBeenCalled();
    });

    test("finds the model in the group WebODM 4.1 adds it to, beside the photos' cameras, and is hidden with it", async () => {
        const source = make(), m = model([[4, 2], [2, 2]]), camera = {isMesh: true, material: {name: "camera"}};
        const group = {children: [camera, m], visible: true, traverse(fn) { fn(this); fn(camera); m.traverse(fn); }};
        m.parent = group;
        await source.ready;
        scene.children.push(group);
        tick();
        expect(source.shown()).toBe(true);
        m.visible = false;
        expect(source.shown()).toBe(false);
        m.visible = true;
        group.visible = false;
        expect(source.shown()).toBe(false);
        expect(source.coarse()).toBeNull();
    });

    test("a request for values that fails is made again, and one that keeps failing is said where it's read", async () => {
        let left = 1;
        Recolour.fetchValues.mockImplementation((url) => {
            if (url.endsWith("/1/values")) return Promise.reject(new Error("HTTP 502"));
            if (left-- > 0) return Promise.reject(new Error("HTTP 502"));
            return Promise.resolve({values: Float32Array.from(VALUES[0]), flags: null, width: 4, height: 2, margin: 0, sigma: 1});
        });
        const source = make();
        await source.ready;
        await source.values();
        const read = (i) => source.reading({object: {material: {__dtMaterial: i}}, uv: {x: 0.1, y: 0.1}});
        expect(read(0)).toEqual({valid: true, temperature: 10, reason: null});
        expect(read(1).reason).toBe("failed");
        expect(waits.filter((ms) => ms === Model3D.RETRY_MS[1])).toHaveLength(1);
    });

    test("asks again whether the model holds temperatures when the server doesn't answer", async () => {
        const answers = [() => Promise.reject(new TypeError("Failed to fetch")), () => Promise.resolve({ok: false, status: 502, json: () => Promise.reject(new Error("HTML"))})];
        fetchFn = jest.fn(() => (answers.length ? answers.shift()() : json(DESCRIPTION)));
        await expect(make().ready).resolves.toEqual(DESCRIPTION);
        expect(fetchFn).toHaveBeenCalledTimes(3);
    });

    describe("streamed by WebODM 4.1", () => {
        const GREY = {low: -20, high: 60}, STYLE = {colors: GREYS, range: [10, 30], shares: null, steps: null, sharpen: 0, isotherm: null};
        // As WebODM's NXTObject: the material set is given to the pieces it has, and to those that come
        function streamed() {
            const group = {children: [], visible: true, traverse() {}};
            const own = {name: "WebODM's"}, set = [];
            const nxt = {isNXTObject: true, visible: true, parent: group, children: [], material_: own, set,
                         get material() { return this.material_; }, set material(m) { this.material_ = m; set.push(m); }};
            group.children.push(nxt);
            scene.children.push(group);
            return {group, nxt, own};
        }
        function describedWith(grey) { fetchFn = jest.fn(() => json(Object.assign({}, DESCRIPTION, {grey}))); }
        const colourAt = (nxt, celsius) => {
            const shader = {uniforms: {}, fragmentShader: "void main() {\n#include <map_fragment>\n}"};
            nxt.material.onBeforeCompile(shader);
            const t = shader.uniforms.dtColours.value, i = Math.round((celsius - GREY.low) / (GREY.high - GREY.low) * (t.width - 1));
            return Array.from(t.data.slice(i * 4, i * 4 + 4));
        };

        test("is drawn in the palette from its greys, over the temperatures they stand for", async () => {
            describedWith(GREY);
            const source = make(), {nxt} = streamed();
            await source.ready;
            source.restyle(STYLE);
            tick();
            expect(source.shown()).toBe(true);
            expect(colourAt(nxt, 5)).toEqual([0, 0, 0, 255]);
            expect(colourAt(nxt, 20)[0]).toBeGreaterThan(125);
            expect(colourAt(nxt, 20)[0]).toBeLessThan(130);
            expect(colourAt(nxt, 40)).toEqual([255, 255, 255, 255]);
            expect(source.coarse().step).toBeCloseTo(80 / 255, 6);
            const shader = {uniforms: {}, fragmentShader: "void main() {\n#include <map_fragment>\n}"};
            nxt.material.onBeforeCompile(shader);
            expect(shader.fragmentShader).toMatch(/uniform sampler2D dtColours;[^]*texture2D\(dtColours/);
            expect(shader.fragmentShader).not.toMatch(/#include <map_fragment>/);
        });

        test("takes another range and an isotherm without its pieces being given a material again", async () => {
            describedWith(GREY);
            const source = make(), {nxt} = streamed();
            await source.ready;
            source.restyle(STYLE);
            tick();
            source.restyle(Object.assign({}, STYLE, {range: [0, 10], isothermPaint: {rgb: [255, 0, 0], limits: [20, null]}}));
            expect(nxt.set).toHaveLength(1);
            expect(colourAt(nxt, 15)).toEqual([255, 255, 255, 255]);
            expect(colourAt(nxt, 25)).toEqual([255, 0, 0, 255]);
        });

        test("is WebODM's own while plain, and after the Inspector is taken away", async () => {
            describedWith(GREY);
            const source = make(), {nxt, own} = streamed();
            await source.ready;
            source.restyle(STYLE);
            tick();
            const coloured = nxt.material;
            source.plain(true);
            expect(nxt.material).toBe(own);
            source.restyle(STYLE);
            expect(nxt.material).toBe(own);
            source.plain(false);
            expect(nxt.material).toBe(coloured);
            source.detach();
            expect(nxt.material).toBe(own);
        });

        test("is left as it is, and said so, when its greys aren't temperatures on one scale", async () => {
            describedWith(null);
            const source = make(), {nxt, own} = streamed();
            await source.ready;
            source.restyle(STYLE);
            tick();
            expect(nxt.material).toBe(own);
            expect(source.coarse()).toEqual({step: null});
        });

        test("that WebODM gives up is followed by the GLB it loads instead, coloured from its exact temperatures", async () => {
            describedWith(GREY);
            const source = make(), {group, nxt} = streamed();
            await source.ready;
            source.restyle(STYLE);
            tick();
            group.children = [];
            nxt.parent = null;
            tick();
            expect(source.loaded()).toBe(false);
            const m = model([[4, 2], [2, 2]]);
            m.parent = group;
            group.children = [m];
            tick();
            await source.values();
            expect(source.coarse()).toBeNull();
            expect(m.meshes[0].material.map).toBeInstanceOf(THREE.CanvasTexture);
            expect(timers.every((t) => t === null)).toBe(true);
        });

        test("is read on the plugin's own copy of the GLB, loaded again when it failed", async () => {
            describedWith(GREY);
            const copy = model([[4, 2], [2, 2]]);
            copy.updateMatrixWorld = jest.fn();
            let fails = 1;
            const withLoader = Object.assign({}, THREE, {GLTFLoader: function () {
                this.load = (url, done, progress, failed) => (fails-- > 0 ? failed(new Error()) : done({scene: copy}));
            }});
            const source = Model3D.source({scene: {scene}}, {fetchFn, THREE: withLoader, task: TASK, document: {createElement: fakeCanvas},
                setInterval: (fn) => { timers.push(fn); return timers.length; }, clearInterval: () => {}});
            streamed();
            await source.ready;
            tick();
            await expect(source.meshes()).resolves.toEqual([]);
            await expect(source.meshes()).resolves.toEqual(copy.meshes);
            await source.values();
            expect(source.reading({object: copy.meshes[1], uv: {x: 0.75, y: 0.75}}).temperature).toBe(23);
        });
    });
});

describe("the 3D Inspector's palette", () => {
    const display = {palette: "ironred", palettes: ["ironred", "whitehot"], colormaps: ["magma", "viridis"]};

    test("is the user's, else the task's, else WebODM's for a thermal orthophoto", () => {
        expect(Inspector3D.openingPalette(display, {palette: "whitehot"})).toBe("ironred");
        expect(Inspector3D.openingPalette(Object.assign({}, display, {palette: ""}), {palette: "whitehot"})).toBe("whitehot");
        expect(Inspector3D.openingPalette(Object.assign({}, display, {palette: "gone"}), {palette: ""})).toBe("magma");
        // A public page has no preferences: the task's
        expect(Inspector3D.openingPalette(null, {palette: "whitehot"})).toBe("whitehot");
    });

    test("uses the 2D Inspector's palette list", () => {
        expect(Inspector.paletteOptions(display).map((o) => o[0])).toEqual(["ironred", "whitehot", "magma", "viridis"]);
    });
});
