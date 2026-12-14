// A thermal dataset's Convert tab: dji-thermal-cli's settings (starting from the user's saved defaults, else the WebODM
// plan's, else dji-thermal-cli's, or any of them chosen), converting with them, and the dataset's conversions side by side, each with its
// settings, the files written and its downloads.
(function (root) {
    var core = root.ThermalAnalyzerCore || (typeof require !== "undefined" ? require("./analyzer_core") : null);
    var esc = function (t) { return core.escapeHtml(t); };

    var STATUS_LABELS = {converting: "Converting", ready: "Converted", failed: "Failed", canceled: "Canceled"};
    // As the DJI Thermal Task panel names them (thermal/MeasurementSettings.jsx), in its order
    var DISTANCE_MODES = [["embedded", "As recorded"], ["lrf", "Laser rangefinder, else as recorded (Experimental)"], ["fixed", "Set for all photos"]];
    var UNIT_LABELS = {C: "°C", F: "°F", K: "K"};
    // The measurement parameters with the analysis' column of each image's recorded value (Celsius for temperatures)
    var MEASUREMENTS = [
        {key: "emissivity", label: "Emissivity", hint: "emissivity", digits: 2, step: "0.01"},
        {key: "reflected_temp", label: "Reflected temperature", hint: "reflection", temperature: true},
        {key: "ambient_temp", label: "Ambient temperature", hint: "ambient", temperature: true},
        {key: "humidity", label: "Relative humidity", unit: "%", hint: "humidity", digits: 0}
    ];
    var GIMBAL = [["gimbal_yaw", "Yaw"], ["gimbal_pitch", "Pitch"], ["gimbal_roll", "Roll"]];
    var PITCH_LIMIT = -80;     // the pitch limit ticked: the nadir frames, as the WebODM plan
    var RESULTS_SHOWN = 500;   // files listed in a conversion's results
    var FIGURES_POLL_MS = 2000;     // a conversion's Files loaded again while its frames are being measured

    // The settings that are temperatures (in the settings' unit, the files'): the form shows them in the user's
    var TEMPERATURES = ["reflected_temp", "ambient_temp", "range_min", "range_max", "replace_above", "replace_above_value",
                        "replace_below", "replace_below_value"];

    // Settings with their temperatures from one unit to another ("nodata" kept)
    function settingsIn(s, from, to) {
        var out = Object.assign({}, s);
        TEMPERATURES.forEach(function (k) {
            if (typeof out[k] === "number") out[k] = Math.round(core.convertTemp(out[k], from, to) * 10000) / 10000;
        });
        return out;
    }

    // What the flight recorded (medians of its thermal frames), shown beside each measurement parameter
    function recorded(analysis) {
        var thermal = ((analysis || {}).files || []).filter(function (f) { return f.kind === "thermal"; });
        var out = {};
        ["distance", "lrf", "humidity", "emissivity", "reflection", "ambient"].forEach(function (k) {
            out[k] = core.median(thermal.map(function (f) { return f[k]; }));
        });
        // The images' own palettes, the most used first: [[name, frames]]
        var counts = {};
        thermal.forEach(function (f) { if (f.palette) counts[f.palette] = (counts[f.palette] || 0) + 1; });
        out.palettes = Object.keys(counts).map(function (k) { return [k, counts[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
        return out;
    }

    function blank(v) { return v === null || v === undefined || v === ""; }
    function value(v) { return blank(v) ? "" : String(v); }

    function numberInput(key, v, attrs) {
        return '<input type="number" class="form-control input-sm" name="' + key + '" value="' + esc(value(v)) + '"' + (attrs || "") + ">";
    }

    function field(label, html, help) {
        return '<div class="form-group ta-field"><label>' + esc(label) + "</label>" + html +
            (help ? '<span class="help-block">' + help + "</span>" : "") + "</div>";
    }

    function recordedText(v, digits, unit) {
        return blank(v) ? "Not recorded" : "Recorded: " + core.formatNumber(v, digits === undefined ? 1 : digits, unit || "");
    }

    // The settings the photos' cameras give a range for (the server's conversions.RANGED), and their names
    var RANGED = [["distance", "Distance to the target"]].concat(MEASUREMENTS.map(function (m) { return [m.key, m.label]; }));
    // A setting's range as the frames' cameras accept it (ranges: the dataset's, temperatures in °C), in unit (a
    // temperature's; the user's when not given): "1 to 300 m", "-40 to 100 °C"; "" without one
    function rangeText(key, ranges, unit) {
        var r = (ranges || {})[key];
        if (!r) return "";
        var m = MEASUREMENTS.filter(function (x) { return x.key === key; })[0] || {};
        if (m.temperature) {
            var to = unit || core.userUnit();
            return num(core.convertTemp(r[0], "C", to), 1) + " to " + num(core.convertTemp(r[1], "C", to), 1) + " " + core.unitSymbol(to);
        }
        return num(r[0], 2) + " to " + num(r[1], 2) + (key === "distance" ? " m" : m.unit ? " " + m.unit : "");
    }

    // The first measurement value (settings as read, in their unit) outside what the frames' cameras accept, in words:
    // dji-thermal-cli would refuse every frame of those cameras; null when all are in range or there are no ranges
    function rangeProblem(s, ranges) {
        for (var i = 0; i < RANGED.length; i++) {
            var key = RANGED[i][0], r = (ranges || {})[key], v = s[key];
            if (!r || typeof v !== "number") continue;
            var m = MEASUREMENTS.filter(function (x) { return x.key === key; })[0] || {};
            var c = m.temperature ? core.convertTemp(v, s.unit || "C", "C") : v;
            if (c < r[0] - 1e-6 || c > r[1] + 1e-6) {
                return RANGED[i][1] + " is outside what the photos' cameras accept: " + rangeText(key, ranges) + ".";
            }
        }
        return null;
    }

    // The settings form, its temperatures in the user's unit. meta: {products, palettes}; rec: recorded(analysis), in °C
    function formHtml(s, meta, rec, ranges) {
        rec = rec || {};
        var withRange = function (text, key) { var r = rangeText(key, ranges); return r ? text + "; range " + r : text; };
        var unit = core.unitOf(s.unit || core.userUnit()), u = core.unitSymbol(core.userUnit());
        var shown = settingsIn(s, unit, core.userUnit());
        TEMPERATURES.forEach(function (k) { if (typeof shown[k] === "number") shown[k] = Math.round(shown[k] * 100) / 100; });
        s = shown;
        var outputs = s.outputs || [];
        var chosen = {};
        outputs.forEach(function (o) { var p = o.split(":"); chosen[p[0]] = p[1]; });

        var products = (meta.products || []).map(function (p) {
            var on = chosen[p.product] !== undefined;
            return '<div class="ta-output"><label class="checkbox-inline" title="' + esc(p.description) + '"><input type="checkbox" name="output" value="' +
                esc(p.product) + '"' + (on ? " checked" : "") + "> " +
                (productNames[p.product] ? esc(productNames[p.product]) + " " : "") + "<code>" + esc(p.product) + "</code></label> " +
                '<select class="form-control input-sm" name="format-' + esc(p.product) + '">' + p.formats.map(function (f) {
                    return '<option value="' + esc(f) + '"' + (chosen[p.product] === f ? " selected" : "") + ">" + esc(f.toUpperCase()) + "</option>";
                }).join("") + '</select> <span class="text-muted">' + esc(p.description) + "</span></div>";
        }).join("");

        var fixed = typeof s.distance === "number";
        var distanceHelp = recordedText(rec.distance, 1, " m") + "; laser rangefinder: " +
            (blank(rec.lrf) ? "none" : core.formatNumber(rec.lrf, 1, " m")) + " (medians)";
        var distance = field("Distance to the target",
            '<div class="ta-inline"><select class="form-control input-sm" name="distance_mode">' + DISTANCE_MODES.map(function (m) {
                var sel = fixed ? m[0] === "fixed" : m[0] === s.distance;
                return '<option value="' + m[0] + '"' + (sel ? " selected" : "") + ">" + esc(m[1]) + "</option>";
            }).join("") + "</select>" + numberInput("distance", fixed ? s.distance : "", ' step="0.1" min="0.1" placeholder="m"' + (fixed ? "" : " hidden")) +
            "</div>", esc(withRange(distanceHelp, "distance") + ". As recorded measures with the distance the drone's thermal " +
                "camera was set to for the flight, as DJI intends. Laser rangefinder (Experimental) gives each photo's rangefinder " +
                "distance to DJI's automatic correction for the air, which at flight heights can make temperatures differ greatly " +
                "from the photo as its camera recorded them"));
        var measurement = MEASUREMENTS.map(function (m) {
                var hint = m.temperature ? core.convertTemp(rec[m.hint], "C") : rec[m.hint];
                var label = m.label + (m.temperature ? " (" + u + ")" : m.unit ? " (" + m.unit + ")" : "");
                var placeholder = blank(hint) ? "As recorded" : "As recorded (" + core.formatNumber(hint, m.digits === undefined ? 1 : m.digits) + ")";
                return field(label, numberInput(m.key, s[m.key], ' step="' + (m.step || "any") + '" placeholder="' + esc(placeholder) + '"'),
                    esc(withRange(recordedText(hint, m.digits, m.temperature ? " " + u : m.unit ? " " + m.unit : ""), m.key)));
            }).join("") + distance +
            field("Unit of the files", '<select class="form-control input-sm" name="unit">' + ["C", "F", "K"].map(function (k) {
                return '<option value="' + k + '"' + (k === unit ? " selected" : "") + ">" + UNIT_LABELS[k] + "</option>";
            }).join("") + "</select>", "The unit of the mosaics' temperature TIFFs and of the frame page's temperature downloads; the frames' TIFFs are in the units ticked in Outputs. The temperatures here are in yours (" + esc(u) + ").");

        var own = rec.palettes || [];
        var ownText = own.length === 1 ? " (" + own[0][0] + ")" : own.length ? " (" + own.map(function (p) { return p[0] + " on " + p[1]; }).join(", ") + ")" : "";
        var look = field("Palette", '<select class="form-control input-sm" name="palette"><option value="">Each image\'s own' + esc(ownText) + "</option>" +
                (meta.palettes || []).map(function (p) {
                    return '<option value="' + esc(p) + '"' + (p === s.palette ? " selected" : "") + ">" + esc(p) + "</option>";
                }).join("") + "</select>", "Used for the colour outputs.") +
            field("Colour range (" + u + ")", '<div class="ta-inline">' + numberInput("range_min", s.range_min, ' step="any" placeholder="from"') +
                numberInput("range_max", s.range_max, ' step="any" placeholder="to"') + "</div>",
                "Both, or neither for each image's own range. Also the range of the 16-bit grey outputs.");

        var pitched = !blank(s.max_pitch);
        var frames = '<div class="checkbox ta-pitch"><label><input type="checkbox" name="pitch_limit"' + (pitched ? " checked" : "") +
                "> Only frames looking down: a gimbal pitch at or below</label> " +
                numberInput("max_pitch", pitched ? s.max_pitch : PITCH_LIMIT, ' step="1" min="-90" max="90" aria-label="Pitch limit"' + (pitched ? "" : " disabled")) +
                ' <span class="text-muted">°</span><span class="help-block">As the WebODM plan: oblique frames mix viewing angles and sky into a map\'s ' +
                "temperatures. Unticked, every frame goes in (for a 3D model).</span></div>" +
            '<div class="ta-normalize"><div class="checkbox"><label><input type="checkbox" name="normalize"' + (s.normalize ? " checked" : "") +
                "> Normalize: one ambient and reflected temperature for every frame</label>" +
                '<span class="help-block">The flight\'s medians of the values the camera recorded, unless given in Measurement: ' +
                "no jumps between frames where the recorded values change.</span></div>" +
            '<div class="checkbox"><label><input type="checkbox" name="harmonize"' + (harmonizes(s) ? " checked" : "") +
                "> Harmonize: each frame's drift against its overlapping neighbours removed</label>" +
                '<span class="help-block">The camera drifts between its recalibrations: removing it leaves no seams in a map. ' +
                "Compares the frames' overlaps, which takes a while; frames that can't be placed keep theirs. Normalizes too. " +
                "Recommended for processing into a map.</span></div></div>";

        var adjust = field("Gimbal override (°)", '<div class="ta-inline">' + GIMBAL.map(function (g) {
                return numberInput(g[0], s[g[0]], ' step="any" placeholder="' + g[1] + '" title="' + g[1] + '"');
            }).join("") + "</div>", "Replaces the recorded gimbal angles in every output's metadata.") +
            ["above", "below"].map(function (side) {
                var v = s["replace_" + side + "_value"];
                var nodata = v === "nodata";
                return field("Replace temperatures " + side + " (" + u + ")", '<div class="ta-inline">' +
                    numberInput("replace_" + side, s["replace_" + side], ' step="any" placeholder="threshold"') +
                    numberInput("replace_" + side + "_value", nodata ? "" : v, ' step="any" placeholder="with"' + (nodata ? " disabled" : "")) +
                    '<label class="checkbox-inline"><input type="checkbox" name="replace_' + side + '_nodata"' + (nodata ? " checked" : "") + "> with no data</label></div>");
            }).join("") +
            '<div class="checkbox"><label><input type="checkbox" name="strip_location"' + (s.strip_location ? " checked" : "") +
            "> Strip the location and identifiers from the outputs</label></div>";

        // In the order of the work: which frames, what is written, how it is measured, how it is coloured, the rest
        return '<details class="ta-section" open><summary><h4>Frames</h4></summary>' + frames + "</details>" +
            '<details class="ta-section ta-section-outputs"><summary><h4>Outputs</h4> <span class="ta-section-chips" data-chips="outputs"></span></summary>' + products +
            field("Compression (TIFF)", '<select class="form-control input-sm" name="compression">' + ["deflate", "none"].map(function (c) {
                return '<option value="' + c + '"' + (c === s.compression ? " selected" : "") + ">" + c + "</option>";
            }).join("") + "</select>") +
            '<div class="checkbox"><label><input type="checkbox" name="mosaics"' + (s.mosaics ? " checked" : "") +
            "> Mosaics: the frames placed side by side, as converted and harmonized, to see on a map</label>" +
            '<span class="help-block">Built after converting, from the frames\' positions and angles (no WebODM task needed).</span></div>' +
            "</details>" +
            '<details class="ta-section" open><summary><h4>Measurement</h4></summary><p class="text-muted">Left empty, each photo keeps the value its camera recorded.</p>' + measurement + "</details>" +
            '<details class="ta-section ta-section-colours" open' + (colours(s) ? "" : " hidden") + '><summary><h4>Colours</h4></summary>' + look + "</details>" +
            '<details class="ta-section"' + (!blank(s.gimbal_yaw) || !blank(s.gimbal_pitch) || !blank(s.gimbal_roll) || !blank(s.replace_above) ||
                !blank(s.replace_below) || s.strip_location ? " open" : "") + '><summary><h4>Adjustments</h4></summary>' + adjust + "</details>";
    }

    // The settings as the form shows them ("" for an empty number: the server keeps the embedded value), the temperatures
    // typed in the user's unit given in the files'
    function readForm(form) {
        var get = function (name) { return form.querySelector('[name="' + name + '"]'); };
        var num = function (name) { var el = get(name); return el && el.value !== "" ? Number(el.value) : null; };
        var s = {};
        var mode = get("distance_mode").value;
        s.distance = mode === "fixed" ? num("distance") : mode;
        if (mode === "fixed" && s.distance === null) s.distance = "";
        MEASUREMENTS.forEach(function (m) { s[m.key] = num(m.key); });
        s.unit = get("unit").value;
        s.palette = get("palette").value || null;
        s.range_min = num("range_min");
        s.range_max = num("range_max");
        GIMBAL.forEach(function (g) { s[g[0]] = num(g[0]); });
        ["above", "below"].forEach(function (side) {
            s["replace_" + side] = num("replace_" + side);
            s["replace_" + side + "_value"] = get("replace_" + side + "_nodata").checked ? "nodata" : num("replace_" + side + "_value");
        });
        s.strip_location = get("strip_location").checked;
        s.harmonize = get("harmonize").checked;
        s.normalize = get("normalize").checked || s.harmonize;
        s.max_pitch = get("pitch_limit").checked ? (num("max_pitch") === null ? PITCH_LIMIT : num("max_pitch")) : null;
        s.compression = get("compression").value;
        s.mosaics = get("mosaics").checked;
        s.outputs = [].filter.call(form.querySelectorAll('input[name="output"]'), function (c) { return c.checked; }).map(function (c) {
            return c.value + ":" + get("format-" + c.value).value;
        });
        return settingsIn(s, core.userUnit(), s.unit);
    }

    // The settings of the WebODM plan's process command (its arguments, as dji-thermal-cli's CLI takes them), on the defaults
    var PLAN_NUMBERS = {"--max-pitch": "max_pitch", "--emissivity": "emissivity", "--humidity": "humidity",
                        "--reflected-temp": "reflected_temp", "--ambient-temp": "ambient_temp"};
    function planSettings(args, defaults) {
        var s = JSON.parse(JSON.stringify(defaults || {}));
        var outputs = [], planUnit = "C", given = {};
        for (var i = 0; i < (args || []).length; i++) {
            var a = args[i], next = args[i + 1];
            if (a === "-o" || a === "--outputs") {
                String(next).split(",").forEach(function (o) {
                    if (o) outputs.push(o.indexOf(":") < 0 ? o : o.replace(/:tif$/, ":tiff"));
                });
                i++;
            } else if (a === "--normalize") {
                s.normalize = s.harmonize = true;
            } else if (a === "--distance") {
                s.distance = isNaN(Number(next)) ? next : Number(next);
                i++;
            } else if (a === "--unit") {
                planUnit = core.unitOf(String(next).toUpperCase());
                i++;
            } else if (PLAN_NUMBERS[a]) {
                given[PLAN_NUMBERS[a]] = Number(next);
                i++;
            }
        }
        if (outputs.length) s.outputs = outputs;
        return Object.assign(s, settingsIn(given, planUnit, s.unit || "C"));
    }

    // What stops the settings from being sent, or null
    function formProblem(s) {
        if (s.distance === "") return "Enter the distance to the target, or choose another distance.";
        if (!s.outputs.length) return "Choose at least one output.";
        if ((s.range_min === null) !== (s.range_max === null)) return "Give both ends of the colour range, or neither.";
        return null;
    }

    function round2(v) { return typeof v === "number" ? Math.round(v * 100) / 100 : v; }
    function same(a, b) { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); }
    function num(v, digits) { return String(Number(Number(v).toFixed(digits === undefined ? 2 : digits))); }

    // Outputs alike as sets, an output without a format (the plan's "pseudo") alike with any format of its product
    function sameOutputs(a, b) {
        var products = function (list) {
            var out = {};
            (list || []).forEach(function (o) { var p = o.split(":"); out[p[0]] = p[1] || "*"; });
            return out;
        };
        var pa = products(a), pb = products(b);
        var ka = Object.keys(pa).sort(), kb = Object.keys(pb).sort();
        return same(ka, kb) && ka.every(function (k) { return pa[k] === "*" || pb[k] === "*" || pa[k] === pb[k]; });
    }

    // The outputs' names in words, from the server (conversions.PRODUCT_NAMES, with the dataset)
    var productNames = {};
    function setProductNames(names) { productNames = names || {}; }
    var COLOURED = ["pseudo", "rjpeg"];     // as conversions.COLOURED: the outputs drawn in the palette

    // An output ("temp_c:tiff", or a product alone) in words, as conversions.output_text: "°C TIFF", "colour PNG"
    function outputText(o) {
        var p = o.split(":");
        var name = productNames[p[0]] || p[0];
        return p[0] === "rjpeg" ? name : name + " " + (p[1] ? p[1].toUpperCase() : "images");
    }
    function colouredOutputs(s) {
        return (s.outputs || []).filter(function (o) { return COLOURED.indexOf(o.split(":")[0]) >= 0; });
    }
    // Whether the Colours section applies: a colour output (its palette and range) or a 16-bit grey one (its range)
    function colours(s) {
        return colouredOutputs(s).length > 0 || (s.outputs || []).some(function (o) { return o.split(":")[0] === "gray16"; });
    }

    // The settings told apart in the summaries: each with its form fields and its text (u: the temperatures' unit symbol)
    var DIFFERENCES = [
        {key: "outputs", fields: ["output"], same: sameOutputs, text: function (s) { return (s.outputs || []).map(outputText).join(", ") || "no outputs"; }},
        {key: "compression", fields: ["compression"], text: function (s) { return s.compression === "none" ? "no compression" : s.compression + " compression"; }},
        {key: "mosaics", fields: ["mosaics"], text: function (s) { return s.mosaics ? "mosaics" : "no mosaics"; }},
        {key: "distance", fields: ["distance_mode", "distance"], text: function (s) {
            return typeof s.distance === "number" ? "distance " + num(s.distance, 1) + " m" :
                s.distance === "embedded" ? "recorded distance" : s.distance === "" ? "distance not given" : "rangefinder distance";
        }}
    ].concat(MEASUREMENTS.map(function (m) {
        var name = m.label.replace(/ temperature$/, "").replace(/^Relative /, "").toLowerCase();
        return {key: m.key, fields: [m.key], text: function (s, u) {
            return blank(s[m.key]) ? "each image's " + m.label.toLowerCase() : name + " " + num(s[m.key]) + (m.temperature ? " " + u : m.unit || "");
        }};
    })).concat([
        {key: "unit", fields: ["unit"], text: function (s) { return "files in " + UNIT_LABELS[core.unitOf(s.unit)]; }},
        {key: "normalize", fields: ["normalize", "harmonize"], text: function (s) {
            return harmonizes(s) ? "harmonized" : s.normalize ? "normalized" : "not normalized";
        }},
        {key: "max_pitch", fields: ["max_pitch"], text: function (s) { return blank(s.max_pitch) ? "all frames" : "pitch ≤ " + num(s.max_pitch) + "°"; }},
        {key: "palette", fields: ["palette"], text: function (s) {
            return colouredOutputs(s).map(outputText).join(", ") + " in " + (s.palette || "each image's palette");
        }},
        {key: "range", fields: ["range_min", "range_max"], text: function (s, u) {
            return blank(s.range_min) && blank(s.range_max) ? "each image's range" : "range " + num(s.range_min) + " to " + num(s.range_max) + " " + u;
        }},
        {key: "gimbal", fields: GIMBAL.map(function (g) { return g[0]; }), text: function (s) {
            var given = GIMBAL.filter(function (g) { return !blank(s[g[0]]); });
            return given.length ? "gimbal " + given.map(function (g) { return g[1].toLowerCase() + " " + num(s[g[0]]) + "°"; }).join(", ") : "recorded gimbal";
        }}
    ]).concat(["above", "below"].map(function (side) {
        var k = "replace_" + side;
        return {key: k, fields: [k, k + "_value", k + "_nodata"], text: function (s, u) {
            if (blank(s[k])) return "nothing replaced " + side;
            var v = s[k + "_value"];
            return side + " " + num(s[k]) + " " + u + " → " + (v === "nodata" ? "no data" : blank(v) ? "?" : num(v) + " " + u);
        }};
    })).concat([
        {key: "strip_location", fields: ["strip_location"], text: function (s) { return s.strip_location ? "location stripped" : "location kept"; }}
    ]);

    // The settings' values compared, of one difference
    function valuesOf(d, s) {
        if (d.key === "outputs") return s.outputs || [];
        var fields = {distance: ["distance"], range: ["range_min", "range_max"], replace_above: ["replace_above", "replace_above_value"],
                      replace_below: ["replace_below", "replace_below_value"], gimbal: GIMBAL.map(function (g) { return g[0]; })}[d.key] || [d.key];
        return fields.map(function (f) {
            var v = s[f];
            if (f === "unit") return core.unitOf(v);
            if (f === "harmonize") return harmonizes(s);
            if (typeof v === "boolean" || f === "normalize" || f === "strip_location" || f === "mosaics") return !!v;
            return blank(v) ? null : round2(v);
        });
    }

    // What the settings change from the defaults, and where they're off the WebODM plan (where the plan differs from
    // the defaults): [{key, text, changed, offPlan, plan (the plan's text)}], the temperatures in the unit shown
    function differences(s, defaults, plan, shown) {
        var at = function (x) { return x ? settingsIn(x, core.unitOf(x.unit), shown) : null; };
        var S = at(s), D = at(defaults || {}), P = at(plan);
        var u = core.unitSymbol(shown);
        var out = [];
        DIFFERENCES.forEach(function (d) {
            if (d.key === "palette" && !colouredOutputs(S).length) return;    // only the coloured outputs have one
            var alike = d.same ? function (a, b) { return d.same(a.outputs, b.outputs); } : function (a, b) { return same(valuesOf(d, a), valuesOf(d, b)); };
            var changed = !alike(S, D);
            var offPlan = !!P && !alike(P, D) && !alike(S, P);
            if (changed || offPlan) out.push({key: d.key, text: d.text(S, u), changed: changed, offPlan: offPlan, plan: P ? d.text(P, u) : null});
        });
        return out;
    }

    // The settings the Outputs section holds
    var OUTPUT_KEYS = ["outputs", "compression", "mosaics"];

    // The differences as chips (none: what to say when there are none), with what "≠ plan" means when one is, unless
    // said already (noLegend)
    var OFF_PLAN_TITLE = "The WebODM plan: ";
    function chipsHtml(diffs, none, noLegend) {
        if (!diffs.length) return '<span class="text-muted">' + esc(none) + "</span>";
        var offPlan = !noLegend && diffs.some(function (d) { return d.offPlan; });
        return '<span class="ta-chips">' + diffs.map(function (d) {
            return '<span class="ta-chip' + (d.changed ? " ta-chip-changed" : "") + (d.offPlan ? " ta-chip-off-plan" : "") + '" data-key="' + d.key + '"' +
                (d.offPlan ? ' title="' + esc(OFF_PLAN_TITLE + d.plan) + '"' : "") + ">" + esc(d.text) + "</span>";
        }).join("") + (offPlan ? '<span class="ta-chips-legend text-muted">≠ plan: differs from the WebODM plan (hover for its value)</span>' : "") + "</span>";
    }

    // The form's fields marked where they change the defaults (with a way back to them) or are off the plan
    function markForm(form, diffs) {
        [].forEach.call(form.querySelectorAll(".ta-changed, .ta-off-plan"), function (el) { el.classList.remove("ta-changed", "ta-off-plan"); });
        [].forEach.call(form.querySelectorAll(".ta-mark-note"), function (el) { el.parentNode.removeChild(el); });
        diffs.forEach(function (diff) {
            var d = DIFFERENCES.filter(function (x) { return x.key === diff.key; })[0];
            var input = form.querySelector('[name="' + d.fields[0] + '"]');
            var box = input && (d.key === "outputs" ? input.closest(".ta-section") : d.key === "normalize" ? input.closest(".ta-normalize") :
                input.closest(".ta-field, .checkbox, .ta-output"));
            if (!box) return;
            if (diff.changed) box.classList.add("ta-changed");
            if (diff.offPlan) box.classList.add("ta-off-plan");
            var note = form.ownerDocument.createElement("span");
            note.className = "ta-mark-note";
            note.innerHTML = (diff.offPlan ? '<span title="' + esc(OFF_PLAN_TITLE + diff.plan) + '">≠ plan: ' + esc(diff.plan) + "</span> " : "") +
                (diff.changed ? '<a href="#" data-reset="' + d.key + '" title="Back to dji-thermal-cli\'s default">default</a>' : "");
            // On its own control's line: a field's label, a checkbox's (harmonized or not, the one it's about)
            var label = d.key === "outputs" ? box.querySelector("h4") : d.key === "normalize" ?
                form.querySelector('[name="' + (diff.plan === "harmonized" || diff.text === "harmonized" ? "harmonize" : "normalize") + '"]').closest("label") :
                box.querySelector("label");
            (label || box).appendChild(note);
        });
    }

    // The settings with one difference back at its default (both in their own unit)
    function resetSetting(s, defaults, key) {
        var out = Object.assign({}, s);
        if (key === "unit") return Object.assign(settingsIn(out, core.unitOf(out.unit), core.unitOf(defaults.unit)), {unit: defaults.unit});
        var d = settingsIn(defaults, core.unitOf(defaults.unit), core.unitOf(out.unit));
        var fields = {range: ["range_min", "range_max"], gimbal: GIMBAL.map(function (g) { return g[0]; }),
                      replace_above: ["replace_above", "replace_above_value"], replace_below: ["replace_below", "replace_below_value"]}[key] || [key];
        fields.forEach(function (f) { out[f] = d[f] === undefined ? null : JSON.parse(JSON.stringify(d[f])); });
        return out;
    }

    // A conversion's label: while harmonizing, its step among the stages; while its mosaics build, theirs
    function statusLabel(c) {
        var label = STATUS_LABELS[c.status] || c.status, stage = c.stage || {};
        if (c.status === "converting" && stage.stage) return "Harmonizing " + stage.step + "/" + stage.steps;
        if (c.status === "converting") label += " " + Math.round((c.progress || 0) * 100) + "%";
        if (c.status === "ready" && c.mosaic_status === "building") label = "Building mosaics " + Math.round((c.mosaic_progress || 0) * 100) + "%";
        return label;
    }

    // A converting conversion's bar, filled by how far its stages are while harmonizing, else by the frames converted,
    // and what it is doing
    function convertingHtml(c) {
        var stage = c.stage || {}, frames = c.frames || {}, settings = c.settings || {};
        var text = c.waiting ? core.WAITING : stage.stage ? "Harmonizing: " + core.stageText(stage) + "…" :
            frames.done ? frames.done + " of " + frames.total + " frames converted" :
            harmonizes(settings) ? "Harmonizing: comparing the frames' overlaps…" :
            settings.normalize ? "Normalizing: reading the frames' recorded temperatures…" : "Starting…";
        var width = stage.stage ? stage.fraction || 0 : c.progress || 0;
        return '<div class="progress"><div class="progress-bar progress-bar-striped active" style="width: ' + Math.round(width * 100) +
            '%;"></div></div><div class="text-muted">' + esc(text) + "</div>";
    }

    // A conversion's mosaics as its card shows them: being built, failed or canceled (those built before kept), or built
    // with frames removed since (built ones: its main action; canChange: they can be built again from here)
    function mosaicHtml(c, canChange) {
        if (c.mosaic_status === "building") {
            return '<div class="progress"><div class="progress-bar progress-bar-striped active" style="width: ' +
                Math.round((c.mosaic_progress || 0) * 100) + '%;"></div></div><div class="text-muted">' +
                esc(core.mosaicLabel({stage: c.mosaic_stage, waiting: c.mosaic_waiting})) + "</div>";
        }
        var before = (c.mosaics || []).length ? " The mosaics built before are kept." : "";
        if (c.mosaic_status === "failed") return '<div class="text-danger">The mosaics failed: ' + esc(c.mosaic_error + (before && !/[.!?]$/.test(c.mosaic_error) ? "." : "") + before) + "</div>";
        if (c.mosaic_status === "canceled") return '<div class="text-muted">Building the mosaics was canceled.' + esc(before) + "</div>";
        if (c.mosaic_outdated && !(c.mosaic_status === "building")) {
            return '<div class="text-warning ta-mosaic-status"><i class="fa fa-exclamation-triangle"></i> The mosaics show frames that aren\'t in the workset.' +
                (canChange ? ' <button type="button" class="btn btn-default btn-xs" data-act="mosaics" title="Build the mosaics again, of the frames the workset keeps">' +
                    '<i class="fa fa-th"></i> Build again</button>' : "") + "</div>";
        }
        return "";
    }

    var TASK_STATUS = {10: "queued", 20: "running", 30: "failed", 40: "completed", 50: "canceled"};
    function taskStatusLabel(t) {
        if (t.last_error) return "failed";
        if (TASK_STATUS[t.status]) return TASK_STATUS[t.status];
        return t.processing_node === null || t.processing_node === undefined ? "waiting for a processing node" : "queued";
    }

    // The tasks made from a conversion, each a link to it in its project (dashboard: the dashboard's URL)
    function tasksHtml(c, dashboard) {
        if (!(c.tasks || []).length) return "";
        return '<div class="ta-conversion-tasks"><i class="fa fa-tasks"></i> ' + (c.tasks.length === 1 ? "Task" : "Tasks") + ": " + c.tasks.map(function (t) {
            return '<a href="' + esc(taskUrl(dashboard, t)) + '">' + esc(t.name) + "</a> (" + esc(taskStatusLabel(t)) + ")";
        }).join(", ") + "</div>";
    }

    // Whether settings harmonize: those saved before harmonize existed did whenever they normalized
    function harmonizes(s) { return !!(s.harmonize === undefined ? s.normalize : s.harmonize); }

    function taskUrl(dashboard, t) {
        return (dashboard || "/dashboard/") + "?project_task_open=" + t.project + "&project_task_expanded=" + t.id;
    }

    function optionValue(v) {
        return v === true ? "" : value(v);
    }

    // A task from a conversion (info: its task endpoint's): its name, the WebODM plan's options to tick and edit, and
    // what stops or warns against it (draft: the fields as they were, to keep across a redraw). The processing node is
    // set in WebODM, which starts processing the task once it has one
    function taskHtml(info, draft, creating) {
        var html = '<div class="ta-task-head"><strong>New task</strong> from ' + core.count(info.frames, "temperature TIFF", "temperature TIFFs") +
            ", in " + esc(info.project.name) + "</div>";
        var close = '<button type="button" class="btn btn-default btn-xs" data-act="task">Close</button>';
        if (info.problems.length) {
            return html + '<div class="text-danger">' + info.problems.map(esc).join("<br>") + '</div><div class="ta-task-actions">' + close + "</div>";
        }
        if (info.warnings.length) {
            html += '<div class="alert alert-warning ta-task-warnings">' + info.warnings.map(esc).join("<br>") +
                (info.process_args.length ? '<br><button type="button" class="btn btn-default btn-xs" data-act="task-plan" title="' +
                    esc(info.process_args.join(" ")) + '"><i class="fa fa-magic"></i> New workset with the plan\'s settings</button>' : "") + "</div>";
        }
        var d = draft || {};
        if (info.options.length) {
            html += optionsFormHtml(info.options, d.options);
        } else {
            html += '<p class="text-muted">The WebODM plan has no options: the task has ODM\'s defaults.</p>';
        }
        html += '<p class="text-muted ta-task-note">The task waits in the project for a processing node: WebODM\'s <em>Set a processing node</em> opens its ' +
            "own panel (the node, the options), and processing starts once it is saved.</p>";
        html += '<div class="ta-task-actions"><input type="text" class="form-control input-sm" name="task-name" maxlength="255" value="' +
            esc(d.name !== undefined ? d.name : info.name) + '" placeholder="Name" aria-label="Task name">' +
            '<button type="button" class="btn btn-primary btn-xs" data-act="task-create"' + (info.can_create && !creating ? "" : " disabled") +
            '><i class="fa fa-plus"></i> Create task</button> ' + close + '</div><div class="ta-task-message"></div>';
        return html;
    }

    // ODM options to tick and edit (options: [{name, value, reason, recommended}], the recommended ones ticked; picked:
    // readOptions' draft, to keep what was typed across a redraw)
    function optionsFormHtml(options, picked) {
        return '<div class="ta-table-scroll"><table class="table table-condensed ta-task-options"><thead><tr><th></th><th>Option</th><th>Value</th><th>Why</th></tr></thead><tbody>' +
            options.map(function (o, i) {
                var was = picked && picked[o.name];
                var on = picked ? !!was : o.recommended;
                var v = was && was.value !== undefined ? was.value : o.value;
                return '<tr' + (o.recommended ? "" : ' class="ta-task-consider"') + '><td><input type="checkbox" name="task-option" value="' + i + '"' +
                    (on ? " checked" : "") + ' aria-label="' + esc(o.name) + '"></td><td>' + core.optionHtml(o.name) +
                    (o.recommended ? "" : ' <span class="text-muted">to consider</span>') + "</td><td>" +
                    (o.value === true ? '<span class="text-muted">on</span>' : '<input type="text" class="form-control input-sm" name="task-value-' + i +
                        '" value="' + esc(optionValue(v)) + '" aria-label="' + esc(o.name) + ' value">') +
                    "</td><td>" + esc(o.reason) + "</td></tr>";
            }).join("") + "</tbody></table></div>";
    }

    // optionsFormHtml's fields: {draft (by name: {value}, or null when unticked), options ([{name, value}] ticked),
    // problem (what stops them, or null)}
    function readOptions(el, options) {
        var draft = {}, ticked = [], problem = null;
        options.forEach(function (o, i) {
            var box = el.querySelector('input[name="task-option"][value="' + i + '"]');
            var v = o.value === true ? true : el.querySelector('[name="task-value-' + i + '"]').value.trim();
            if (typeof o.value === "number" && v !== "" && !isNaN(Number(v))) v = Number(v);
            draft[o.name] = box.checked ? {value: v} : null;
            if (!box.checked) return;
            if (v === "") problem = problem || "Give " + o.name + " a value, or untick it.";
            ticked.push({name: o.name, value: v});
        });
        return {draft: draft, options: ticked, problem: problem};
    }

    // The task panel's fields: {draft (taskHtml's), data (to send), problem (what stops it, or null)}
    function readTaskForm(el, info) {
        var name = el.querySelector('[name="task-name"]').value;
        var o = readOptions(el, info.options);
        return {draft: {name: name, options: o.draft}, data: {name: name.trim(), options: o.options}, problem: o.problem};
    }

    var USE_TITLE = "Fill the settings form with this workset's settings, to start a new workset from them";

    // The dataset's own task when it holds this conversion's TIFFs: a link to it (parent: the dataset's, see
    // conversion_tasks.parent)
    function parentHtml(c, parent, dashboard) {
        if (!parent || String(parent.conversion) !== String(c.id) || !parent.images_count) return "";
        return '<div class="ta-conversion-tasks"><i class="fa fa-file-import"></i> In the dataset\'s task: <a href="' +
            esc(taskUrl(dashboard, parent)) + '">' + esc(parent.name) + "</a> (" + esc(parent.images_count + " images, " + taskStatusLabel(parent)) + ")</div>";
    }

    // WebODM's map of the dataset's project with a workset's mosaic laid on it by the Thermal Inspector (inspector.js)
    function mapUrl(c) {
        return "/map/project/" + encodeURIComponent(c.project) + "/?dt-mosaic=" + encodeURIComponent(c.dataset + "/" + c.id);
    }

    // A conversion's actions: the one its state calls for, and the others in its menu (menu: open; viewer: the URL of
    // its mosaics' page; taskless: in no task yet, so Create task, the next step, is shown beside it)
    function actionsHtml(c, canChange, base, menu, viewer, taskless) {
        var button = function (act, icon, label, title, cls, aria) {
            return '<button type="button" class="' + (cls || "") + '" data-act="' + act + '"' + (title ? ' title="' + esc(title) + '"' : "") +
                (aria ? ' aria-label="' + esc(aria + " " + c.name) + '"' : "") + '><i class="fa fa-' + icon + '"></i> ' + esc(label) + "</button>";
        };
        var link = function (href, icon, label, cls) {
            return '<a class="' + (cls || "") + '" href="' + esc(href) + '"><i class="fa fa-' + icon + '"></i> ' + esc(label) + "</a>";
        };
        var ready = c.status === "ready", busy = c.status === "converting", building = c.mosaic_status === "building";
        var download = c.file_count && !busy ? base + c.id + "/download" : null;
        var main = "", items = [];
        var mainCls = "btn btn-default btn-xs";
        // Built: shown while they are built again, and after that fails or is canceled
        var built = (c.mosaics || []).length > 0, view = viewer && built;
        if (busy || building) {
            if (canChange) main = busy ? button("cancel", "stop", "Cancel", "Stop converting", mainCls) :
                button("cancel", "stop", "Cancel mosaics", "Stop building the mosaics", mainCls);
        } else if (ready && view) {
            // Create task, the next step, is the primary one when it is shown beside them
            main = link(viewer, "map", "View mosaics", canChange && taskless ? mainCls : "btn btn-primary btn-xs");
        } else if (ready && download) {
            main = link(download, "download", "Download all", "btn btn-primary btn-xs");
        } else {
            main = button("use", "copy", "Copy settings to form", USE_TITLE, mainCls);
        }
        var createTask = canChange && ready && !building;
        var task = function (cls) {
            return button("task", "plus", "Create task", "A new WebODM task of this workset's temperature TIFFs, in the dataset's project", cls);
        };
        if (createTask && taskless) main += " " + task(view ? "btn btn-primary btn-xs" : mainCls);
        if (download && !(ready && !view && !building)) items.push(link(download, "download", "Download all"));
        if (viewer && building) items.push(link(viewer, "map", "Mosaics"));
        if (view && !building && c.project_map) items.push(link(mapUrl(c), "globe", "Open on WebODM's map"));
        if (ready || busy) items.push(button("use", "copy", "Copy settings to form", USE_TITLE));
        if (createTask) {
            items.push(button("mosaics", "th", built ? "Build mosaics again" : "Build mosaics",
                "Place the converted frames side by side, as converted and harmonized"));
            if (!taskless) items.push(task());
            items.push(button("parent", "file-import", "Use for parent task",
                "Send this workset's temperature TIFFs to the dataset's own WebODM task, in place of the images sent there before"));
        }
        if (canChange) {
            items.push(button("rename", "pencil-alt", "Rename", null, null, "Rename"));
            items.push("divider");
            items.push(button("delete", "trash", "Delete", null, "text-danger", "Delete"));
        }
        return main + ' <span class="dropdown ta-menu' + (menu === c.id ? " open" : "") + '"><button type="button" class="btn btn-default btn-xs" data-act="menu" ' +
            'aria-haspopup="true" aria-expanded="' + (menu === c.id) + '" aria-label="More for ' + esc(c.name) + '" title="More">⋯</button>' +
            '<ul class="dropdown-menu dropdown-menu-right">' + items.map(function (i) {
                return i === "divider" ? '<li role="separator" class="divider"></li>' : "<li>" + i + "</li>";
            }).join("") + "</ul></span>";
    }

    // The worksets whose Files, or Mosaics, are shown on a dataset's page, kept in the browser (none at first)
    var FILES_PREFIX = "dji-thermal-analyzer:files-shown:";
    var MOSAICS_PREFIX = "dji-thermal-analyzer:mosaics-shown:";
    function shownFiles(storage, datasetId, prefix) {
        try {
            var v = JSON.parse((storage && storage.getItem((prefix || FILES_PREFIX) + datasetId)) || "[]");
            return Array.isArray(v) ? v : [];
        } catch (e) { return []; }
    }
    function keepShownFiles(storage, datasetId, ids, prefix) {
        try {
            if (ids.length) storage.setItem((prefix || FILES_PREFIX) + datasetId, JSON.stringify(ids));
            else storage.removeItem((prefix || FILES_PREFIX) + datasetId);
        } catch (e) { /* this page only */ }
    }

    // A workset's Files: a toggle over its table of what it wrote for each image
    function filesToggleHtml(c, shown) {
        return '<div class="ta-conversion-files-head"><button type="button" class="ta-collapse" data-act="files" aria-expanded="' + shown +
            '" title="' + (shown ? "Hide the files" : "Show what it wrote for each image") + '"><i class="fa fa-caret-' + (shown ? "down" : "right") +
            '"></i> Files</button></div>';
    }

    var MOSAIC_KINDS = {as_converted: "As converted", harmonized: "Harmonized"};

    // A workset's Mosaics, below its Files: a toggle over a table of the mosaics built, each with its preview and
    // figures, and its detail pane beside it ("" before any is built; view: {selected: the mosaics selected, by kind})
    function mosaicsHtml(c, base, shown, view) {
        var built = c.mosaics || [];
        if (!built.length) return "";
        var selected = (view || {}).selected || [];
        var files = built.reduce(function (n, m) { return n + (m.files || []).length; }, 0);
        var temp = function (m, v) { return esc(core.formatTemp(v, m.unit, 1)); };
        return '<div class="ta-mosaics-section"><div class="ta-conversion-files-head"><button type="button" class="ta-collapse" data-act="mosaic-files" aria-expanded="' + shown +
            '" title="' + (shown ? "Hide the mosaics" : "Show the mosaics and their files") + '"><i class="fa fa-caret-' + (shown ? "down" : "right") +
            '"></i> Mosaics</button> <span class="text-muted">' + esc(core.count(files, "file", "files")) + "</span></div>" +
            '<div class="ta-conversion-mosaics" data-mosaics="' + c.id + '"' + (shown ? "" : " hidden") + '><div class="ta-files-layout"><div class="ta-files-table">' +
            '<table class="table table-condensed ta-results ta-mosaics-table"><thead><tr><th></th><th>Mosaic</th><th class="ta-num">Frames</th>' +
            '<th class="ta-num">Size</th><th class="ta-num">GSD</th><th class="ta-num">Min</th><th class="ta-num">Max</th></tr></thead><tbody>' +
            built.map(function (m) {
                return '<tr data-kind="' + esc(m.kind) + '"' + (selected.indexOf(m.kind) >= 0 ? ' class="ta-selected"' : "") + ">" +
                    '<td class="ta-thumb">' + (m.preview ? '<img loading="lazy" alt="" src="' + esc(base + c.id + "/mosaics/" + m.kind + "/preview") + '">' : "") +
                    "</td><td>" + esc(MOSAIC_KINDS[m.kind] || m.kind) + '</td><td class="ta-num">' + esc(m.frames) + '</td><td class="ta-num">' +
                    esc(m.width + " × " + m.height) + '</td><td class="ta-num">' + esc(core.formatNumber(m.gsd_m * 100, 1, " cm")) + '</td><td class="ta-num">' +
                    temp(m, m.min) + '</td><td class="ta-num">' + temp(m, m.max) + "</td></tr>";
            }).join("") + '</tbody></table></div><aside class="ta-file-detail" hidden></aside></div></div></div>';
    }

    // The Mosaics detail pane of the mosaics selected, or of the one under the mouse; "" for none (urls: {base: the
    // conversion's API URL, followed by its id, viewer: its mosaics' page or null})
    function mosaicDetailHtml(c, kinds, selected, urls) {
        var shown = (c.mosaics || []).filter(function (m) { return kinds.indexOf(m.kind) >= 0; });
        if (!shown.length) return "";
        var close = selected ? '<button type="button" class="close" data-act="detail-close" title="Unselect" aria-label="Unselect">&times;</button>' : "";
        if (shown.length > 1) {
            var files = shown.reduce(function (n, m) { return n + (m.files || []).length; }, 0);
            return '<div class="ta-file-detail-head"><strong>' + shown.length + " mosaics selected</strong>" + close + "</div>" +
                '<button type="button" class="btn btn-primary btn-sm" data-act="download-mosaics"><i class="fa fa-download"></i> Download their ' +
                files + " files</button>" + '<p class="text-muted ta-files-hint">As a zip of their files. Ctrl/Cmd-click adds or removes a mosaic, ' +
                "Shift-click a range.</p>";
        }
        var m = shown[0];
        var picture = urls.base + "/mosaics/" + m.kind + "/preview?size=large";
        var rows = [["Temperatures", core.formatTemp(m.min, m.unit, 1) + " to " + core.formatTemp(m.max, m.unit, 1)]].concat(core.mosaicReportRows(m));
        return '<div class="ta-file-detail-head"><strong>' + esc(MOSAIC_KINDS[m.kind] || m.kind) + "</strong>" + close + "</div>" +
            (m.preview ? '<a href="' + esc(picture) + '" target="_blank" rel="noopener" data-act="view-mosaic-picture" data-kind="' + esc(m.kind) +
                '" title="View the preview"><img class="ta-file-detail-img" alt="" src="' + esc(picture) + '"></a>' : "") +
            '<div class="ta-file-detail-actions">' + (m.files || []).map(function (f) {
                return '<a class="btn btn-primary btn-xs" href="' + esc(urls.base + "/download?mosaic=" + encodeURIComponent(m.kind + "/" + f.name)) +
                    '" title="' + esc(core.formatBytes(f.size)) + '"><i class="fa fa-download"></i> ' + esc(f.name) + "</a>";
            }).join(" ") + (urls.viewer ? ' <a class="btn btn-default btn-xs" href="' + esc(urls.viewer + "#" + m.kind) +
                '"><i class="fa fa-map"></i> View mosaic</a>' : "") + "</div>" +
            '<table class="table table-condensed ta-file-detail-table"><tbody>' + rows.map(function (row) {
                return "<tr><th>" + esc(row[0]) + "</th><td>" + esc(row[1]) + "</td></tr>";
            }).join("") + "</tbody></table>";
    }

    // The dataset's conversions, newest first (base: their API's URL; open: the ids of those whose files are shown;
    // defaults: what their settings are compared against; menu: the conversion whose menu is open; viewerBase: their mosaics' pages, followed by their id;
    // dashboard: WebODM's dashboard, where their tasks are; parent: the dataset's own task; mosaicsOpen: the ids of those
    // whose Mosaics are shown; mosaicViews: their mosaics selected, as mosaicsHtml's view, by id)
    function listHtml(conversions, canChange, base, open, fresh, defaults, menu, viewerBase, dashboard, parent, mosaicsOpen, mosaicViews) {
        if (!conversions.length) return '<p class="text-muted ta-none">No worksets yet' + (canChange ? ": choose the settings above (the WebODM plan's " +
            "are a good start), then Create Workset." : ".") + "</p>";
        open = open || [];
        return conversions.map(function (c) {
            var cls = c.mosaic_status === "building" ? "info" :
                {ready: "success", failed: "danger", canceled: "default", converting: "info"}[c.status] || "default";
            var figures = [];
            if (c.status !== "converting") {
                if (c.converted || c.skipped || c.oblique || c.not_thermal) figures.push(c.converted + " converted");
                if (c.oblique) figures.push(c.oblique + " oblique left out");
                if (c.not_thermal) figures.push(c.not_thermal + " not thermal");
                if (c.skipped) figures.push(c.skipped + " skipped");
                if (c.removed) figures.push(c.removed + " removed");
                figures.push(c.file_count + " file(s), " + core.formatBytes(c.size));
            }
            figures.push(core.formatDate(c.created_at) + (c.created_by ? " by " + c.created_by : ""));
            var progress = c.status === "converting" ? convertingHtml(c) : "";
            // What the conversion changed from the defaults, in its files' unit
            var settings = defaults && c.settings ? '<div class="ta-conversion-chips" title="' + esc(c.description) + '">' +
                chipsHtml(differences(c.settings, defaults, null, core.unitOf(c.settings.unit)), "dji-thermal-cli's defaults") + "</div>" :
                '<div class="text-muted">' + esc(c.description) + "</div>";
            return '<div class="ta-conversion' + (c.id === fresh ? " ta-conversion-new" : "") + '" data-id="' + c.id + '">' +
                '<div class="ta-conversion-head"><strong>' + esc(c.name) + '</strong> <span class="label label-' + cls + '">' + esc(statusLabel(c)) + "</span>" +
                '<span class="ta-conversion-actions">' + actionsHtml(c, canChange, base, menu, viewerBase ? viewerBase + c.id : null,
                    !(c.tasks || []).length && !parentHtml(c, parent, dashboard)) + "</span></div>" +
                settings + progress + mosaicHtml(c, canChange) +
                (c.error ? '<div class="text-danger">' + esc(c.error) + "</div>" : "") +
                '<div class="ta-conversion-figures text-muted">' + esc(figures.join(" · ")) + "</div>" +
                parentHtml(c, parent, dashboard) + tasksHtml(c, dashboard) + '<div class="ta-conversion-task" data-task="' + c.id + '"></div>' +
                filesToggleHtml(c, open.indexOf(c.id) >= 0) +
                '<div class="ta-conversion-files" data-files="' + c.id + '"' + (open.indexOf(c.id) >= 0 ? "" : " hidden") + "></div>" +
                mosaicsHtml(c, base, (mosaicsOpen || []).indexOf(c.id) >= 0, (mosaicViews || {})[c.id]) + "</div>";
        }).join("");
    }

    // Why images were skipped, most common first: [[reason, count]] (the reasons without their per-image details)
    function skipReasons(files) {
        var counts = {};
        files.forEach(function (f) {
            if (f.ok) return;
            var r = String(f.reason || "unknown").replace(/\s*\(.*\)\s*$/, "");
            counts[r] = (counts[r] || 0) + 1;
        });
        return Object.keys(counts).map(function (r) { return [r, counts[r]]; }).sort(function (a, b) { return b[1] - a[1]; });
    }

    var RESULT_COLUMNS = [{key: "path", label: "Image"}, {key: "result", label: "Result"}, {key: "min", label: "Min", num: true},
        {key: "max", label: "Max", num: true}, {key: "emissivity", label: "Emissivity", num: true}, {key: "reflected", label: "Reflected", num: true}, {key: "distance", label: "Distance", num: true}];

    // A conversion's images with their figures (c: the conversion as its detail has it, with its figures), sorted as
    // the view has them (view: {sort: a sortable RESULT_COLUMNS key, desc}; by image, ascending, at first)
    function resultRows(c, view) {
        view = view || {};
        var figures = c.figures || {};
        var rows = ((c.results || {}).files || []).map(function (f) {
            return Object.assign({}, f, figures[f.path] || {}, {result: f.ok ? "Converted" : "Skipped: " + (f.reason || "")});
        });
        return core.sortRows(rows, view.sort || "path", !!view.desc);
    }

    // How far measuring the frames' figures is, above the table ("" once they are)
    function figuresHtml(c) {
        if (c.figures_status === "measuring" && c.figures_waiting) return '<p class="text-muted ta-figures-progress">' + esc(core.WAITING) + "</p>";
        if (c.figures_status === "measuring") {
            return '<p class="text-muted ta-figures-progress"><i class="fa fa-circle-notch fa-spin"></i> Measuring the frames for the table: ' +
                Math.round((c.figures_progress || 0) * 100) + "%…</p>";
        }
        if (c.figures_status === "failed") {
            return '<p class="text-warning ta-figures-progress">Could not measure the frames for the table: ' + esc(c.figures_error) +
                ' <button type="button" class="btn btn-default btn-xs" data-act="figures-again"><i class="fa fa-redo"></i> Measure again</button></p>';
        }
        return "";
    }

    // What a conversion wrote for each image, with its figures, sorted (view: {sort, desc} as resultRows', selected:
    // the paths selected, thumbs: the source frames' thumbnail URL, followed by the path); its detail pane beside it
    function resultsHtml(c, base, view) {
        view = view || {};
        var r = c.results || {};
        var files = r.files || [];
        if (!files.length) return '<p class="text-muted">' + (c.status === "canceled" ? "Canceled before it finished: no results were kept." : "No results.") + "</p>";
        var html = "";
        var n = r.normalization;
        if (n) {
            html += '<p class="ta-normalization">Normalized: ambient ' + esc(core.formatTemp(n.ambient_c, "C", 1)) +
                ", reflected " + esc(core.formatTemp(n.reflected_c, "C", 1)) + ", " + n.frames + " frame(s) compared" +
                (n.offset_min !== null && n.offset_min !== undefined ? ", offsets " + esc(core.formatNumber(core.convertDelta(n.offset_min, "C"), 2)) + " to " +
                    esc(core.formatDelta(n.offset_max, "C", 2)) : "") + (n.without_offset ? ", " + n.without_offset + " without an offset" : "") + ".</p>";
        }
        var reasons = skipReasons(files);
        if (reasons.length) html += '<p class="ta-skip-reasons">Skipped: ' + reasons.map(function (r) {
            return esc(r[0]) + " (" + r[1] + ")";
        }).join(", ") + ".</p>";
        html += figuresHtml(c);
        var sort = view.sort || "path", selected = view.selected || [];
        var rows = resultRows(c, view);
        var temp = function (v) { return esc(core.formatTemp(v, "C", 1)); };
        html += '<div class="ta-files-layout"><div class="ta-files-table"><div class="ta-table-scroll ta-results-scroll"><table class="table table-condensed ta-results"><thead><tr>' +
            (view.thumbs ? "<th></th>" : "") + RESULT_COLUMNS.map(function (col) {
                var arrow = sort === col.key ? ' <i class="fa fa-caret-' + (view.desc ? "down" : "up") + '"></i>' : "";
                return '<th data-sort="' + col.key + '"' + (col.num ? ' class="ta-num"' : "") + ' title="Sort by ' + esc(col.label.toLowerCase()) + '">' +
                    esc(col.label) + arrow + "</th>";
            }).join("") + "</tr></thead><tbody>" +
            rows.slice(0, RESULTS_SHOWN).map(function (f) {
                return '<tr class="' + (f.ok ? "" : "ta-skipped") + (selected.indexOf(f.path) >= 0 ? " ta-selected" : "") + '" data-path="' + esc(f.path) + '">' +
                    (view.thumbs ? '<td class="ta-thumb"><img loading="lazy" alt="" src="' + esc(view.thumbs + encodeURIComponent(f.path)) + '"></td>' : "") +
                    "<td>" + esc(f.path) + "</td><td>" +
                    (f.ok ? '<span class="text-success">Converted</span>' : '<span class="text-warning">Skipped</span>: ' + esc(f.reason)) +
                    '</td><td class="ta-num">' + temp(f.min) + '</td><td class="ta-num">' + temp(f.max) + '</td><td class="ta-num">' +
                    esc(core.formatNumber(f.emissivity, 2)) + '</td><td class="ta-num">' + temp(f.reflected) + '</td><td class="ta-num"' +
                    (f.distance_source ? ' title="' + esc(f.distance_source) + '"' : "") + ">" + esc(core.formatNumber(f.distance, 1, " m")) + "</td></tr>";
            }).join("") + "</tbody></table></div>";
        if (files.length > RESULTS_SHOWN) html += '<p class="text-muted">And ' + (files.length - RESULTS_SHOWN) + " more: download all to see them.</p>";
        html += '</div><aside class="ta-file-detail" hidden></aside></div>';
        return html;
    }

    // What a conversion's detail pane shows of one image, as [label, value] (values as shown, empty ones left out)
    function resultDetailRows(f) {
        var temp = function (v) { return core.formatTemp(v, "C", 1); };
        var rows = [["Result", f.ok ? "Converted" : "Skipped"], ["Reason", f.ok ? "" : f.reason], ["Min", temp(f.min)], ["Max", temp(f.max)],
            ["Mean", temp(f.mean)], ["Emissivity", core.formatNumber(f.emissivity, 2)], ["Reflected", temp(f.reflected)], ["Ambient", temp(f.ambient)],
            ["Humidity", core.formatNumber(f.humidity, 0, " %")],
            ["Distance", core.formatNumber(f.distance, 1, " m") + (f.distance_source && f.distance !== null && f.distance !== undefined ? " (" + f.distance_source + ")" : "")],
            ["Harmonizing offset", core.formatDelta(f.offset_c, "C", 2, true)]];
        (f.notes || []).forEach(function (n) { rows.push(["Note", n]); });
        return rows.filter(function (row) { return row[1] !== "" && row[1] !== null && row[1] !== undefined; });
    }

    // The detail pane's button removing the images shown from the workset (n of them), for those who can change it: once
    // it is converted, and not while its mosaics are being built
    function removeButtonHtml(c, n) {
        var building = c.mosaic_status === "building";
        return '<div class="ta-file-detail-remove"><button type="button" class="btn btn-default btn-xs text-danger" data-act="remove-frames"' +
            (building ? ' disabled title="Wait for the mosaics to be built, or cancel them"' :
                ' title="Delete ' + (n === 1 ? "its files" : "their files") + ' from the workset: new tasks and mosaics leave ' + (n === 1 ? "it" : "them") + ' out"') +
            '><i class="fa fa-trash"></i> ' + (n === 1 ? "Remove from workset" : "Remove " + n + " from workset") + "</button></div>";
    }

    // The detail pane of a conversion's images selected, or of the one under the mouse; "" for none (urls: {picture:
    // the dataset's thumbnail URL, palette: the user's preferred DJI palette or "", download: the conversion's
    // download URL, frameDownload: its frame download URL, frame: its frame page or null, canRemove: the user can
    // remove images from the workset})
    function resultDetailHtml(c, paths, selected, urls) {
        if (!paths.length) return "";
        var close = selected ? '<button type="button" class="close" data-act="detail-close" title="Unselect" aria-label="Unselect">&times;</button>' : "";
        var rows = resultRows(c, {});
        var remove = urls.canRemove && c.status === "ready" ? removeButtonHtml(c, paths.length) : "";
        if (paths.length > 1) {
            var outputs = rows.filter(function (f) { return paths.indexOf(f.path) >= 0; }).reduce(function (n, f) { return n + (f.outputs || []).length; }, 0);
            return '<div class="ta-file-detail-head"><strong>' + paths.length + " images selected</strong>" + close + "</div>" +
                (outputs ? '<button type="button" class="btn btn-primary btn-sm" data-act="download-selected"><i class="fa fa-download"></i> Download their ' +
                    outputs + " files</button>" : '<p class="text-muted">None of them was converted.</p>') +
                '<p class="text-muted ta-files-hint">As a zip of the files the workset wrote for them. Ctrl/Cmd-click adds or removes an image, Shift-click a range.</p>' + remove;
        }
        var f = rows.filter(function (x) { return x.path === paths[0]; })[0];
        if (!f) return "";
        var picture = urls.picture + (urls.picture.indexOf("?") >= 0 ? "&" : "?") + "size=large&" + (urls.palette ? "palette=" + encodeURIComponent(urls.palette) + "&" : "") + "file=" + encodeURIComponent(f.path);
        var frame = urls.frame && f.ok ? urls.frame + "?frame=" + encodeURIComponent(f.path) : null;
        var temperatures = f.ok ? ["csv", "tiff"].map(function (kind) {
            return '<a class="btn btn-default btn-xs" href="' + esc(urls.frameDownload + "?frame=" + encodeURIComponent(f.path) + "&kind=" + kind) +
                '" title="The frame\'s temperatures, as the workset measured it, in its unit"><i class="fa fa-download"></i> ' +
                (kind === "csv" ? "Temperatures (CSV)" : "Temperatures (float TIFF)") + "</a>";
        }).join(" ") : "";
        return '<div class="ta-file-detail-head"><strong title="' + esc(f.path) + '">' + esc(f.path.split("/").pop()) + "</strong>" + close + "</div>" +
            '<a href="' + esc(picture) + '" target="_blank" rel="noopener" data-act="view-picture" data-path="' + esc(f.path) +
                '" title="View the picture"><img class="ta-file-detail-img" alt="" src="' + esc(picture) + '"></a>' +
            '<div class="ta-file-detail-actions">' + (f.outputs || []).map(function (o) {
                return '<a class="btn btn-primary btn-xs" href="' + esc(urls.download + "?file=" + encodeURIComponent(o)) + '" title="' + esc(o) +
                    '"><i class="fa fa-download"></i> ' + esc(o.split("/").pop()) + "</a>";
            }).join(" ") + (temperatures ? " " + temperatures : "") +
            (frame ? ' <a class="btn btn-default btn-xs" href="' + esc(frame) + '"><i class="fa fa-th-large"></i> Open frame</a>' : "") + "</div>" +
            '<table class="table table-condensed ta-file-detail-table"><tbody>' + resultDetailRows(f).map(function (row) {
                return "<tr><th>" + esc(row[0]) + "</th><td>" + esc(row[1]) + "</td></tr>";
            }).join("") + "</tbody></table>" + remove;
    }

    // ctx: {doc, fetchFn, api, csrf, datasetId, onChange (the dataset's conversions changed: reload it)}
    // The parts of the list kept in place when it is drawn again: a workset's card and its heading, whose own parts are
    // drawn again one by one, and its Files and task panels, drawn on their own ("" for the rest)
    function partOf(el) {
        if (el.hasAttribute("data-task")) return "task";
        if (el.hasAttribute("data-files")) return "files";
        if (el.classList.contains("ta-conversion-head")) return "head";
        return el.hasAttribute("data-id") ? "card " + el.getAttribute("data-id") : "";
    }
    function hasParts(name) { return name === "head" || name.indexOf("card ") === 0; }

    // The HTML each element was drawn from, so that the next drawing replaces only those it changes
    function remember(el) {
        el.taHtml = el.outerHTML;
        if (hasParts(partOf(el))) [].forEach.call(el.children, remember);
    }

    // An element's children made those of another, those alike left as they are: a field keeps its focus and what was
    // typed, a table its scrolling, a button the press it is getting
    function merge(el, next) {
        var at = el.firstElementChild;
        [].slice.call(next.children).forEach(function (n) {
            var name = partOf(n), html = n.outerHTML, same = at;
            while (same && (name ? partOf(same) !== name : same.taHtml !== html)) {
                same = !name && partOf(same) ? null : same.nextElementSibling;
            }
            if (!same) {
                remember(n);
                el.insertBefore(n, at);
                return;
            }
            while (at !== same) {
                var old = at;
                at = at.nextElementSibling;
                el.removeChild(old);
            }
            at = same.nextElementSibling;
            if (!name) return;
            if (same.className !== n.className) same.className = n.className;
            same.hidden = n.hidden;
            if (hasParts(name)) merge(same, n);
        });
        while (at) {
            var gone = at;
            at = at.nextElementSibling;
            el.removeChild(gone);
        }
    }

    function init(ctx) {
        var doc = ctx.doc, fetchFn = ctx.fetchFn, root$ = function (i) { return doc.getElementById(i); };
        var base = ctx.api + "datasets/" + ctx.datasetId + "/conversions/";
        var viewerBase = ctx.publicUrl ? ctx.publicUrl + "dataset/" + ctx.datasetId + "/conversion/" : null;
        var meta = null, settings = null, dataset = null, built = false, loading = null;
        var mine = null;        // the user's saved defaults, or null
        var start = null;       // what the form was filled from (Start from): "saved", "plan", "defaults" or "other"
        var auto = false;       // and it was chosen for them, nothing changed since: the plan replaces dji-thermal-cli's once analyzed
        var storage = ctx.storage !== undefined ? ctx.storage : root.localStorage;
        var open = shownFiles(storage, ctx.datasetId);    // the worksets whose Files are shown, kept in the browser
        var mosaicsOpen = shownFiles(storage, ctx.datasetId, MOSAICS_PREFIX);   // and whose Mosaics are
        var results = {}, sorts = {};                     // each one's files as loaded, and how its table is sorted
        var picks = {}, polls = {};                       // each one's images selected and under the mouse; its reload while measuring
        // Its files' last request, the workset as it was then (asked again once a job changed it), and why it failed
        var asked = {}, loadedAs = {}, failures = {};
        var creating = {};                                // the worksets a task is being created from
        var mosaicPicks = {};                             // and its mosaics selected and under the mouse
        // The source frames' thumbnails and pictures, in the workset's palette when it chose one, else
        // the user's preferred DJI palette when they have one (a workset's own frames, even in a dataset never analyzed)
        var thumbnailUrl = ctx.api + "datasets/" + ctx.datasetId + "/thumbnail";
        var paletteOf = function (id) { return core.framesPalette((conversionOf(id) || {}).settings, core.preferences().palette); };
        var thumbsUrl = function (id) {
            var palette = paletteOf(id);
            return thumbnailUrl + "?workset=" + id + "&" + (palette ? "palette=" + encodeURIComponent(palette) + "&" : "") + "file=";
        };
        var fresh = null; // the conversion just started, highlighted for a few seconds
        var editing = null; // the form unfolded: at first only for a dataset without conversions, then once opened
        var menu = null;    // the conversion whose menu is open
        var task = null;    // the task panel open: {id, info, draft}
        var drawnWith;      // the analysis the form shows the recorded values of (its time)
        var fromUsed = false;   // the frame page's workset and changes (ctx.from) put in the form, once
        var panel = root$("ta-tab-convert");

        function send(u, method, data) {
            var opts = {method: method, credentials: "same-origin", headers: {"X-CSRFToken": ctx.csrf}};
            if (data !== undefined) {
                opts.headers["Content-Type"] = "application/json";
                opts.body = JSON.stringify(data);
            }
            return fetchFn(u, opts).then(core.readJson, core.unreachable);
        }

        function message(text, cls) {
            var el = root$("ta-convert-message");
            el.className = "ta-convert-message" + (cls ? " " + cls : "");
            el.innerHTML = text || "";
        }

        // The form's sections kept open or closed as they were
        function renderForm() {
            var form = root$("ta-convert-form");
            var sections = built ? [].map.call(form.querySelectorAll("details.ta-section"), function (d) { return d.open; }) : null;
            form.innerHTML = formHtml(settings, meta, recorded(dataset && dataset.analysis), dataset && dataset.ranges);
            drawnWith = dataset && dataset.analyzed_at;
            if (sections) [].forEach.call(form.querySelectorAll("details.ta-section"), function (d, i) { d.open = sections[i]; });
            var from = root$("ta-convert-from");
            from.querySelector('[value="saved"]').disabled = !mine;
            from.querySelector('[value="plan"]').disabled = !plan();
            from.value = start;
            root$("ta-convert-forget").hidden = !mine;
            built = true;
            if (editing === null) editing = !((dataset && dataset.conversions) || []).length;
            summarize();
        }

        // The form filled with settings, from where (Start from's choice, or "other")
        function fill(s, from) {
            settings = s;
            start = from;
            auto = false;
            renderForm();
        }

        // The form filled as Start from's choice says
        var STARTS = {saved: "your saved defaults", plan: "the WebODM plan's settings", defaults: "dji-thermal-cli's defaults"};
        function startFrom(which) {
            fill(which === "saved" ? mine : which === "plan" ? plan() : meta.defaults, which);
        }

        function plan() {
            var args = dataset && ((dataset.analysis || {}).webodm || {}).process_args;
            return args && meta ? planSettings(args, meta.defaults) : null;
        }

        // The form's settings as chips, and its fields marked, against the defaults and the WebODM plan
        function summarize() {
            var form = root$("ta-convert-form");
            var diffs = differences(readForm(form), meta.defaults, plan(), core.userUnit());
            // Open or closed, the settings show what differs from the defaults; so does the Outputs section closed
            root$("ta-convert-summary").innerHTML = '<button type="button" class="ta-collapse" data-act="edit" aria-expanded="' + !!editing +
                '" aria-controls="ta-convert-form" title="' + (editing ? "Hide the settings" : "Show the settings") + '"><i class="fa fa-caret-' +
                (editing ? "down" : "right") + '"></i> Workset Creation Settings:</button> ' + chipsHtml(diffs, "dji-thermal-cli's defaults");
            var outputs = form.querySelector('[data-chips="outputs"]');
            if (outputs) {
                outputs.innerHTML = chipsHtml(diffs.filter(function (d) { return OUTPUT_KEYS.indexOf(d.key) >= 0; }), "the defaults", true);
            }
            form.hidden = !editing;
            var section = form.querySelector(".ta-section-colours");
            if (section) section.hidden = !colours(readForm(form));
            markForm(form, diffs);
        }

        function closeMenu() {
            if (menu === null) return;
            menu = null;
            [].forEach.call(root$("ta-conversions").querySelectorAll(".ta-menu.open"), function (el) {
                el.classList.remove("open");
                el.querySelector('[data-act="menu"]').setAttribute("aria-expanded", "false");
            });
        }

        function renderList() {
            var list = (dataset && dataset.conversions) || [];
            root$("ta-convert-count").textContent = list.length || "";
            var next = doc.createElement("template");
            next.innerHTML = listHtml(list, dataset && dataset.can_change, base, open, fresh,
                dataset && dataset.defaults, menu, viewerBase, ctx.dashboard, dataset && dataset.parent, mosaicsOpen, mosaicViews());
            merge(root$("ta-conversions"), next.content);
            open.forEach(function (id) {
                renderFiles(id);
                if (loadedAs[id] !== filesState(id)) loadFiles(id);
            });
            mosaicsOpen.forEach(renderMosaicDetail);
            // The task panel as it is, with what was typed in it; another workset's emptied
            [].forEach.call(root$("ta-conversions").querySelectorAll("[data-task]"), function (el) {
                if (el !== taskPanel()) el.innerHTML = "";
                else if (!el.firstChild) renderTask();
            });
        }

        function taskPanel() {
            return task ? panel.querySelector('[data-task="' + task.id + '"]') : null;
        }

        function renderTask() {
            var el = taskPanel();
            if (el && task.info) el.innerHTML = taskHtml(task.info, task.draft, creating[task.id]);
            else if (el) el.innerHTML = '<p class="text-muted">Loading…</p>';
        }

        function taskMessage(text, cls) {
            var m = taskPanel() && taskPanel().querySelector(".ta-task-message");
            if (!m) return;
            m.className = "ta-task-message" + (cls ? " " + cls : "");
            m.innerHTML = text;
        }

        // The task panel of a conversion: what its task would be
        function openTask(id) {
            task = {id: id, info: null, draft: null};
            renderTask();
            return fetchFn(base + id + "/task", {credentials: "same-origin"}).then(core.readJson, core.unreachable).then(function (r) {
                if (!task || task.id !== id) return;
                if (!r.ok) {
                    task = null;
                    renderList();
                    return message(esc(core.errorText(r.data, "Could not load the task's options.")), "text-danger");
                }
                task.info = r.data;
                renderTask();
            });
        }

        function createTask() {
            var el = taskPanel();
            if (!el || !task.info || creating[task.id]) return;
            var id = task.id;
            var form = readTaskForm(el, task.info);
            task.draft = form.draft;
            if (form.problem) return taskMessage(esc(form.problem), "text-danger");
            el.querySelector('[data-act="task-create"]').disabled = true;
            creating[id] = true;
            return send(base + id + "/task", "POST", form.data).then(function (r) {
                delete creating[id];
                // The panel may have been closed, or opened again, meanwhile
                var shown = task && task.id === id && taskPanel(), btn = shown && shown.querySelector('[data-act="task-create"]');
                if (btn) btn.disabled = !task.info.can_create;
                if (!r.ok) return (btn ? taskMessage : message)(esc(core.errorText(r.data, "Could not create the task.")), "text-danger");
                if (shown) task = null;
                message('<i class="fa fa-check"></i> Task created: <a href="' + esc(taskUrl(ctx.dashboard, r.data)) + '">' + esc(r.data.name) +
                    "</a>, waiting for a processing node: open it and choose <em>Set a processing node</em> to start it.", "text-success");
                return ctx.onChange();
            });
        }

        // The conversion's TIFFs to the dataset's own task, once what it would replace is confirmed
        function useForParent(c) {
            var parent = (dataset && dataset.parent) || {};
            if (parent.busy) return message("The dataset's task is processing in WebODM: cancel it there first, or wait for it to finish.", "text-danger");
            return fetchFn(base + c.id + "/task", {credentials: "same-origin"}).then(core.readJson, core.unreachable).then(function (r) {
                if (!r.ok) return message(esc(core.errorText(r.data, "Could not check " + c.name + ".")), "text-danger");
                if (r.data.problems.length) return message(esc(r.data.problems.join(" ")), "text-danger");
                var text = ["Send " + c.name + "'s " + r.data.frames + " temperature TIFFs to the dataset's task, " + parent.name + "?"];
                if (parent.images_count) {
                    text.push("They replace the " + parent.images_count + " images sent there before" +
                        (parent.processed ? ", and what the task processed from them (its orthophoto, models and other results) is removed." : "."));
                }
                if (r.data.warnings.length) text.push("Note: " + r.data.warnings.join("; ") + ".");
                text.push("The task then waits for a processing node: you set it, and the task's options, in WebODM.");
                return core.ask(doc, "Use for parent task", text, parent.images_count ? "Replace" : "Send", parent.images_count ? "danger" : "primary");
            }).then(function (yes) {
                return yes === true && send(base + c.id + "/parent", "POST", {});
            }).then(function (r) {
                if (!r) return;
                if (!r.ok) return message(esc(core.errorText(r.data, "Could not send " + c.name + " to the dataset's task.")), "text-danger");
                message('<i class="fa fa-check"></i> ' + esc(r.data.images_count + " TIFFs of " + c.name + " are in the dataset's task, waiting for a processing node: ") +
                    '<a href="' + esc(taskUrl(ctx.dashboard, r.data)) + '">open ' + esc(r.data.name) + "</a> and choose <em>Set a processing node</em> " +
                    "to set its node and options, then process it.", "text-success");
                return ctx.onChange();
            });
        }

        function pick(id) {
            if (!picks[id]) picks[id] = {selected: [], anchor: null, hovered: null};
            return picks[id];
        }

        function filesPanel(id) { return panel.querySelector('[data-files="' + id + '"]'); }

        function renderFiles(id) {
            var el = filesPanel(id);
            if (!el) return;
            var table = el.querySelector(".ta-results-scroll"), top = table && table.scrollTop;
            var drawn = core.draw(el, results[id] ? resultsHtml(results[id], base, Object.assign({}, sorts[id], {thumbs: thumbsUrl(id)})) :
                failures[id] !== undefined ? '<p class="text-danger">Could not load the files' + (failures[id] ? ": " + esc(failures[id]) : ".") +
                    ' <button type="button" class="btn btn-default btn-xs" data-act="files-again"><i class="fa fa-redo"></i> Try again</button></p>' :
                '<p class="text-muted">Loading…</p>');
            if (drawn && top && el.querySelector(".ta-results-scroll")) el.querySelector(".ta-results-scroll").scrollTop = top;
            selectionChanged(id);
        }

        // What of a workset its files follow: they are loaded again when it changes
        function filesState(id) {
            var c = conversionOf(id) || {};
            return JSON.stringify([c.name, c.status, c.converted, c.skipped, c.removed, c.file_count, c.size]);
        }

        // A workset's detail pane: the images selected, else the one under the mouse
        function detailUrls(id) {
            return {picture: thumbnailUrl + "?workset=" + id, palette: paletteOf(id), download: base + id + "/download", frameDownload: base + id + "/frame/download",
                    frame: viewerBase ? viewerBase + id + "/frame" : null, canRemove: !!(dataset && dataset.can_change)};
        }

        function renderDetail(id) {
            var el = filesPanel(id), pane = el && el.querySelector(".ta-file-detail");
            if (!pane || !results[id]) return;
            var p = pick(id);
            var paths = p.selected.length ? p.selected : p.hovered ? [p.hovered] : [];
            var html = resultDetailHtml(results[id], paths, p.selected.length > 0, detailUrls(id));
            pane.hidden = !html;
            core.draw(pane, html);
        }

        // The selection changed: the rows marked (the table kept as it is, scrolled where it was) and the pane
        function selectionChanged(id) {
            var el = filesPanel(id);
            if (!el) return;
            [].forEach.call(el.querySelectorAll(".ta-results tbody tr[data-path]"), function (tr) {
                tr.classList.toggle("ta-selected", pick(id).selected.indexOf(tr.getAttribute("data-path")) >= 0);
            });
            renderDetail(id);
        }

        // A click on a row (key: its image or mosaic, order: the table's): it alone selected (unselected when it was),
        // Ctrl/Cmd adds or removes it, Shift the range from the last one clicked
        function choose(p, key, order, e) {
            if (e.shiftKey && p.anchor !== null) {
                var i = order.indexOf(p.anchor), j = order.indexOf(key);
                if (i >= 0 && j >= 0) {
                    p.selected = order.slice(Math.min(i, j), Math.max(i, j) + 1);
                    if (root.getSelection) root.getSelection().removeAllRanges();
                    return;
                }
            }
            if (e.ctrlKey || e.metaKey) {
                p.selected = p.selected.indexOf(key) >= 0 ? p.selected.filter(function (x) { return x !== key; }) : p.selected.concat([key]);
            } else {
                p.selected = p.selected.length === 1 && p.selected[0] === key ? [] : [key];
            }
            p.anchor = key;
        }

        function selectRow(id, path, e) {
            choose(pick(id), path, resultRows(results[id], sorts[id]).map(function (f) { return f.path; }), e);
            selectionChanged(id);
        }

        function conversionOf(id) {
            return ((dataset && dataset.conversions) || []).filter(function (x) { return x.id === id; })[0];
        }

        // A workset's mosaics selected and under the mouse, those no longer built left out
        function mosaicPick(id) {
            var p = mosaicPicks[id] || (mosaicPicks[id] = {selected: [], anchor: null, hovered: null});
            var kinds = ((conversionOf(id) || {}).mosaics || []).map(function (m) { return m.kind; });
            p.selected = p.selected.filter(function (k) { return kinds.indexOf(k) >= 0; });
            return p;
        }

        function mosaicViews() {
            var views = {};
            Object.keys(mosaicPicks).forEach(function (id) { views[id] = {selected: mosaicPicks[id].selected}; });
            return views;
        }

        function mosaicsPanel(id) { return panel.querySelector('[data-mosaics="' + id + '"]'); }

        // A workset's Mosaics detail pane: the mosaics selected, else the one under the mouse
        function renderMosaicDetail(id) {
            var el = mosaicsPanel(id), pane = el && el.querySelector(".ta-file-detail"), c = conversionOf(id);
            if (!pane || !c) return;
            var p = mosaicPick(id);
            var kinds = p.selected.length ? p.selected : p.hovered ? [p.hovered] : [];
            var html = mosaicDetailHtml(c, kinds, p.selected.length > 0, {base: base + id, viewer: viewerBase ? viewerBase + id : null});
            pane.hidden = !html;
            core.draw(pane, html);
        }

        function mosaicSelectionChanged(id) {
            var el = mosaicsPanel(id);
            if (!el) return;
            [].forEach.call(el.querySelectorAll(".ta-mosaics-table tbody tr[data-kind]"), function (tr) {
                tr.classList.toggle("ta-selected", mosaicPick(id).selected.indexOf(tr.getAttribute("data-kind")) >= 0);
            });
            renderMosaicDetail(id);
        }

        function selectMosaic(id, kind, e) {
            choose(mosaicPick(id), kind, (conversionOf(id).mosaics || []).map(function (m) { return m.kind; }), e);
            mosaicSelectionChanged(id);
        }

        // The picture viewer over a workset's mosaics' previews, opened at one: the mosaic shown is the one selected
        function viewMosaicPicture(id, kind) {
            var viewer = root.ThermalPictureViewer;
            var items = (conversionOf(id).mosaics || []).filter(function (m) { return m.preview; }).map(function (m) {
                return {name: MOSAIC_KINDS[m.kind] || m.kind, path: m.kind, src: base + id + "/mosaics/" + m.kind + "/preview?size=large",
                        download: base + id + "/download?mosaic=" + encodeURIComponent(m.kind + "/mosaic_preview.png")};
            });
            var index = items.map(function (it) { return it.path; }).indexOf(kind);
            if (!viewer || index < 0) return false;
            viewer.open(doc, {items: items, index: index, onShow: function (i) {
                var p = mosaicPick(id), shown = items[i].path;
                p.anchor = shown;
                if (p.selected.length === 1 && p.selected[0] === shown) return;
                p.selected = [shown];
                mosaicSelectionChanged(id);
            }});
            return true;
        }

        // The picture viewer, opened at an image's frame: the image shown is the one selected, its row scrolled to
        function viewPicture(id, path) {
            var viewer = root.ThermalPictureViewer;
            var urls = detailUrls(id);
            var items = resultRows(results[id], sorts[id]).map(function (f) {
                var src = urls.picture + (urls.picture.indexOf("?") >= 0 ? "&" : "?") + "size=large&" + (urls.palette ? "palette=" + encodeURIComponent(urls.palette) + "&" : "") + "file=" + encodeURIComponent(f.path);
                var first = (f.outputs || [])[0];
                return {name: f.path.split("/").pop(), path: f.path, src: src, download: first ? urls.download + "?file=" + encodeURIComponent(first) : src};
            });
            var index = items.map(function (it) { return it.path; }).indexOf(path);
            if (!viewer || index < 0) return false;
            viewer.open(doc, {items: items, index: index, onShow: function (i) {
                var p = pick(id), shown = items[i].path;
                p.anchor = shown;
                if (p.selected.length === 1 && p.selected[0] === shown) return;
                p.selected = [shown];
                selectionChanged(id);
                var tr = [].filter.call(filesPanel(id).querySelectorAll(".ta-results tbody tr[data-path]"), function (row) { return row.getAttribute("data-path") === shown; })[0];
                if (tr && tr.scrollIntoView) tr.scrollIntoView({block: "nearest"});
            }});
            return true;
        }

        // The selected images' files as a zip
        function downloadSelected(id) {
            var chosen = pick(id).selected;
            var files = [];
            resultRows(results[id], {}).forEach(function (f) { if (chosen.indexOf(f.path) >= 0) files = files.concat(f.outputs || []); });
            postDownload(id, files.map(function (f) { return ["file", f]; }));
        }

        // The selected mosaics' files as a zip
        function downloadMosaics(id) {
            var chosen = mosaicPick(id).selected, fields = [];
            (conversionOf(id).mosaics || []).forEach(function (m) {
                if (chosen.indexOf(m.kind) >= 0) (m.files || []).forEach(function (f) { fields.push(["mosaic", m.kind + "/" + f.name]); });
            });
            postDownload(id, fields);
        }

        // A zip of some of a workset's files (fields: [[file or mosaic, its path]]): a form posted, so the browser
        // downloads it however many there are
        function postDownload(id, fields) {
            var form = doc.createElement("form");
            form.method = "POST";
            form.action = base + id + "/download";
            form.hidden = true;
            [["csrfmiddlewaretoken", ctx.csrf]].concat(fields).forEach(function (f) {
                var input = doc.createElement("input");
                input.type = "hidden";
                input.name = f[0];
                input.value = f[1];
                form.appendChild(input);
            });
            doc.body.appendChild(form);
            form.submit();
            doc.body.removeChild(form);
        }

        // The images the detail pane shows (those selected, else the one under the mouse) removed from the workset, once
        // confirmed: the table, the workset's figures and its mosaics' state then reloaded
        function removeFrames(id) {
            var p = pick(id), c = results[id];
            var paths = p.selected.length ? p.selected : p.hovered ? [p.hovered] : [];
            if (!paths.length || !c) return;
            var what = paths.length === 1 ? paths[0].split("/").pop() : paths.length + " images";
            var text = ["Remove " + what + " from " + c.name + "?",
                (paths.length === 1 ? "Its files are deleted, with the measurements saved on it. New tasks and mosaics leave it out; " :
                    "Their files are deleted, with the measurements saved on them. New tasks and mosaics leave them out; ") +
                    "the tasks made before keep their images."];
            if ((c.mosaics || []).length) text.push("The mosaics stay as they were built until you build them again.");
            text.push("This cannot be undone.");
            return core.ask(doc, "Remove from workset", text, "Remove", "danger").then(function (yes) {
                return yes && send(base + id + "/remove", "POST", {frames: paths});
            }).then(function (r) {
                if (!r) return;
                if (!r.ok) return message(esc(core.errorText(r.data, "Could not remove the images from " + c.name + ".")), "text-danger");
                results[id] = r.data;
                asked[id] = (asked[id] || 0) + 1;       // an answer asked for before is older
                p.selected = [];
                p.hovered = null;
                p.anchor = null;
                renderFiles(id);
                return ctx.onChange();
            });
        }

        // A workset's files; loaded again every few seconds while its frames are being measured
        function loadFiles(id) {
            clearTimeout(polls[id]);
            var turn = asked[id] = (asked[id] || 0) + 1;
            loadedAs[id] = filesState(id);
            return fetchFn(base + id, {credentials: "same-origin"}).then(core.readJson, core.unreachable).then(function (r) {
                if (turn !== asked[id]) return;
                if (!r.ok) return retry(core.errorText(r.data, ""));
                results[id] = r.data;
                delete failures[id];
                renderFiles(id);
                if (r.data.figures_status === "measuring") {
                    polls[id] = setTimeout(function () { if (open.indexOf(id) >= 0) loadFiles(id); }, FIGURES_POLL_MS);
                }
            });

            // Said when there are no files to show, and tried again at the next poll, or, less often, while its frames
            // were being measured: one dropped request must not stop the reloads
            function retry(reason) {
                loadedAs[id] = null;
                failures[id] = reason;
                renderFiles(id);
                if (results[id] && results[id].figures_status === "measuring") {
                    polls[id] = setTimeout(function () { if (open.indexOf(id) >= 0) loadFiles(id); }, FIGURES_POLL_MS * 5);
                }
            }
        }

        // The settings and what can be chosen, loaded once, for those who can convert
        function loadPreferences() {
            loading = fetchFn(ctx.api + "preferences", {credentials: "same-origin"}).then(core.readJson, core.unreachable).then(function (r) {
                if (!r.ok) return message("Could not load the settings.", "text-danger");
                meta = r.data;
                mine = r.data.saved ? r.data.settings : null;
                startFrom(mine ? "saved" : plan() ? "plan" : "defaults");
                auto = true;
                useFrom();
            });
            return loading;
        }

        // The frame page's "New workset with these": the form has its workset's settings with the parameters changed
        function useFrom() {
            var c = ctx.from && !fromUsed && meta && dataset && (dataset.conversions || []).filter(function (x) { return String(x.id) === ctx.from.id; })[0];
            if (!c) return;
            fromUsed = true;
            editing = true;
            fill(Object.assign({}, c.settings, ctx.from.changes), "other");
            var changed = Object.keys(ctx.from.changes).map(function (k) { return k.replace(/_/g, " ") + " " + ctx.from.changes[k]; }).join(", ");
            message("The form has " + esc(c.name) + "'s settings" + (changed ? " with " + esc(changed) : "") + ", from the frame page. Create Workset when the settings are ready.", "text-muted");
        }

        function update(d) {
            dataset = d;
            setProductNames(d.product_names);
            root$("ta-convert-settings").hidden = !d.can_change;
            renderList();
            if (d.can_change && !loading) loadPreferences();
            else if (meta && !built) renderForm();
            else if (built && auto && start === "defaults" && plan() &&
                     !differences(readForm(root$("ta-convert-form")), meta.defaults, null, core.userUnit()).length) {
                // Analyzed since it opened, nothing changed: the form starts from the plan, as it would have
                startFrom("plan");
                auto = true;
            }
            else if (built && d.analyzed_at !== drawnWith) {
                // An analysis that finished since: its recorded values beside the fields, what was typed kept
                settings = readForm(root$("ta-convert-form"));
                renderForm();
            }
            return loading;
        }

        panel.addEventListener("change", function (e) {
            var t = e.target;
            if (t.name === "distance_mode") panel.querySelector('[name="distance"]').hidden = t.value !== "fixed";
            if (t.name === "pitch_limit") panel.querySelector('[name="max_pitch"]').disabled = !t.checked;
            if (/^replace_(above|below)_nodata$/.test(t.name)) panel.querySelector('[name="' + t.name.replace("_nodata", "_value") + '"]').disabled = t.checked;
        });

        ["input", "change"].forEach(function (type) {
            root$("ta-convert-form").addEventListener(type, function () {
                if (!meta) return;
                // Changed by hand: no longer what it started from
                start = "other";
                auto = false;
                root$("ta-convert-from").value = start;
                summarize();
            });
        });

        root$("ta-convert-form").addEventListener("click", function (e) {
            var a = e.target.closest ? e.target.closest("a[data-reset]") : null;
            if (!a || !meta) return;
            e.preventDefault();
            fill(resetSetting(readForm(root$("ta-convert-form")), meta.defaults, a.getAttribute("data-reset")), "other");
        });

        root$("ta-convert-summary").addEventListener("click", function (e) {
            if (!(e.target.closest && e.target.closest('[data-act="edit"]'))) return;
            editing = !editing;
            summarize();
        });

        doc.addEventListener("click", function (e) {
            if (menu !== null && !(e.target.closest && e.target.closest(".ta-menu"))) closeMenu();
        });
        doc.addEventListener("keydown", function (e) {
            if (e.key !== "Escape") return;
            closeMenu();
            // A picture viewer open takes the key itself
            if (doc.querySelector(".ta-picture")) return;
            Object.keys(picks).forEach(function (id) {
                if (!picks[id].selected.length) return;
                picks[id].selected = [];
                selectionChanged(id);
            });
            Object.keys(mosaicPicks).forEach(function (id) {
                if (!mosaicPicks[id].selected.length) return;
                mosaicPicks[id].selected = [];
                mosaicSelectionChanged(id);
            });
        });

        // While none of its images is selected, a workset's detail pane follows the image under the mouse; so does its
        // Mosaics' the mosaic
        root$("ta-conversions").addEventListener("mouseover", function (e) {
            if (!e.target.closest) return;
            var row = e.target.closest(".ta-mosaics-table tbody tr[data-kind]");
            var mid = row ? mosaicsOf(row) : undefined;
            if (mid !== undefined) {
                var mp = mosaicPick(mid);
                if (mp.selected.length || row.getAttribute("data-kind") === mp.hovered) return;
                mp.hovered = row.getAttribute("data-kind");
                return renderMosaicDetail(mid);
            }
            var tr = e.target.closest(".ta-results tbody tr[data-path]");
            var fid = tr ? filesOf(tr) : undefined;
            if (fid === undefined) return;
            var p = pick(fid);
            if (p.selected.length || tr.getAttribute("data-path") === p.hovered) return;
            p.hovered = tr.getAttribute("data-path");
            renderDetail(fid);
        });

        root$("ta-convert-start").addEventListener("click", function () {
            var s = readForm(root$("ta-convert-form"));
            var problem = formProblem(s) || rangeProblem(s, dataset && dataset.ranges);
            if (problem) return message(esc(problem), "text-danger");
            var btn = root$("ta-convert-start");
            btn.disabled = true;
            send(base.replace(/\/$/, ""), "POST", {name: root$("ta-convert-name").value.trim(), settings: s})
                .then(function (r) {
                    btn.disabled = false;
                    if (!r.ok) return message(esc(core.errorText(r.data, "Could not start the workset.")), "text-danger");
                    settings = s;
                    root$("ta-convert-name").value = "";
                    message("");
                    // The new conversion shows at once, before the dataset reloads
                    if (dataset && !dataset.conversions.some(function (c) { return c.id === r.data.id; })) dataset.conversions.unshift(r.data);
                    fresh = r.data.id;
                    renderList();
                    var card = root$("ta-conversions").querySelector('.ta-conversion[data-id="' + fresh + '"]');
                    if (card && card.scrollIntoView) card.scrollIntoView({block: "nearest", behavior: "smooth"});
                    setTimeout(function () {
                        fresh = null;
                        var el = root$("ta-conversions").querySelector(".ta-conversion-new");
                        if (el) el.classList.remove("ta-conversion-new");
                    }, 4000);
                    return ctx.onChange();
                });
        });

        root$("ta-convert-save").addEventListener("click", function () {
            var s = readForm(root$("ta-convert-form"));
            if (formProblem(s)) return message(esc(formProblem(s)), "text-danger");
            send(ctx.api + "preferences", "PUT", {settings: s}).then(function (r) {
                if (!r.ok) return message(esc(core.errorText(r.data, "Could not save your defaults.")), "text-danger");
                mine = r.data.settings;
                fill(mine, "saved");
                message('<i class="fa fa-check"></i> Saved: new worksets start from these settings.', "text-success");
            });
        });

        // The WebODM plan's settings in the form (marked as changed), without converting; false before the form is ready
        function usePlan() {
            var plan = (((dataset || {}).analysis || {}).webodm || {}).process_args;
            if (!meta || !plan) return false;
            fill(planSettings(plan, meta.defaults), "plan");
            message("The form has the WebODM plan's settings: <code>" + esc(plan.join(" ")) + "</code>", "text-muted");
            return true;
        }

        // Settings from a finding on the Problems tab ({field: value}; what: their name), the rest of the form kept
        function useSettings(changes, what) {
            if (!meta) return false;
            editing = true;
            fill(Object.assign(readForm(root$("ta-convert-form")), changes), "other");
            message("Set in the form: " + esc(what) + ". Create Workset when the settings are ready.", "text-muted");
            return true;
        }

        root$("ta-convert-from").addEventListener("change", function (e) {
            if (!meta || !STARTS[e.target.value]) return;
            startFrom(e.target.value);
            message("The form has " + STARTS[e.target.value] + ".", "text-muted");
        });

        root$("ta-convert-forget").addEventListener("click", function () {
            core.ask(doc, "Forget my defaults", "Forget your saved defaults? New worksets start from the WebODM plan's settings, " +
                "else dji-thermal-cli's. The form keeps its settings.", "Forget").then(function (yes) {
                return yes && send(ctx.api + "preferences", "DELETE");
            }).then(function (r) {
                if (!r) return;
                if (!r.ok) return message("Could not forget your defaults.", "text-danger");
                mine = null;
                if (start === "saved") start = "other";
                renderForm();
                message("Your saved defaults are forgotten.", "text-muted");
            });
        });

        // The workset whose Files hold an element, or undefined
        function filesOf(el) {
            var files = el.closest("[data-files]");
            if (!files) return undefined;
            var attr = files.getAttribute("data-files");
            return ((dataset && dataset.conversions) || []).map(function (x) { return x.id; }).filter(function (x) { return String(x) === attr; })[0];
        }

        // The workset whose Mosaics hold an element, or undefined
        function mosaicsOf(el) {
            var section = el && el.closest("[data-mosaics]");
            if (!section) return undefined;
            var attr = section.getAttribute("data-mosaics");
            return ((dataset && dataset.conversions) || []).map(function (x) { return x.id; }).filter(function (x) { return String(x) === attr; })[0];
        }

        root$("ta-conversions").addEventListener("click", function (e) {
            var mid = e.target.closest ? mosaicsOf(e.target) : undefined;
            if (mid !== undefined) {
                if (e.target.closest('[data-act="detail-close"]')) {
                    mosaicPick(mid).selected = [];
                    return mosaicSelectionChanged(mid);
                }
                if (e.target.closest('[data-act="download-mosaics"]')) return downloadMosaics(mid);
                var preview = e.target.closest('[data-act="view-mosaic-picture"]');
                if (preview && !(e.ctrlKey || e.metaKey || e.shiftKey || e.button)) {
                    if (viewMosaicPicture(mid, preview.getAttribute("data-kind"))) e.preventDefault();
                    return;
                }
                var row = e.target.closest(".ta-mosaics-table tbody tr[data-kind]");
                if (row && !e.target.closest("a")) return selectMosaic(mid, row.getAttribute("data-kind"), e);
                return;
            }
            var fid = e.target.closest ? filesOf(e.target) : undefined;
            if (fid !== undefined && results[fid]) {
                var th = e.target.closest(".ta-results th[data-sort]");
                if (th) {
                    var key = th.getAttribute("data-sort"), before = sorts[fid] || {sort: "path"};
                    sorts[fid] = {sort: key, desc: before.sort === key ? !before.desc : false};
                    renderFiles(fid);
                    filesPanel(fid).querySelector(".ta-results-scroll").scrollTop = 0;
                    return;
                }
                if (e.target.closest('[data-act="detail-close"]')) {
                    pick(fid).selected = [];
                    return selectionChanged(fid);
                }
                if (e.target.closest('[data-act="download-selected"]')) return downloadSelected(fid);
                if (e.target.closest('[data-act="remove-frames"]')) return removeFrames(fid);
                if (e.target.closest('[data-act="figures-again"]')) {
                    return send(base + fid + "/figures", "POST", {}).then(function (r) {
                        if (!r.ok) return message(esc(core.errorText(r.data, "Could not measure the frames again.")), "text-danger");
                        return loadFiles(fid);
                    });
                }
                // The pane's picture opens the viewer (Ctrl/Cmd-click, or the middle button, still opens a tab)
                var picture = e.target.closest('[data-act="view-picture"]');
                if (picture && !(e.ctrlKey || e.metaKey || e.shiftKey || e.button)) {
                    if (viewPicture(fid, picture.getAttribute("data-path"))) e.preventDefault();
                    return;
                }
                var tr = e.target.closest(".ta-results tbody tr[data-path]");
                if (tr && !e.target.closest("a")) return selectRow(fid, tr.getAttribute("data-path"), e);
            }
            var btn = e.target.closest ? e.target.closest("button[data-act]") : null;
            if (!btn) return;
            var attr = btn.closest(".ta-conversion").getAttribute("data-id");
            var c = ((dataset && dataset.conversions) || []).filter(function (x) { return String(x.id) === attr; })[0];
            if (!c) return;
            var id = c.id;
            var act = btn.getAttribute("data-act");
            if (act === "menu") {
                var was = menu;
                closeMenu();
                if (was === id) return;
                menu = id;
                btn.parentNode.classList.add("open");
                btn.setAttribute("aria-expanded", "true");
                return;
            }
            closeMenu();
            if (act === "task") {
                var shown = task && task.id === id;
                task = null;
                renderList();
                if (!shown) openTask(id);
            } else if (act === "task-create") {
                createTask();
            } else if (act === "task-plan") {
                if (!meta || !task || !task.info) return;
                editing = true;
                fill(planSettings(task.info.process_args, c.settings), "other");
                message("The form has " + esc(c.name) + "'s settings with the WebODM plan's: <code>" + esc(task.info.process_args.join(" ")) +
                    "</code>. Create the workset, then create the task from it.", "text-muted");
                if (root$("ta-convert-settings").scrollIntoView) root$("ta-convert-settings").scrollIntoView();
            } else if (act === "files") {
                open = open.indexOf(id) >= 0 ? open.filter(function (x) { return x !== id; }) : open.concat([id]);
                keepShownFiles(storage, ctx.datasetId, open);
                loadedAs[id] = null;    // shown again: as it is now, and followed while its frames are measured
                renderList();
            } else if (act === "files-again") {
                delete failures[id];
                renderFiles(id);
                loadFiles(id);
            } else if (act === "mosaic-files") {
                mosaicsOpen = mosaicsOpen.indexOf(id) >= 0 ? mosaicsOpen.filter(function (x) { return x !== id; }) : mosaicsOpen.concat([id]);
                keepShownFiles(storage, ctx.datasetId, mosaicsOpen, MOSAICS_PREFIX);
                renderList();
            } else if (act === "parent") {
                useForParent(c);
            } else if (act === "use") {
                fill(c.settings, "other");
                message("The form has " + esc(c.name) + "'s settings.", "text-muted");
            } else if (act === "cancel") {
                send(base + id + "/cancel", "POST", {}).then(function (r) {
                    if (!r.ok) message(esc(core.errorText(r.data, "Could not cancel " + c.name + ".")), "text-danger");
                    return ctx.onChange();
                });
            } else if (act === "mosaics") {
                send(base + id + "/mosaics", "POST", {}).then(function (r) {
                    if (!r.ok) message(esc(core.errorText(r.data, "Could not build the mosaics of " + c.name + ".")), "text-danger");
                    return ctx.onChange();
                });
            } else if (act === "rename") {
                core.askName(doc, "Rename workset", c.name).then(function (name) {
                    return name && send(base + id, "PATCH", {name: name});
                }).then(function (r) {
                    if (!r) return;
                    if (!r.ok) return message(esc(core.errorText(r.data, "Could not rename " + c.name + ".")), "text-danger");
                    return ctx.onChange();
                });
            } else if (act === "delete") {
                var kept = (c.tasks || []).length ? " The WebODM " + (c.tasks.length === 1 ? "task" : "tasks") + " made from it " +
                    (c.tasks.length === 1 ? "is" : "are") + " kept, with " + (c.tasks.length === 1 ? "its" : "their") + " images." : "";
                core.ask(doc, "Delete workset", "Delete " + c.name + " and its files?" + kept + " This cannot be undone.", "Delete", "danger").then(function (yes) {
                    return yes && send(base + id, "DELETE");
                }).then(function (r) {
                    if (!r) return;
                    if (!r.ok) return message(esc(core.errorText(r.data, "Could not delete the workset.")), "text-danger");
                    open = open.filter(function (x) { return x !== id; });
                    keepShownFiles(storage, ctx.datasetId, open);
                    mosaicsOpen = mosaicsOpen.filter(function (x) { return x !== id; });
                    keepShownFiles(storage, ctx.datasetId, mosaicsOpen, MOSAICS_PREFIX);
                    if (task && task.id === id) task = null;
                    return ctx.onChange();
                });
            }
        });

        return {update: update, usePlan: usePlan, useSettings: useSettings};
    }

    var api = {recorded: recorded, settingsIn: settingsIn, formHtml: formHtml, readForm: readForm, formProblem: formProblem, rangeProblem: rangeProblem, rangeText: rangeText, planSettings: planSettings, statusLabel: statusLabel,
               differences: differences, chipsHtml: chipsHtml, markForm: markForm, resetSetting: resetSetting,
               mosaicHtml: mosaicHtml, mapUrl: mapUrl, actionsHtml: actionsHtml, listHtml: listHtml, mosaicsHtml: mosaicsHtml, mosaicDetailHtml: mosaicDetailHtml, parentHtml: parentHtml, taskStatusLabel: taskStatusLabel, tasksHtml: tasksHtml,
               taskHtml: taskHtml, readTaskForm: readTaskForm, optionsFormHtml: optionsFormHtml, readOptions: readOptions, skipReasons: skipReasons, resultRows: resultRows, resultsHtml: resultsHtml,
               resultDetailRows: resultDetailRows, resultDetailHtml: resultDetailHtml, removeButtonHtml: removeButtonHtml, init: init};
    root.ThermalAnalyzerConversions = api;
    if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : {});
