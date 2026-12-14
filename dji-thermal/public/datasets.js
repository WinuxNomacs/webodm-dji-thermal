// The DJI Thermal Analyzer's landing page: the datasets of every project the user can view, like the Dashboard's tasks,
// and New Dataset (its images uploaded).
(function (root) {
    var core = root.ThermalAnalyzerCore || (typeof require !== "undefined" ? require("./analyzer_core") : null);
    var POLL_MS = 3000;
    var PROJECT_KEY = "thermalAnalyzer.newDatasetProject";  // the project the last new dataset went to

    function problemsCell(d) {
        if (!d.analyzed) return "";
        var out = [];
        if (d.errors) out.push('<span class="label label-danger" title="Errors">' + d.errors + "</span>");
        if (d.warnings) out.push('<span class="label label-warning" title="Warnings">' + d.warnings + "</span>");
        if (!d.errors && !d.warnings) out.push('<span class="text-success"><i class="fa fa-check"></i> None</span>');
        return out.join(" ");
    }

    function filesCell(d) {
        if (!d.analyzed || d.status === "new") return String(d.file_count);
        var text = d.thermal + " thermal";
        if (d.not_thermal) text += " · " + d.not_thermal + " other";
        return text;
    }

    function statusCell(d) {
        var label = core.escapeHtml(d.waiting ? core.WAITING : core.statusLabel(d));
        if (d.status === "analyzing") {
            var pct = Math.round((d.progress || 0) * 100);
            return '<div class="progress ta-row-progress" title="' + label + '"><div class="progress-bar progress-bar-striped active" style="width: ' +
                pct + '%;">' + pct + "%</div></div>";
        }
        // A conversion or a mosaic of the dataset being made
        if (d.busy) return '<span class="text-info" title="' + label + '"><i class="fa fa-cog fa-spin"></i> Converting</span>';
        var cls = {ready: "text-success", failed: "text-danger", canceled: "text-muted"}[d.status] || "";
        return '<span class="' + cls + '"' + (d.error ? ' title="' + core.escapeHtml(d.error) + '"' : "") + ">" + label + "</span>";
    }

    // Its worksets: their number when all are ready, else "1 of 3 ready"
    function conversionsCell(d) {
        if (!d.conversion_count) return "";
        var ready = d.conversions_ready || 0;
        return ready === d.conversion_count ? '<span class="text-success" title="' + core.count(ready, "workset", "worksets") + ', all ready">' + ready + "</span>" :
            "<span>" + ready + " of " + d.conversion_count + " ready</span>";
    }

    // What each column sorts by; null (nothing to sort by, as before an analysis) goes last either way
    var SORT_KEYS = {
        name: function (d) { return (d.name || "").toLowerCase(); },
        project: function (d) { return d.project.name.toLowerCase(); },
        status: function (d) { return core.statusLabel(d); },
        files: function (d) { return d.file_count; },
        problems: function (d) { return d.analyzed ? d.errors * 1e6 + d.warnings : null; },
        conversions: function (d) { return d.conversion_count ? (d.conversions_ready || 0) * 1e6 + d.conversion_count : null; },
        size: function (d) { return d.size; },
        activity: function (d) { return d.last_activity || null; },
        created: function (d) { return d.created_at || null; }
    };

    function sortDatasets(list, key, desc) {
        var get = SORT_KEYS[key] || SORT_KEYS.created;
        return list.map(function (d, i) { return {d: d, v: get(d), i: i}; }).sort(function (a, b) {
            var an = a.v === null || a.v === undefined, bn = b.v === null || b.v === undefined;
            if (an || bn) return an === bn ? a.i - b.i : (an ? 1 : -1);
            var c = a.v < b.v ? -1 : a.v > b.v ? 1 : 0;
            return (desc ? -c : c) || a.i - b.i;
        }).map(function (x) { return x.d; });
    }

    // Whether the search (words, any order) is in a dataset's name or its project's
    function matchesSearch(d, query) {
        var text = ((d.name || "") + " " + d.project.name).toLowerCase();
        return String(query || "").toLowerCase().split(/\s+/).every(function (w) { return text.indexOf(w) >= 0; });
    }

    // The files dropped, with those of the folders dropped read through (their place in it kept as a chosen folder's)
    function droppedFiles(dataTransfer) {
        var items = [].slice.call(dataTransfer.items || []);
        var entries = items.map(function (it) { return it.webkitGetAsEntry ? it.webkitGetAsEntry() : null; });
        if (!entries.length || entries.some(function (en) { return !en; })) return Promise.resolve([].slice.call(dataTransfer.files || []));
        function read(entry) {
            if (entry.isFile) {
                return new Promise(function (resolve) {
                    entry.file(function (f) {
                        var rel = entry.fullPath.replace(/^\//, "");
                        if (rel.indexOf("/") > 0) Object.defineProperty(f, "webkitRelativePath", {value: rel});
                        resolve([f]);
                    }, function () { resolve([]); });
                });
            }
            var reader = entry.createReader(), all = [];
            // readEntries gives a folder's entries a part at a time, and nothing once all are given
            function next() {
                return new Promise(function (resolve) { reader.readEntries(resolve, function () { resolve([]); }); }).then(function (part) {
                    if (!part.length) return Promise.all(all.map(read)).then(function (lists) { return [].concat.apply([], lists); });
                    all = all.concat(part);
                    return next();
                });
            }
            return next();
        }
        return Promise.all(entries.map(read)).then(function (lists) { return [].concat.apply([], lists); });
    }

    function action(cls, id, label, icon) {
        return '<a href="javascript:void(0);" class="' + cls + '" data-id="' + id + '" title="' + label + '" aria-label="' + label +
            '"><i class="fa ' + icon + '"></i></a>';
    }

    // One <tr>'s markup for a dataset from the API, and the plugin's public URL prefix (to link to its page)
    function datasetRow(d, publicUrl) {
        var actions = "";
        if (d.can_change) {
            actions += action("ta-rename", d.id, "Rename", "fa-pencil-alt");
            if (d.status !== "analyzing") actions += action("ta-analyze", d.id, "Analyze again", "fa-sync");
        }
        if (d.can_delete) actions += action("ta-delete", d.id, "Delete", "fa-trash");
        return '<tr data-id="' + d.id + '">' +
            '<td><a href="' + publicUrl + "dataset/" + d.id + '">' + core.escapeHtml(d.name || "(untitled)") + "</a></td>" +
            "<td>" + core.escapeHtml(d.project.name) + "</td>" +
            "<td>" + statusCell(d) + "</td>" +
            "<td>" + core.escapeHtml(filesCell(d)) + "</td>" +
            "<td>" + problemsCell(d) + "</td>" +
            "<td>" + conversionsCell(d) + "</td>" +
            "<td>" + core.escapeHtml(core.formatBytes(d.size)) + "</td>" +
            "<td>" + core.escapeHtml(core.formatDate(d.last_activity)) + "</td>" +
            "<td>" + core.escapeHtml(core.formatDate(d.created_at)) + "</td>" +
            '<td class="ta-actions">' + actions + "</td>" +
            "</tr>";
    }

    function init(doc, fetchFn, nav) {
        var page = doc.getElementById("ta-datasets");
        if (!page) return;
        nav = nav || function (url) { root.location.href = url; };

        var API = page.getAttribute("data-api");
        var publicUrl = page.getAttribute("data-public");
        var csrf = (page.querySelector("input[name=csrfmiddlewaretoken]") || {}).value;
        var $ = function (id) { return doc.getElementById(id); };
        var once = core.oneAtATime();
        var table = $("ta-table"), body = $("ta-body"), message = $("ta-message"), filter = $("ta-project-filter"), search = $("ta-search");
        var dialog = $("ta-new-dialog");
        var say = core.notice($("ta-notice"));      // what an action answered, kept until the next one

        // stage: the New Dataset dialog's, "idle", "working" (creating, or starting the analysis: nothing to press),
        // "uploading" or "failed" (some images could not be sent). upload: the dataset being made, while it is.
        var datasets = [], projects = [], chosen = [], stage = "idle", upload = null, timer = null;
        var sort = {key: "created", desc: true};

        function render() {
            var shown = datasets.filter(function (d) {
                return (!filter.value || String(d.project.id) === filter.value) && matchesSearch(d, search.value.trim());
            });
            [].forEach.call(table.querySelectorAll("th[data-sort]"), function (th) {
                var on = th.getAttribute("data-sort") === sort.key;
                th.setAttribute("aria-sort", on ? (sort.desc ? "descending" : "ascending") : "none");
                var icon = th.querySelector(".ta-sort-icon");
                if (!icon) {
                    icon = doc.createElement("i");
                    th.appendChild(doc.createTextNode(" "));
                    th.appendChild(icon);
                }
                icon.className = on ? "fa ta-sort-icon fa-caret-" + (sort.desc ? "down" : "up") : "ta-sort-icon";
            });
            if (!shown.length) {
                table.hidden = true;
                message.textContent = !datasets.length ? "No datasets yet. Use New Dataset to check a flight's thermal photos; for a task straight away, " +
                    "use DJI Thermal Task on a project on the Dashboard." :
                    search.value.trim() ? "No datasets match the search." : "No datasets in this project.";
            } else {
                message.textContent = "";
                table.hidden = false;
                core.draw(body, sortDatasets(shown, sort.key, sort.desc).map(function (d) { return datasetRow(d, publicUrl); }).join(""));
            }
        }

        function canAddTo(id) { return projects.some(function (p) { return String(p.id) === String(id); }); }

        function fillProjects(all) {
            // The filter offers the projects that have datasets; New Dataset those the user can add to
            var seen = {}, current = filter.value;
            var options = ['<option value="">All projects</option>'];
            datasets.forEach(function (d) {
                if (seen[d.project.id]) return;
                seen[d.project.id] = true;
                options.push('<option value="' + d.project.id + '">' + core.escapeHtml(d.project.name) + "</option>");
            });
            filter.innerHTML = options.join("");
            filter.value = seen[current] ? current : "";
            // Redrawn as the list reloads, keeping the project picked
            var picked = $("ta-new-project").value;
            $("ta-new-project").innerHTML = all.map(function (p) {
                return '<option value="' + p.id + '">' + core.escapeHtml(p.name) + "</option>";
            }).join("");
            if (picked && canAddTo(picked)) $("ta-new-project").value = picked;
            $("ta-new").disabled = !all.length;
            $("ta-new").title = all.length ? "" : "Create a project on the Dashboard first: a dataset belongs to a project";
        }

        function schedule() {
            if (timer) root.clearTimeout && root.clearTimeout(timer);
            timer = null;
            if (datasets.some(function (d) { return d.status === "analyzing" || d.busy; }) && root.setTimeout) {
                timer = root.setTimeout(load, core.pollDelay(doc, POLL_MS));
            }
        }

        function load() {
            if (!datasets.length) message.textContent = "Loading…";
            return fetchFn(API + "datasets", {credentials: "same-origin"})
                .then(core.readJson, core.unreachable)
                .then(function (answer) {
                    // Refused (a session that ended, a server error): said, the list kept as it was
                    if (!answer.ok || !Array.isArray(answer.data.datasets)) return failed(core.errorText(answer.data, ""));
                    var r = answer.data;
                    datasets = r.datasets;
                    projects = r.projects || [];
                    // Loaded, but the page failed drawing them: said apart from a failed request, and logged
                    try {
                        fillProjects(projects);
                        render();
                    } catch (e) {
                        if (root.console) root.console.error(e);
                        message.textContent = "Could not show the datasets (" + e.message + "). Reload the page, bypassing the browser's cache (Ctrl+Shift+R).";
                        return;
                    }
                    schedule();
                });
        }

        function failed(reason) {
            message.textContent = "Could not load the datasets" + (reason ? ": " + reason : ".");
            // Tried again, less often, while a dataset is busy: one dropped request must not leave its progress as it was
            if (timer && root.setTimeout) timer = root.setTimeout(load, POLL_MS * 5);
        }

        function find(id) { return datasets.filter(function (d) { return String(d.id) === String(id); })[0]; }

        function send(url, method, data) {
            var opts = {method: method, credentials: "same-origin", headers: {"X-CSRFToken": csrf}};
            say("");
            if (data !== undefined) {
                opts.headers["Content-Type"] = "application/json";
                opts.body = JSON.stringify(data);
            }
            return fetchFn(url, opts).then(core.readJson, core.unreachable);
        }

        body.addEventListener("click", function (e) {
            var a = e.target.closest ? e.target.closest("a[data-id]") : null;
            if (!a) return;
            var d = find(a.getAttribute("data-id"));
            if (!d) return;
            if (a.classList.contains("ta-rename")) {
                core.askName(doc, "Rename dataset", d.name).then(function (name) {
                    if (!name) return;
                    return send(API + "datasets/" + d.id, "PATCH", {name: name}).then(function (r) {
                        if (!r.ok) say(core.escapeHtml(core.errorText(r.data, "Could not rename the dataset.")));
                        return load();
                    });
                });
            } else if (a.classList.contains("ta-analyze")) {
                once(d.id, function () {
                    return send(API + "datasets/" + d.id + "/analyze", "POST", {}).then(function (r) {
                        if (!r.ok) say(core.escapeHtml(core.errorText(r.data, "Could not start the analysis.")));
                        return load();
                    });
                });
            } else if (a.classList.contains("ta-delete")) {
                core.ask(doc, "Delete dataset", core.deleteText(d), "Delete", "danger").then(function (yes) {
                    if (!yes) return;
                    return send(API + "datasets/" + d.id, "DELETE").then(function (r) {
                        if (!r.ok) say(core.escapeHtml(core.errorText(r.data, "Could not delete the dataset.")));
                        return load();
                    });
                });
            }
        });

        filter.addEventListener("change", render);
        search.addEventListener("input", render);
        table.querySelector("thead").addEventListener("click", function (e) {
            var th = e.target.closest ? e.target.closest("th[data-sort]") : null;
            if (!th) return;
            var key = th.getAttribute("data-sort");
            // Names and projects start A to Z; numbers and dates largest or newest first
            sort = key === sort.key ? {key: key, desc: !sort.desc} : {key: key, desc: key !== "name" && key !== "project" && key !== "status"};
            render();
        });

        // New Dataset
        function choose(files) {
            chosen = [].slice.call(files || []);
            var images = chosen.filter(core.isImage);
            $("ta-new-chosen").textContent = images.length + " image(s), " + core.formatBytes(images.reduce(function (s, f) { return s + f.size; }, 0)) +
                (chosen.length > images.length ? " (" + (chosen.length - images.length) + " other file(s) left out)" : "");
            if (!$("ta-new-name").value && images.length) {
                // Named at once from the folder, then from the camera and day once its EXIF is read, unless typed over
                var name = $("ta-new-name"), picked = chosen, proposed = core.datasetName(picked);
                name.value = proposed;
                core.readCamera(core.namingImage(picked)).then(function (camera) {
                    if (chosen === picked && name.value === proposed) name.value = core.datasetName(picked, camera);
                });
            }
        }

        function setError(text) { $("ta-new-error").textContent = text || ""; }

        function setStage(st) {
            stage = st;
            $("ta-new-create").hidden = st === "failed";
            $("ta-new-create").disabled = st !== "idle";
            $("ta-new-cancel").disabled = st === "working";
            $("ta-new-retry").hidden = st !== "failed";
            $("ta-new-without").hidden = st !== "failed" || !(upload && upload.saved);
            [].forEach.call(dialog.querySelectorAll("input, select"), function (el) { el.disabled = st !== "idle"; });
        }

        function openDialog() {
            chosen = [];
            upload = null;
            $("ta-new-name").value = "";
            $("ta-new-files").value = "";
            $("ta-new-dir").value = "";
            $("ta-new-chosen").textContent = "The DJI thermal photos of a flight (the _T.JPG files). Visible photos can be included: they are listed, not analyzed.";
            $("ta-new-progress").hidden = true;
            // The project the list is filtered to, else the one the last dataset went to
            var last = null;
            try { last = root.localStorage.getItem(PROJECT_KEY); } catch (e) { /* none kept */ }
            var start = [filter.value, last].filter(function (id) { return id && canAddTo(id); })[0];
            if (start) $("ta-new-project").value = start;
            setError("");
            setStage("idle");
            dialog.hidden = false;
        }

        function closeDialog() {
            dialog.hidden = true;
            upload = null;
            setStage("idle");
        }

        // Cancel: before the dataset exists, closes the dialog; once it does, deletes it with the images sent so far
        function cancel() {
            if (stage === "idle") return closeDialog();
            if (stage !== "uploading" && stage !== "failed") return;
            var made = upload;
            core.ask(doc, "Cancel the new dataset?", ["The images sent so far are deleted with the dataset."],
                     "Delete it", "danger").then(function (yes) {
                // The upload may have ended while the question was asked
                if (!yes || upload !== made || (stage !== "uploading" && stage !== "failed")) return;
                setStage("working");
                if (made.controller) made.controller.abort();
                // Deleted once its requests have settled, so that none saves an image after it
                return Promise.resolve(made.sending).then(function () {
                    return send(API + "datasets/" + made.dataset.id, "DELETE");
                }).then(function (r) {
                    if (!r.ok) say(core.escapeHtml(core.errorText(r.data, "Could not delete the canceled dataset.")));
                }, function () {
                    say("Could not delete the canceled dataset.");
                }).then(function () {
                    closeDialog();
                    return load();
                });
            });
        }

        function progress(p) {
            $("ta-new-progress").hidden = false;
            var pct = p.bytesTotal ? Math.round(p.bytesSent / p.bytesTotal * 100) : 0;
            $("ta-new-progress").querySelector(".progress-bar").style.width = pct + "%";
            $("ta-new-progress-text").textContent = core.uploadText(p);
        }

        function analyze() {
            setStage("working");
            var d = upload.dataset;
            // Opened even when the analysis could not start: its page says so and can start it again
            var open = function () { stage = "idle"; nav(publicUrl + "dataset/" + d.id); };
            return send(API + "datasets/" + d.id + "/analyze", "POST", {}).then(open, open);
        }

        // Sends the images to the dataset made: analyzes it when all arrived, or stops and says which did not
        function sendImages(files) {
            setError("");
            setStage("uploading");
            upload.controller = root.AbortController ? new root.AbortController() : null;
            progress({sent: 0, total: files.filter(core.isImage).length, bytesSent: 0, bytesTotal: 1});
            var made = upload;
            made.sending = core.uploadFiles(fetchFn, API + "datasets/" + made.dataset.id + "/upload", csrf, files, progress, null,
                                            {signal: made.controller && made.controller.signal});
            return made.sending.then(function (u) {
                if (u.canceled || upload !== made) return;
                made.saved += u.saved;
                if (!u.failed.length) return analyze();
                made.failed = u.failed;
                setStage("failed");
                setError(core.failedText(u.failed, u.reason) + " " + (made.saved ? core.count(made.saved, "image", "images") + " arrived: send the others again, or analyze without them." :
                    "None arrived: send them again, or cancel."));
            });
        }

        function create() {
            var name = $("ta-new-name").value.trim();
            if (!name) return setError("Give the dataset a name.");
            if (!chosen.filter(core.isImage).length) return setError("Choose the images to upload.");
            setError("");
            setStage("working");
            send(API + "datasets", "POST", {name: name, project: $("ta-new-project").value})
                .then(function (r) {
                    if (!r.ok) throw new Error(core.errorText(r.data, "Could not create the dataset."));
                    try { root.localStorage.setItem(PROJECT_KEY, $("ta-new-project").value); } catch (e) { /* not remembered */ }
                    upload = {dataset: r.data, saved: 0, failed: []};
                    return sendImages(chosen);
                })
                .catch(function (e) {
                    setStage("idle");
                    setError(e.message);
                    load();
                });
        }

        $("ta-new").addEventListener("click", openDialog);
        $("ta-new-cancel").addEventListener("click", cancel);
        $("ta-new-create").addEventListener("click", create);
        $("ta-new-retry").addEventListener("click", function () { if (stage === "failed") sendImages(upload.failed); });
        $("ta-new-without").addEventListener("click", function () { if (stage === "failed") analyze(); });
        // Leaving the page would stop the upload half way
        if (root.addEventListener) root.addEventListener("beforeunload", function (e) {
            if (stage !== "uploading") return;
            e.preventDefault();
            e.returnValue = "";
        });
        // Images (or their folder) dropped anywhere on the page open New Dataset with them chosen
        var dragDepth = 0;
        function dragging(e) {
            var types = e.dataTransfer ? [].slice.call(e.dataTransfer.types || []) : [];
            return types.indexOf("Files") >= 0 && !$("ta-new").disabled && (dialog.hidden || stage === "idle");
        }
        page.addEventListener("dragenter", function (e) {
            if (!dragging(e)) return;
            e.preventDefault();
            dragDepth++;
            $("ta-drop-hint").hidden = false;
        });
        page.addEventListener("dragover", function (e) {
            if (!dragging(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
        });
        page.addEventListener("dragleave", function () {
            dragDepth = Math.max(0, dragDepth - 1);
            if (!dragDepth) $("ta-drop-hint").hidden = true;
        });
        page.addEventListener("drop", function (e) {
            dragDepth = 0;
            $("ta-drop-hint").hidden = true;
            if (!dragging(e)) return;
            e.preventDefault();
            return droppedFiles(e.dataTransfer).then(function (files) {
                if (!dialog.hidden && stage !== "idle") return;
                if (dialog.hidden) openDialog();
                choose(files);
            });
        });

        $("ta-new-files").addEventListener("change", function (e) { choose(e.target.files); });
        $("ta-new-dir").addEventListener("change", function (e) { choose(e.target.files); });

        return load();
    }

    var api = {datasetRow: datasetRow, filesCell: filesCell, problemsCell: problemsCell, sortDatasets: sortDatasets,
               matchesSearch: matchesSearch, droppedFiles: droppedFiles, init: init};
    root.ThermalAnalyzerDatasets = api;
    if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : {});

if (typeof window !== "undefined" && window.document && window.fetch) {
    window.ThermalAnalyzerDatasets.init(document, window.fetch.bind(window));
}
