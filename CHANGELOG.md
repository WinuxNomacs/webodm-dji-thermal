# Changelog

## 2.0.0 (2026-12-14)

For WebODM 4.0.0 and later (checked on 4.0.0 and 4.1.1), in Docker (Linux, Windows, macOS) or from its native Windows
installer. **WebODM 3.x is no longer supported: stay on version 1.5.0 there**, the last for it. Bug fixes only: your
datasets, worksets, measurements and tasks are kept, and temperatures are measured as in 1.5.0.

Updating: let the plugin's jobs finish, then update it from WebODM's plugin list, or delete it there and load the new
zip, and **restart WebODM** ([Updating](docs/installing.md#updating-or-reinstalling)). If you uploaded DJI's SDK, upload
it again afterwards; on native Windows, restart WebODM before updating too.

**Changed**

- **WebODM 4.0.0 is the oldest version the plugin runs on.** The docs say how to stay on, or go back to, 1.5.0 on 3.x.
- **Restart WebODM after installing the plugin too**, as WebODM 4.1.1 now asks: until then the plugin's pages may answer
  "not found".
- dji-thermal-cli 1.16.0 (was 1.15.0).

**Fixed: WebODM 4.1**

- **Thermal 3D works on the models WebODM 4.1 streams**, which stayed grey, and its panels make room for WebODM's own.

**Fixed: native Windows**

- **A job longer than five minutes is no longer marked failed while it runs** (issue 2).
- DJI's Thermal SDK works in WebODM's worker, and can be replaced or removed, or the page says why it can't.
- Photos in subfolders can be removed, and opened from a mosaic. WebODM's other work goes on during a long job.
- Mosaics built again replace those built before all together or not at all, also when one is being downloaded.

**Fixed: uploads and tasks**

- **A dropped connection no longer loses photos.** A request the server doesn't answer is sent again for about a minute
  and a half, and a server that stays away ends the upload, instead of making a task of some of the photos.
- An upload no longer waits forever for a request lost on the way, and the DJI Thermal Task panel can be closed while
  the server doesn't answer.
- A DJI Thermal Task whose workset failed is kept once you give it another workset's images, where WebODM deleted it
  after 72 hours. The project page says when WebODM will delete one.
- A task keeps its GCP file, `geo.txt` and `image_groups.txt` when another workset's images replace its own.
- One press makes one task, one analysis or one build of mosaics, however often the button is pressed.

**Fixed: readings and mosaics**

- **The frame page and the photos windows never show one photo's picture or temperatures under another's name** while a
  slow answer is on its way, and say why a photo can't be measured.
- **Mosaics built again are made of the workset's own photos**, not of those added to the dataset since. Mosaics built
  by 1.5.0 with photos added later are marked, to be built again.
- A canceled build of mosaics no longer spoils the one started after it.
- A measurement saved on a frame is no longer also left in the list of unsaved ones when its form is closed meanwhile.
- A palette or a photo that couldn't be loaded is asked for again, or the page says so.

**Fixed: the Analyzer while a job runs**

- What you type, select or scroll stays as it is while the page follows a job, and an error stays readable.
- A job lost when WebODM was restarted, or that could never start, is marked failed instead of running for good.
- The pages still answer when the server's disk is full, so that you can make room. The datasets list and the photos that
  saw a spot ask less of the server.

## 1.5.0 (2026-11-27)

For WebODM 3.3.2 and 4.0.0, in Docker (Linux, Windows, macOS) or from its native Windows installer.

**Changed**

- **Temperatures are measured with the distance the drone's thermal camera recorded, by default** (**As recorded**,
  in Distance to the target), as DJI intends and as DJI's own tools measure, in the DJI Thermal Task panel, the
  Workset Creation Settings and "Reset to defaults". It may be a setting of the thermal camera's own, apart from the
  laser rangefinder and the flight height: verify it on your drone. Worksets made before keep the distance they were
  converted with.
- **Laser rangefinder is marked Experimental** ("Laser rangefinder, else as recorded (Experimental)"): it gives each
  photo's rangefinder distance to DJI's automatic correction for the air, which at flight heights can make
  temperatures differ greatly from the photo as its camera recorded them.
- **A new docs page, How DJI uses distance**: the distances a photo holds (the thermal camera's, the rangefinder's, the
  drone's altitude), what DJI's correction does with them, what each camera accepts, and why Laser rangefinder is
  experimental.
- **Every pin shows its temperature beside it** ("P1: 22.30 °C"), on the map, the frame page and the 3D page, saved
  pins included; a click with Pin no longer opens the photos window (Hover does, and so does a pin's name in the list).
- **Each ΔT spot is labelled with its temperature and its own ΔT** ("D1: 22.10 °C, ΔT -2.10 °C" at one spot, "+2.10 °C"
  at the other), on the map, the frame page and the 3D page.
- The dataset's problems name dji-thermal-cli's distance choices as the settings do.
- dji-thermal-cli 1.15.0 (was 1.14.0): its own distance default is now the recorded one too.

## 1.4.0 (2026-11-17)

For WebODM 3.3.2 and 4.0.0, in Docker (Linux, Windows, macOS) or from its native Windows installer.

**New**

- **Thermal 3D**: on WebODM's 3D page, a thermal task's textured model and point cloud are drawn in the plugin's
  palettes from the temperatures the model's textures hold (the point cloud from the model's nearest surface), with
  the **Thermal Inspector in 3D**: Hover, ΔT, Pin and Measurements, the palette, scale and Image section, the
  isotherm, the legend, Manual Corrections, and the pins saved on the map shown on the model.
- **Photos that saw this spot**, on the 3D page and on the map page: a click on the model, or in Hover or Pin on a
  thermal orthophoto, shows the task's own photos that saw the point, placed with ODM's refined cameras (on the map
  at the surface model's height), each with its temperature there beside the orthophoto's or the model's, and the
  spread, the one closest to straight down first. Photos the surface hides are left out and counted; on the map the
  photo shown is marked by its camera and a line to the point. It works for every thermal task with its photos and
  a surface model (DSM), not only one made from a workset (the tasks the plugin starts now have one, below); a
  workset's task without a DSM keeps the earlier window.
- **Preview frame**, beside "Open this frame" in both frames windows (the photos that saw a spot, and a workset's
  frames on the map and the mosaic viewer): the frame at full size over the page, zoomed by the wheel, a pinch or the
  keys, dragged, stepped through the frames that saw the spot with the arrows, closed with Esc. In the photos window
  it reads the temperature under the pointer.
- **(Default)** at the top of the Thermal Inspector's Palette list, on the map and 3D pages: the orthophoto and the
  model as WebODM draws them and the photos as the camera saved them, for this page only (the saved palette stays);
  the temperature under the pointer still reads.
- **The Workset Creation Settings show the range each value accepts** for the dataset's cameras, and refuse a value
  outside it before converting, where every frame of that camera used to fail.

**Changed**

- **ODM's global seam levelling is off for thermal tasks**: DJI Thermal Task starts WebODM's options with
  `texturing-skip-global-seam-leveling`, and the Analyzer's WebODM plan recommends it. On a test flight the levelling
  brought the orthophoto no closer to the photos, but left a few pixels near -390 °C. A dataset analyzed before
  shows it in its plan once analyzed again.
- **The tasks the plugin starts ask ODM for a surface model** (`dsm`): DJI Thermal Task starts with it, and the
  Analyzer's WebODM plan recommends it (every dataset's, analyzed before or not), so the map's photos window opens on
  them.
- **The 3D model's palette loads faster** (about 2 s instead of 7 on the test model): each material's temperatures
  are kept on the server until the task is processed again.
- dji-thermal-cli 1.14.0 (was 1.12.0).
- The docs explain how the distance, the ambient temperature and the humidity work together, after a report that
  temperatures read lower with the rangefinder's distance: that is DJI's air correction, as set.

**Fixed and made sturdier**

- A photo that can't be shown says so ("isn't on the server any more", "couldn't be loaded"), and a surface model that
  can't be read is said in words.
- A click on an orthophoto before the map's layers have answered waits for them, instead of opening the wrong window.
- Pointer Info follows a Manual Correction at once, without moving the pointer.
- On a map under 768 px wide the frames window takes the map's full width, over the panel.
- The map page's stylesheets are fetched at the scripts' version, so after an update the browser doesn't keep the old
  ones (Preview frame over the whole window).
- A task whose photos WebODM's Compact removed no longer claims the photos window; the window keeps only its last
  24 photos' values, asks again for one that failed, and its links read on the 3D page.

## 1.3.0 (2026-11-12)

For WebODM 3.3.2 and 4.0.0, in Docker (Linux, Windows, macOS) or from its native Windows installer.

**New**

- **The ΔT tool**, after Hover in the Thermal Inspector and first on the frame page: click two spots, read the
  difference between them (second less first, corrected where a correction is set), save it, list it and export it
  as boxes and lines are. In the Inspector the two spots may be on two orthophotos either side of the divider (that
  ΔT is kept for the visit, not saved).
- **Ortho Overlays** in the Thermal Inspector: the project's other orthophotos, RGB or thermal, laid over the map
  with opacity, Swipe and Zoom to; a thermal one is read by the pointer and the measuring tools, so two flights can
  be compared. **Mosaic Overlays** is now a dropdown (“1 of 5 shown”) too, both at the end of the panel.
- **The overlays' own divider**: horizontal or vertical (its button, or a right-click on its handle), each overlay
  on the side you pick; readings and measurements follow it, each drawn only where its layer shows, as they do with
  WebODM's own divider.
- **One Measurements section** in the Inspector: pins, ΔTs, boxes, circles, polygons and lines in one list, with one
  Hide, one CSV (with a shape column) and one Remove all.
- **Pointer Info** (was “Under the cursor”), with **Temperature On Pointer**: the temperature in a small label beside
  the pointer, off unless ticked, kept with your preferences; on the mosaic viewer, the frame page and the Inspector.
- **Banded** in the Image section, on every page: flat bands of a set width in your unit (Auto picks a round width,
  steppable at once), for reading temperatures from colours.
- Hover and Pin are icons with tooltips, all the Inspector's tools on one row, each saying how it draws.

**Removed**

- **Equalized** (the colours stretched by the histogram), not useful for measuring: a view saved with it opens Linear.
- **ΔT from surroundings** under the cursor, replaced by the ΔT tool. Intensify stays.

**Fixed and made sturdier**

- A Thermal Task's upload is sent again when WebODM's proxy answers that it's restarting (502, 503, 504), and leaving
  the dashboard during the upload asks first.
- On a phone, the Analyzer's lists and tables scroll in their own box, not the whole page, and the Inspector's panel
  stops above the map's zoom buttons.
- With a correction set, the label beside the pointer shows the corrected temperature, as the panel does.
- Letting go of a divider off its handle no longer clicks the map; the divider takes turns with other plugins'.
- An isotherm reuses its layer's temperature tiles instead of fetching them again.

## 1.2.0 (2026-11-08)

The plugin's name is now **DJI Thermal Analyzer** (its id and folder stay `dji-thermal`, so upgrading keeps its
data). For WebODM 3.3.2 and 4.0.0, in Docker (Linux, Windows, macOS) or from its native Windows installer.

**New**

- **Intensify**, a mosaic viewer tab: the harmonized mosaic, each pixel less the median temperature within about
  2 m, so a narrow cooler or warmer feature (a seam letting air in) stands out wherever it is, in a blue-white-red
  palette centred on 0.
- **ΔT from surroundings** under the cursor: how much warmer or cooler a point is than the median within about 2 m,
  in the mosaic viewer, the frame page (with Measure again, for both measurements) and the Thermal Inspector.
- **The temperature unit (°C or °F) in WebODM's header**, beside the user icon, kept for your WebODM account; an
  administrator sets the default on the DJI Thermal page under Administration (°C unless set).
- **The colour range's arrows as a D-pad**: ◀ and ▶ narrow or widen the range, ▲ and ▼ raise or lower it (never past
  the hottest or coldest temperature), **Auto** in the middle.
- **Large thumbnails in the frame page's list**, with a Thumbnails box to list the names only.
- A workset's frames are drawn in the palette it chose (else yours), in its Files and on the frame page.
- A Community section (WebODM's Discord) and a Thanks section in the README; a developers' guide
  (`docs/developing.md`).

**Fixed and made sturdier**

- The Thermal Inspector's button shows only on maps with temperatures, not on the RGB maps of a project with
  mosaics; its scripts load on map pages only.
- A public map no longer asks for the user's preferences (refused for anonymous viewers).
- A workset's frames open on the frame page before the dataset is analyzed.
- Mosaics built again replace those built before only once built: if building them fails or is canceled, the
  workset keeps the ones it had.
- Images can't be added to a dataset while a workset converts or builds its mosaics (the page says why).
- A damaged thermal frame is counted in a workset as skipped, with the reason, not as not thermal.
- A job whose worker stopped fails within seconds; one queued while no worker runs says so.
- The Administration page says why when dji-thermal-cli can't be loaded.
- A full disk leaves no part of an image in a dataset, and says so; a large mosaic is never read whole.
- The Analyzer's list says why it couldn't load; an upload refused with a reason stops and says it; the mosaic
  viewer says when its readout never reached the server.
- DJI Thermal Task converts two photos at a time, leaving a small server room for other pages; pages poll less
  often in a background tab; cached pictures nobody has viewed for two weeks are deleted.
- An error in the plugin's task-deletion hook no longer stops WebODM deleting a task; a thumbnail asked for twice
  at once no longer fails.
- The documentation reviewed against the plugin as it is, and its screenshots retaken.

## 1.1.0 (2026-11-05)

**WebODM 4.0.0**, as well as 3.3.2, in Docker (Linux, Windows, macOS) or from its native Windows installer.

- The plugin runs on WebODM 4.0.0 (Python 3.14, Django 5.2, no PostGIS): WebODM installs numpy and Pillow at the
  versions of its own Python (3.9 for 3.3.2, 3.14 for 4.0.0).
- **Upgrading WebODM** from 3.x to 4.0.0 with the plugin installed: WebODM installs the plugin's packages again for
  its new Python by itself.
- The palettes WebODM 4.0.0 no longer has (hot, rainbow, gray_r) stay available: the plugin carries its own copies.
- Shapes (the Thermal Inspector's regions and lines, the frame page's figures, a task's crop) are measured with
  WebODM's own GDAL, so the plugin installs no compiled package of its own, and on native Windows it can be removed
  in Administration > Plugins without restarting WebODM.
- A line of one point is answered "A line needs two points".
- **Installing**: after loading a new version of the plugin, restart WebODM so it runs the new one (it keeps the
  version it started with).

## 1.0.0 (2026-11-02)

The first release, for WebODM 3.3.2 or later, in Docker (Linux, Windows, macOS) or from its native Windows
installer.

**DJI Thermal Task**, a button beside WebODM's "Select Images and GCP"

- Pick a flight's photos (and a GCP file); the DJI thermal R-JPEGs among them are found by their content, the RGB
  photos are ignored and not uploaded.
- Each thermal photo is converted on upload into a single-band float32 TIFF of temperatures in degrees Celsius,
  with the photo's GPS, camera and gimbal metadata and marked as a thermal band, so WebODM processes the task into
  a thermal orthophoto.
- **Only frames looking down** (a gimbal pitch limit, -80° by default), **Normalize** and **Harmonize** (through a
  workset of the task's dataset, the task then starting by itself, with its progress shown), and the task's
  palette.
- **Measurement** settings: emissivity, reflected and ambient temperature, humidity, in °C, °F or K, within each
  camera's ranges; left empty, each photo keeps its recorded value. Distance: the laser rangefinder's by default,
  else the recorded one, or one distance for all photos. The values used are recorded in each TIFF's XMP.
- The task's options start as the WebODM plan's; a photo that fails is left out with its reason; a GCP file,
  `geo.txt` and `image_groups.txt` get the converted images' names.
- **Also keep the photos in a DJI Thermal Analyzer dataset**, or **Create thermal dataset** on a task's panel
  later.

**DJI Thermal Analyzer**, in WebODM's menu

- **Datasets** of a flight's photos (or a folder, its subfolders kept) in any project you can view, shared as the
  project is, counted in its owner's quota, kept in a task of the project.
- **Analysis** by dji-thermal-cli's check, in WebODM's worker: a summary per camera, the files with their capture
  data and temperatures (a detail pane, a picture viewer, downloads, removing files), the problems found and what
  addresses them, and a WebODM plan (coverage, task options, saved as a WebODM preset).
- **Worksets** with every dji-thermal-cli setting (frames, outputs, measurement, colours, adjustments), kept side by
  side, each with its files measured (thumbnails, figures, a detail pane, removing frames), downloaded as a zip or
  file by file; each user's defaults saved.
- **Mosaics** of a workset (as converted and harmonized), placed from the frames' positions with no WebODM task (a
  harmonized workset's with Harmonize's alignment, not aligned again), in a map viewer: palettes, range and image
  adjustments changed live, an isotherm, the temperature, frame and view angle under the cursor, the frames that saw
  a point, the reports and files.
- **The frame page**: one frame at a time, measured in its pixels (pins, lines, regions), measurements saved on it,
  and measured again with other parameters by dji-thermal-cli.
- **Create task** from a workset (its °C TIFFs in a WebODM task of the project, with the plan's ODM options as
  ticked), or **Use for parent task** to process the dataset's own task again with another workset.
- **Preferences**: a temperature unit (WebODM's own), a palette, and the Thermal Inspector's legend, for each user.

**Thermal Inspector**, on WebODM's 2D map of a thermal orthophoto

- The temperature under the cursor, pins, and the statistics of regions and lines (their surroundings and ΔT, a
  line's profile, a histogram), downloaded as CSV; measurements saved for the project, also as GeoJSON.
- The map's palette (DJI's and WebODM's), colour scale and range, image adjustments, an isotherm and a legend.
- An approximate correction for another emissivity and reflected temperature (**Manual Corrections**).
- **Mosaic Overlays**: the Analyzer's workset mosaics laid on the map, with opacity and swipe; and the frames that
  saw a point clicked.

**DJI's own Thermal SDK**

- A **DJI Thermal** page under Administration, for superusers: upload DJI's Thermal SDK 1.8 zip (checked on its
  sample images) to have DJI's own library compute the temperatures, or `DJI_THERMAL_SDK_DIR` at deployment. It
  runs in a process of its own; without it, dji-thermal-cli's built-in port is used.

**Cameras**: H20N, H20T, H30T, M2EA, M30T, M3T, M3TD, M4T and XT S (temperatures by
[dji-thermal-cli](https://pypi.org/project/dji-thermal-cli/) 1.12.0). The M4T checked on a real flight, the others
on DJI's Thermal SDK sample images. The server calls no outside service.
