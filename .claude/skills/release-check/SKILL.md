---
name: release-check
description: Check a release of the DJI Thermal Analyzer plugin before merging its release/X.Y.Z branch - build the zip, install it in WebODM through Administration > Plugins as a user would, and check it live.
---

# Release check

On the `release/X.Y.Z` branch, with the version in `dji-thermal/manifest.json`, `CHANGELOG.md` and `README.md` updated
and committed.

1. **The tests** (the `test` skill), including WebODM's `app.tests.test_plugins`.
2. **The zip:** `DT_ZIP=<scratchpad>/new.zip dev/package.sh` (the dev stack up: it builds `public/build` in `dt-webapp`). Check its listing: one
   root folder `dji-thermal/` with `manifest.json`, `plugin.py`, `LICENSE` and `public/build/` (`ThermalTaskButton.js`,
   `Leaflet.js` and their CSS), built against the WebODM version it prints; no `tests/`, `public/__tests__/`,
   `node_modules` or `__pycache__`. Note the sha256.
3. **A throwaway WebODM,** never the dev stack (the user's data is there, and its single dev-mode process hides what
   users meet, such as a web process answering 404 until a restart). In the scratchpad, a compose file with its own
   project name, container names and volumes: WebODM's release images (the digests in `dev/webodm.sh`), `WO_DEV` and
   `WO_DEBUG` `"NO"`, `WEB_CONCURRENCY: "3"`, WebODM's own entrypoints (its `docker-compose.yml`), a port of its own on
   `127.0.0.1`, and no plugin mounted. Run steps 4 and 5 on 4.0.0 and at least step 4 on the latest 4.x, each on
   fresh volumes.
4. **Install the zip as a user would:** a new admin of the check's own, Administration > Plugins > Load Plugin
   (.zip). Always restart the webapp and the worker afterwards: only the web process that took the zip has loaded the
   plugin (4.1.1 shows "Restart required", 4.0.0 says nothing). Check that pip installed its requirements
   in `/webodm/app/media/plugins/dji-thermal/site-packages` (dji-thermal-cli, with numpy and Pillow at WebODM's own
   versions), and that WebODM's log shows no "Running webpack for dji-thermal" (the built files are used).
5. **Live check on the installed copy** (the `live-check` skill's way of driving the browser): a thermal task from DJI
   R-JPEGs, uploaded, converted and processed, with temperatures in the result; and in the Thermal Analyzer a dataset
   analyzed, converted with mosaics shown in the viewer, and a task created from the conversion, given a node and
   processed. Use the M4T flight's first 40 thermal frames (its first 20 give OpenSfM no reconstructable pair).
6. **The update from the last published version,** on fresh volumes of the latest 4.x: install the published zip (from
   its GitHub release), make datasets, worksets, mosaics and saved regions with it, and record what its API answers.
   Then update both ways, restarting after each: delete the plugin and load the new zip; and, from the published
   version again, the plugin list's own update (`POST /admin/app/plugin/actions/upload/` with `upgrade=1`, `json=1`
   and the zip's `sha256`) while a workset runs. A plain upload over an installed plugin is refused. What the old
   version wrote must read the same, and an interrupted job must end marked failed, not stay running.
   Afterwards stop the throwaway stacks and remove their volumes, by their own project names.
7. **Native Windows** (WebODM's Windows installer runs the plugin's Python on Windows, without webpack): in a native
   Windows WebODM (the machine's details are in memory), the same zip installed through Administration > Plugins,
   and step 5's checks run there (the Thermal Task processed, the Analyzer's dataset converted with mosaics and the
   viewer). If any build of the plugin was loaded since that WebODM started, ask the user to restart it after the
   zip is installed: old code in memory with new files on disk fails every job. The app logs in by itself and
   answers only on Windows' own 127.0.0.1: drive its API with a `requests` script run by its own Python on Windows (a
   browser from WSL would need a reverse tunnel). Remove the plugin and the project the check made.

Then merge the release branch into `main`, in the checkout `main` is checked out in (git refuses it from another
worktree). Only once the merge is seen to have worked, build the final zip there: `dev/package.sh` names the zip after
the manifest's version, so run on a `main` without the merge it overwrites the last release's zip. Tell the user: the
zip and its sha256, the tag to make (`vX.Y.Z`), where to attach the zip (the GitHub release), and the
`directory.json` entry for WebODM-Plugins.

Once it is published: download the zip from the release and compare its sha256 before the directory entry's branch is
pushed; after the entry is merged, check that the public index lists the version; and offer the user the reply for each
issue the release fixes.
