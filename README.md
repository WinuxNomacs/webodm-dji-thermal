# DJI Thermal Analyzer plugin for WebODM

[![The Thermal Inspector on a thermal orthophoto in WebODM: a pinned point, a measured region and an isotherm](docs/images/splash.png)](docs/images/splash-source.png)

Process DJI radiometric thermal photos (R-JPEG) in WebODM and get temperature maps. The plugin adds three things to WebODM:

- **DJI Thermal Task**, a button beside WebODM's "Select Images and GCP": the quick path. Each R-JPEG is converted into a
  temperature image (degrees Celsius) as it is uploaded, with measurement settings you can change, then WebODM
  processes them like any other task.
- **DJI Thermal Analyzer**, in WebODM's menu: for a flight you want to look at first. It checks the photos (what each one
  is, the problems found, the WebODM options to use), converts them with every dji-thermal-cli setting (several
  worksets side by side), places the frames into mosaics shown on a map, shows each frame on its own page (measured
  in its pixels, or measured again with other values), and makes a WebODM task from the workset you choose.
- **Thermal Inspector**, on WebODM's 2D map of a task with a thermal orthophoto: the temperature under the cursor,
  pinned points, the statistics of regions and lines drawn on it (with their surroundings and ΔT, and a line's
  profile), the ΔT between two spots clicked, measurements saved for everyone who can view the project, an approximate correction for another
  emissivity and reflected temperature, isotherms, the map's palette, colour range and image adjustments (as the
  mosaic viewer's), and its legend. It also lays the Analyzer's workset mosaics and the project's other orthophotos on
  the map, to compare them with the task's own layers, and shows the frames that saw a point clicked. On the task's
  3D view, it colours the textured model and the point cloud in the palette from their temperatures, reads them and
  shows the photos that saw a spot.

Temperatures are computed with [dji-thermal-cli](https://pypi.org/project/dji-thermal-cli/), a pure-Python
implementation of DJI's Thermal SDK: no native library and no outside service. An administrator can have DJI's own
SDK compute them instead (see [DJI's own Thermal SDK](#djis-own-thermal-sdk)).

## What you can do

- **Get a temperature map straight from the drone's photos.** DJI Thermal Task converts the R-JPEGs as they upload,
  so there's nothing to preprocess before a WebODM task: [A thermal map with DJI Thermal Task](docs/quickstart-thermal-task.md).
- **Check a flight before processing it.** What each photo is, the problems found, how well the frames cover the
  ground, and the WebODM options to use, saved as a preset: [Checking a flight](docs/quickstart-analyzer.md).
- **Preview mosaics and try settings, then make WebODM models from the result.** Normalize, harmonize, change the
  palette and the measurement values, leave out oblique frames, and compare worksets side by side; then make a WebODM
  task from the one you pick, or try several in one task: [Worksets, mosaics and a task](docs/quickstart-worksets.md).
- **Compare mosaics and orthophotos, adjusting them in real time.** Lay a workset's mosaic on WebODM's map, swipe it
  against a task's orthophoto, or lay another flight's orthophoto from the same project and read both, and change the
  palette, range, brightness, contrast, gamma and isotherm as you watch:
  [Mosaic Overlays](docs/quickstart-inspector.md#4-mosaic-overlays-on-the-map),
  [Ortho Overlays](docs/quickstart-inspector.md#5-ortho-overlays-on-the-map) and
  [Colours, legend and isotherms](docs/quickstart-inspector.md#3-colours-legend-and-isotherms).
- **Analyze your results.** The temperature under the cursor, pins, lines with their profile, regions with their
  statistics, histogram, surroundings and ΔT, the ΔT between two spots, isotherms, measurements saved for the project, and a correction for
  another emissivity: [Measuring on the map](docs/quickstart-inspector.md).
- **Measure on the 3D model.** The textured model and the point cloud in your palette, from the temperatures the
  model's textures hold, with the temperature under the pointer, pins and ΔTs on them, and the photos that saw a
  spot, walls included: [Measuring on the 3D model](docs/quickstart-3d.md).
- **Trace a temperature back to its photos.** The frames that saw a point on the map, each one measured in its own
  pixels or measured again with other values: [The frames that saw a point](docs/quickstart-inspector.md#6-the-frames-that-saw-a-point)
  and [One frame at a time](docs/quickstart-worksets.md#one-frame-at-a-time).
- **Clean a dataset.** The hottest frames first, the frames without GPS, noisy frames or files removed, oblique
  frames left out: [Read the summary](docs/quickstart-analyzer.md#2-read-the-summary) and
  [The workset](docs/quickstart-worksets.md#2-the-workset).
- **Export the temperatures.** TIFFs in °C, °F or K, CSV, colour PNGs, R-JPEGs and zips, with the location stripped
  for sharing: [The converted images](docs/converted-images.md).
- **Keep everything on your own server.** No outside service is called; an administrator can have DJI's own SDK
  compute the temperatures instead: [DJI's own Thermal SDK](docs/dji-sdk.md).

**[The documentation](docs/index.md)** has quickstarts with screenshots for each of these, guides (measurement
settings, palettes, installing, DJI's SDK), troubleshooting and the plugin's API.

## Installing

WebODM 4.0.0 or later, in Docker (Linux, Windows, macOS) or from its native Windows installer. On WebODM 3.x, stay on
version 1.5.0 of the plugin, the last for it: see [Installing](docs/installing.md#webodm-3x).

- **From WebODM's plugin list**: Administration > Plugins, find DJI Thermal Analyzer, install it.
- **From a release**: download `dji-thermal-X.Y.Z.zip` from this repository's
  [releases](https://github.com/WinuxNomacs/webodm-dji-thermal/releases) (its sha256 is given there), then
  Administration > Plugins > **Load Plugin (.zip)**. The zip holds the plugin's scripts built, so WebODM needs no
  webpack of its own (its native Windows install has none).

WebODM installs the plugin's requirements in the plugin's own folder: dji-thermal-cli, with numpy and Pillow at
WebODM's own versions. Restart WebODM after installing or updating the plugin: until then its pages may answer
"not found".

The plugin calls no outside service: photos are converted, analyzed and mosaicked on your WebODM server. The mosaic
viewer's base layers are WebODM's own, loaded by your browser as on WebODM's other maps.

## The DJI Thermal Task

1. In a project on the dashboard, press **DJI Thermal Task** and pick the flight's photos, all of them if you like, and a
   GCP file if you have one. The plugin finds the thermal R-JPEGs among them by their content; the RGB photos taken
   with them are ignored and not uploaded. (To check the flight first or compare settings, the panel points to the
   DJI Thermal Analyzer.) The Workset Creation Settings ask the same values in the same order and words.
2. **Only frames looking down**, at the top, ticked by default: as the WebODM plan, only the frames with a gimbal pitch
   at or below the limit beside it (-80° to start with, which you can change; read from each photo) go into the task,
   with the count kept beside it ("42 of 217 frames");
   oblique frames mix viewing angles and sky into the map's temperatures. Untick it to keep every frame (for a 3D
   model). As is, the others are not converted (but kept in the dataset, if any); normalized, the workset leaves
   them out.
   **Normalize** and **Harmonize**, under it, off by default: as the workset settings of the same names (see
   below), one ambient and reflected temperature for every frame, and also each frame's drift removed. Ticked, every
   photo is uploaded first to the task's DJI Thermal Analyzer dataset (**Also keep the photos** is then ticked), a
   workset of it converts them in WebODM's worker, and its TIFFs go into the task, which then starts processing by
   itself. The message under the project, and the task's panel after the page is refreshed (above the panel's
   buttons), show how far the conversion is, then a green **Complete!** once the task has started; the page can be
   closed or refreshed once the upload is done; don't use WebODM's own **Start Processing** meanwhile, which would
   process the photos unconverted. The dataset is analyzed meanwhile, and a task whose options were left as the
   panel started them gets the WebODM plan's recommended options (its orthophoto resolution and GPS accuracy)
   before it starts. If putting the images in the task fails, the reason shows with the plugin's own
   **Start processing** to try again. **Also build the workset's mosaics**, off by default, builds
   the Analyzer's mosaics too; they can be built later from the workset's menu. The workset stays in the Analyzer.
3. **Measurement**: the values the temperatures are computed with. Each field shows the value the camera recorded
   and the range the camera accepts; left empty, every photo keeps its own recorded value.
   - **Temperature unit** of the values you enter: Celsius, Fahrenheit or Kelvin, by default WebODM's units (°F
     when imperial, else °C). The task's images are always in degrees Celsius.
   - **Emissivity**, **reflected temperature**, **ambient temperature** (the H20T and XT S do not use it, and the
     form says so) and **relative humidity**.
   - **Distance to the target**: by default **As recorded**, the distance the drone's thermal camera was set to for
     the flight and recorded in each photo. It may be a setting of the thermal camera's own, apart from the laser
     rangefinder and the flight height: verify it on your drone. The intent of the setting
     is to match the drone's thermal camera, as DJI designed it: DJI calibrates the camera at a fixed distance, and
     its own tools measure each photo with the distance it records. The setting doesn't change the photo's raw data;
     it only sets how much DJI's SDK corrects for the air. Or **Laser rangefinder, else as recorded (Experimental)**
     (each photo's rangefinder distance where it has a valid one, given to DJI's automatic correction for the air),
     or one distance for all photos: at flight heights DJI's correction is large and can make temperatures differ
     greatly from the photo as its camera recorded them, so check a longer distance against something of known
     temperature. [How DJI uses distance](docs/distance.md) explains the distances a photo holds and why the
     rangefinder is experimental.
4. **Palette**, under Measurement (the Workset Creation Settings' order: Frames, Measurement, Colours): the DJI
   palette the task's thermal map (and the Thermal Inspector) opens in, starting on the one the photos were shot in,
   unless you've chosen a palette in the Analyzer's preferences; the task's images hold temperatures, so the map can
   show them in any palette later. A task made from a workset opens in the workset's palette, if it has one.
5. **Also keep the photos in a DJI Thermal Analyzer dataset**: the task is also a dataset, under its own name, that
   gets every photo picked (the RGB ones too) as they are uploaded, so they are sent once, and is analyzed once the
   task is made. The message under the project then links to it.
6. Below it, WebODM's own task panel: name, processing node, options and the photos on the map. The options start as
   the WebODM plan's, "(Custom)" with `radiometric-calibration` none (the images already hold temperatures) and
   `texturing-skip-global-seam-leveling` (ODM's levelling shifts temperatures and can leave a few pixels far outside
   any measured), and `dsm` (the surface model the Thermal Inspector places the task's photos on, on the map). Images
   are not resized: the thermal frames keep their size. **Review**, then **Start Processing**.
7. Each photo is converted as it is uploaded, a few at a time. A photo that fails is left out with its reason;
   the task then processes the others. A GCP file, `geo.txt` and `image_groups.txt` go in with the photos' names
   changed to the converted images' (`DJI_0001_T.JPG` becomes `DJI_0001_T.tif`).

The task's name is suggested from the first photo's date. WebODM's own upload also looks the place up on
OpenStreetMap's Nominatim; the DJI Thermal Task does not, as the plugin calls no outside service.

The DJI Thermal Task keeps only the converted images, not the photos, unless you ticked **Also keep the photos in a
DJI Thermal Analyzer dataset**. To look at a task's photos in the Analyzer afterwards, press **Create thermal
dataset** in the task's expanded panel on the dashboard: the task becomes a dataset too, under its own name (no
other task is added), and the dataset opens, to add the flight's photos (**Add images**). The panel then has a
**Thermal dataset** button, back to it. Deleting the dataset leaves the task as it was, with its images and results,
and the Thermal Inspector's measurements saved on its map.

## The DJI Thermal Analyzer

**DJI Thermal Analyzer**, in WebODM's menu, lists the thermal datasets of every project you can view, with their
analysis and worksets at a glance (how many worksets, or how many of them are ready while some are not).

**Preferences** (the gear beside the DJI Thermal Analyzer's heading):

- **Temperature unit**: °C or °F, used throughout the Analyzer, the Thermal Inspector and the DJI Thermal Task
  whatever unit an image or workset holds; the same as the **°C / °F menu** at the top of every WebODM page, beside
  the user icon, kept for your WebODM account. It's linked to WebODM's units (the Metric/Imperial selector on its
  map, kept in each browser): °F with imperial lengths, °C with metric; changing one changes the other, and your
  choice sets WebODM's units in any browser you open. Until you pick one: the administrator's default (the DJI Thermal
  page under Administration; °C unless set), or this browser's WebODM units if they were set.
- **Palette**, kept for your WebODM account: one of DJI's palettes or of WebODM's colour maps, and also the palette
  chosen on a mosaic's temperature tab. The mosaics' temperature tabs open in it (DJI's where the frames hold it).
  A DJI palette is also where new worksets start (unless your saved defaults have a palette of their own) and how
  the Files tab's thumbnails of thermal frames are drawn, from their temperatures, on the server (the first view of
  a large dataset takes a while; they are kept with the dataset until unviewed for two weeks). By default each
  image's own.
- **Thermal Inspector › Legend on the map**, kept for your WebODM account: whether the Thermal Inspector shows its
  legend on WebODM's map (shown by default).

### A dataset and its analysis

**New Dataset**: the flight's photos (or their folder, whose subfolders are kept; you can also drop them on the
page), the project (the one the list is filtered to, else the last one used) and a name (filled in from the camera
and the day the photos were taken, "M4T 2026-10-12"). Only JPEGs are uploaded; the RGB photos taken with the thermal ones are listed, not
analyzed. The photos are then analyzed with dji-thermal-cli's check, in WebODM's worker, with its progress and a
Cancel button.

Under the dataset's name, its project and, when it is kept in a WebODM task with images (a DJI Thermal Task's, or one
sent a workset), that task's name, linking to it on the dashboard. The dataset's page opens with a summary, a row per camera (and one for all of them when there are several): its
frames and how many have GPS, the temperatures on the dataset's scale, when they were taken and over how long, the
height and the size. A camera's row opens its frames on the Files tab, and each figure opens them sorted by it
(hottest or highest first, in capture order; or only those without GPS). Under it, once analyzed, the steps from
photos to temperatures on a map, each done (✓) or a link to where it is done: check the problems, create a workset
(starting from the WebODM plan's settings), create a task from it, measure on the map once the task is processed.
Then:

- **Files**: the thermal frames (or every file, or those with problems) with their capture time, height, gimbal pitch, temperatures, distance (recorded and the
  rangefinder's) and emissivity (the problems that name it in its detail pane); filtered by name, sorted by any column, with thumbnails if you like (in your preferred DJI palette, if you chose one).
  Click a file to open a detail pane beside the table: its picture (a thermal frame drawn from its temperatures in
  your preferred DJI palette, else in the one it was shot in) and everything the analysis read from it (camera, position, gimbal, temperatures, measurement
  parameters, warnings), with **Download** (the file as uploaded) and, for a thermal frame once a workset has converted,
  **Open frame** (the frame page, below; a thermal frame's name in the table opens it too). Click the picture to view it over the page: a
  thermal frame in the same palette, a photo as uploaded at its own size, fitted to the window, with zoom (the
  buttons, the mouse wheel where it points, a double click), **Fit** and **1:1**, dragging to pan, the previous and
  next images in the table's order (also ← and →), Download, and × or Esc to close (Ctrl/Cmd-click opens the
  picture in a new tab instead). In the table, Ctrl/Cmd-click adds or removes a file and Shift-click selects a range;
  with several selected, the pane counts them and downloads them as a zip. Clicking the only selected file, its ×
  or Esc unselects. **Hover for Detail** makes the pane follow the file under the mouse while none is selected.
  **Remove from dataset**, at the bottom of the pane, deletes the file (or those selected) once confirmed, for those
  who can change the project, while nothing runs: from the dataset, and from each workset that converted it (as
  Remove from workset does; the tasks made before keep their images). The analysis is kept, without the files, until
  **Analyze again**.
- **Problems**: what dji-thermal-cli found (errors, warnings, notes), each with what addresses it in the Workset
  Creation Settings' terms and the files it names (a file's value in its tooltip). Where one setting addresses it
  (Normalize, frames at or below −80°), a button sets it in the form on the Worksets tab. A warning naming only
  oblique frames is shown under the oblique frames' note and not counted (on the tab, in the steps and in the list of
  datasets): the pitch limit leaves those frames out.
- **WebODM plan**: how well the frames cover the ground, the task options to use (each with its section in
  WebODM's task options; to copy, or **Save as a WebODM preset** to pick in a new task), **Use these settings**
  for the workset that prepares the images (also as a dji-thermal-cli command, folded), and notes.
- **Worksets**: see below.

**Add images**, **Analyze again**, **Rename** and **Delete** are on the dataset's page, with a link icon beside its
name to copy a link to it; adding images marks the analysis out of date until it is run again (it waits, as removing
them does, while a workset converts or builds its mosaics).

### Worksets

The **Worksets** tab, the first on a dataset's page and the one it opens on, converts the images into a workset
with dji-thermal-cli's settings (**Create Workset**), in WebODM's worker, with progress (each harmonizing stage, then
the frames converted, not counting the RGB photos and oblique frames it skips) and Cancel. Each workset lists how many
frames it converted, left out as oblique, found not thermal and skipped. **Workset
Creation Settings:** opens and closes the settings, its chips showing what differs from the defaults either way; the **Outputs** section shows its own when
closed. A chip marked **≠ plan** differs from the WebODM plan's settings (hover for the plan's value).

- **Start from**, above the settings: the WebODM plan's settings, your saved defaults or dji-thermal-cli's defaults
  fill the form. A new dataset's form starts from your saved defaults, else the plan's (once the dataset is
  analyzed), else dji-thermal-cli's; changed by hand, it says "Other settings". **Save as my defaults** beside it keeps
  your settings for new worksets, **Forget my defaults** (once asked) forgets them. **Copy settings to form**, in a
  workset's menu, fills in that workset's.

The sections, in the order of the work:

- **Frames**: **Only frames looking down** (ticked, only the frames with a gimbal pitch at or below the limit beside
  it, -80° to start with, as the plan), **Normalize** (one ambient and reflected temperature for every frame, the
  flight's medians) and **Harmonize** (also each frame's drift against its overlapping neighbours removed).
- **Outputs**: temperature TIFFs in °C, °F or K, pseudo-colour PNGs, gray16, raw counts, DJI R-JPEGs and the others
  dji-thermal-cli writes, their compression, and whether to build the mosaics.
- **Measurement**: each parameter, with the flight's recorded median and the range its cameras accept beside it
  (left empty, each image keeps its own; a value outside the range, which the SDK would refuse for every frame, is
  refused before the workset starts), in your unit, and the unit of the files (the mosaics' and the frame page's downloads'; each frame's TIFFs are
  in the units ticked in Outputs).
- **Colours**, shown once a colour or 16-bit grey output is ticked: the palette and colour range of the pictures.
- **Adjustments**: gimbal overrides, temperatures above or below a threshold replaced, the location stripped.

A "≠ plan" or "default" note sits at the end of its own setting's label; "default" puts that setting back to
dji-thermal-cli's.

Each workset is kept beside the others, with what it changed from the defaults, its **Files** (a table, closed at
first and remembered in your browser, of each image with its thumbnail, result, minimum and maximum temperature,
emissivity, reflected temperature and distance as the workset measured it, and why any was skipped, sortable by each either way, its headings in view as it scrolls),
its **Mosaics** below them once built (a table like the Files', closed at first and remembered too: each mosaic's
preview, frames, size, ground sample distance and temperature range, and beside it a pane with the preview at its
own size, its files to download, what dji-thermal-cli reports about it and **View mosaic**; Ctrl/Cmd-click selects
both, to download their files as one zip),
**Download all** (a zip), and in its menu **Copy settings to form**, **Build mosaics** (again: the new mosaics replace
the old only once built, so a build that fails or is canceled keeps them), **Open on WebODM's map**, **Use for parent task**, **Rename** and **Delete**. Beside the table, a detail pane shows the image
under the mouse, or the one clicked: the frame at its own size, all it was measured with, and its downloads (the
workset's files, its temperatures as CSV or a float TIFF, and Open frame). Ctrl/Cmd-click or Shift-click selects
several, to download their files as one zip. **Remove from workset**, in the pane, takes the image (or those
selected) out of the workset for those who can change the project, once confirmed: their files and the measurements
saved on them are deleted, the workset counts them as removed, and new tasks and mosaics leave them out (the tasks
made before keep their images; mosaics built with them are marked out of date, with **Build again**). The figures are measured once, in WebODM's worker, after a workset
converts (an older workset's the first time its Files are opened). DJI's own
SDK measures them when an administrator has installed it.

### Mosaics

After converting (on by default in the settings, or **Build mosaics** from a workset's menu), dji-thermal-cli
places the frames side by side from their positions and angles, with no WebODM task needed: as converted, and
harmonized (the frames made to agree on temperature: one ambient and reflected temperature for every frame, and
each frame shifted to match its neighbours where they overlap, removing the camera's drift between its
self-calibrations). Placing the frames means aligning them from their overlaps, most of a build's time: a harmonized
workset has done that while converting, so its mosaics are placed as Harmonize aligned the frames, not aligned again
(the mosaic's report says so), unless frames were removed from the workset since. They are made of the workset's own
frames: photos added to the dataset later need a new workset. **View mosaics** shows them on a map
over WebODM's base layers:

- a tab for each mosaic (**Mosaic**, as converted, and **Harmonized**), **Intensify** (below), **Source frame** (the
  mosaic with a black and white line where one frame meets the next) and **View angle** (the angle each pixel was seen
  at);
- **Intensify**: the harmonized mosaic, each pixel less the typical temperature around it (the median over about 2 m).
  Slopes, the sun's side and gradients across a roof drop to about 0, so a narrow cooler or warmer feature (a seam
  letting air in, a leak) stands out wherever it is, in its own palette, blue-white-red (blue below its
  surroundings, red above), over a range centred on 0. Its numbers are differences, not temperatures, in your unit:
  the readout gives the difference and the harmonized temperature, its isotherm takes differences (e.g. below -1.5),
  and its frames are the frames' own differences. Anything 2 m wide or more fades out. The temperatures are not
  changed: it is a view, not in the downloads nor the Thermal Inspector. Mosaics built before the plugin had it show
  it once built again (**Build again**);
- the palette (the usual ones and the DJI palettes of the images; opening in your preferred one, if they hold it) and the
  range, changed live, with the colour scale (its ends marked with the range's own values), and a cross of buttons
  between its two fields: **◀** and **▶** (narrowing or widening it by a tenth, about its middle), **▲** and **▼**
  (raising or lowering it by a tenth of its width, never past the image's hottest or coldest temperature) and **Auto**
  in the middle (the 2nd to 98th percentile);
- how the image is drawn (**Image**): **Brightness** and **Contrast** (which move and narrow the range), **Gamma**,
  **Sharpening** (an unsharp mask), **Linear** or **Banded** (temperatures and Intensify's differences only: the
  colours in flat bands, each a band of temperatures of one width, so a colour reads as a temperature span; the field
  beside it holds the width in your unit, at first Auto's, a round one giving 10 to 20 bands over the range that
  follows the range, until you type or step another (emptied, it is Auto's again); the bands' edges on its whole
  multiples) and **Reset**, drawn into the tiles and the frames' pictures, with the colour
  scale drawn to match; the temperatures stay as they are. The map follows the sliders, the range and the isotherm as
  they change, with no waiting: the browser colours each tile from its temperatures, which the server sends once (the
  frames' pictures are drawn again once a slider is let go of). The temperature tabs share them, and each visit starts
  without them;
- an **Isotherm** on the temperature tabs and Intensify (above, below or between temperatures, or differences): its pixels keep the palette and the
  rest turns grey, on the map and in the frames' pictures;
- **Pointer Info**: the temperature, frame, frame pixel and view angle under the cursor;
  ticking **Temperature On Pointer** (off until you tick it, then kept with your preferences, as on the frame page
  and in the Thermal Inspector) also shows the temperature in a small label beside the pointer, wherever there is one,
  and makes the pointer a plain arrow over the map rather than the hand (still the hand while dragging);
- a click on the map keeps those values at that point, marked, until **Follow the cursor** (or Esc), and opens a
  window over the map with the **frames that saw that point** (the mosaic's own first, the
  others in turn with the arrows), each drawn in the tab's palette and range (on View angle, the angle each of its
  pixels saw the ground at), with a crosshair on the point and its outline on the map, **Open this frame** (the
  frame page, below, in a new tab) and **Preview frame** (the whole frame at its full size over the page: zoomed,
  dragged, stepped to the others, closed with Esc); dragged by its heading, it stays where it's dropped until closed; mosaics built before version 1.5.0 of dji-thermal-cli are built again to show them;
- what dji-thermal-cli reports (seams, misalignment, frame offsets, heights) and the mosaic files to download (also
  in the workset's zip);
- **Open on WebODM's map** (also in the workset's menu): WebODM's map of the project with this mosaic laid on it by
  the Thermal Inspector (below), to compare it with the project's tasks. Shown when WebODM has a map of the project
  (one of its tasks has finished with an orthophoto or an elevation model).

### The frame page

One frame of a workset at a time, as the workset measured it, opened from the frames window (**Open this frame**,
in the mosaic viewer and the Thermal Inspector) or from the Files tab (a thermal frame's name, or **Open frame** in
its detail pane: the frame page of the newest workset that converted):

- the dataset's thermal frames listed beside it in the order they were taken, each with a large thumbnail (in
  the workset's palette, else your preferred DJI palette, else the frame's own picture; **Thumbnails** clear lists
  the names only, remembered in your browser), the one shown marked and scrolled into view, stepped through with ← and → (or the arrows at the top); once the mosaics are built, **All**, **In the
  mosaic** (where a frame opened from a mosaic starts) or **Oblique** (those the mosaics left out, and why); the
  frame and the list are in the page's address, to link to;
- the frame, zoomed and moved like a map, coloured in your browser from its temperatures (opening in the workset's
  palette, else yours) with the mosaic viewer's palette, range, **Image** and **Isotherm** controls (Banded too), following them as
  they move;
- **Pointer Info**: the temperature of the pixel under the cursor (for both measurements with Measure again);
  **Temperature On Pointer** shows the temperature beside the pointer too, each
  pane its own;
- **Measure**: the Thermal Inspector's tools in the frame's pixels: **ΔT** (two pixels clicked: each one's
  temperature and the second's less the first's, with the distance between them in pixels; each labelled on the
  frame with its temperature and its own ΔT), a pin (a pixel's temperature), a line (a strip 1
  pixel either side of it, with its profile; hovering the profile marks its point), a rectangle, a circle or a
  polygon (the statistics, the surroundings, a ring 3 to 10 pixels wide, and ΔT, the isotherm's share and a
  histogram), labelled D1…, P1…, L1…, R1…, kept while the page is open and measured again when the isotherm or the
  parameters change;
- **Saved on this frame**: a measurement's Save (for those who can change the project) names it, with an optional
  comment, and keeps it with the workset, with the parameters it was measured with; everyone who can view the project
  sees them on the frame, dashed in green; those who can change it rename and delete them;
- **Measure again**: distance, humidity, emissivity, reflected and ambient temperature as the camera recorded them,
  as the frame was measured with them, and to change to; dji-thermal-cli measures the frame again with them, exactly
  as a workset converted with them would (not the Inspector's approximate correction), shown in a second pane beside
  the first, which moves with it, and the readout gives both temperatures and their difference. The changes stay as
  you step to other frames; **Clear** drops them, and **New workset with these** opens the Worksets tab with the
  form filled in with the workset's settings and these changes;
- the frame's size, range and mean, what normalizing or harmonizing did to it, and what dji-thermal-cli noted;
- **Download**: the frame as shown (PNG, at its own size), its temperatures as CSV (a row per row of pixels) or as a
  32-bit float TIFF (no location), as converted or with the parameters changed.

### A WebODM task from a workset

**Create task**, beside **View mosaics** on a converted workset that is in no task yet (in its menu once it is),
makes a WebODM task in the dataset's project from the
workset's temperature TIFFs in °C (the `temp_c` TIFF output), without uploading them again:

- It says what stops a task: a workset not finished converting, its location stripped (ODM needs it to place the frames), or
  fewer than 2 °C TIFFs. It also warns where the workset's settings are off the WebODM plan (not harmonized,
  oblique frames kept, emissivity or humidity), with **New workset with the plan's settings**.
- The plan's ODM options, the recommended ones ticked and the others to consider, each with its value and why; and
  the task's name.
- The task is made **without a processing node**: it waits in the project with "Set a processing node", which opens
  WebODM's own panel (the node and the options, as ticked). Processing starts once you save it there.

The workset lists the tasks made from it, each with its status and a link to it on the dashboard. On the
dashboard, such a task has a **Thermal dataset** button in its expanded panel, back to the dataset. A task keeps
its images when the workset or the dataset is deleted (the button then goes).

**Use for parent task**, in the workset's menu, sends the workset's °C TIFFs to the dataset's own task (see below)
instead of a new one, so one task is processed again and again as you try worksets:

- The TIFFs replace the images sent there before, and what the task processed from them (its orthophoto, models and
  other results) is removed; the dialog says what it replaces. Its GCP file, `geo.txt` and `image_groups.txt` are
  kept. It is refused while the task is processing.
- The task then waits for a processing node, as a new one does: the link in the message opens it on the dashboard,
  where **Set a processing node** sets its node and options. A task without options gets the plan's recommended ones;
  options you set there are kept the next time.
- The workset shows that the dataset's task holds its TIFFs, with the task's status.

### Where a dataset is kept

A dataset is kept in a task of its project, named "Thermal dataset: *name*": its photos and worksets are in that
task's folder, apart from the images WebODM processes, so the task holds no image until a workset is sent to it
(**Use for parent task**). It shows in the project's task list with "Set a processing node"; leave it unset until it
holds a workset's TIFFs. A dataset made for a DJI Thermal Task's task (**Create thermal dataset**, or **Also keep the
photos**) is kept in that task instead, under its name, with no other task. Its expanded panel on the dashboard has a
**Thermal dataset** button that opens the dataset in the DJI Thermal Analyzer. It is shared as the project is:

- viewing the project shows the dataset, its worksets and mosaics, and downloads them;
- changing the project allows adding images, analyzing, converting and making tasks;
- deleting the dataset needs the project's delete permission.

Its photos and worksets count toward the project owner's storage quota (no upload, conversion, mosaic or task once
the owner is over it); a task made from a workset counts its own images too. The dataset goes when its task or the
project is deleted. Deleting the dataset deletes its task too, unless a workset was sent to it or it is kept in a
DJI Thermal Task's task: the task is then kept as an ordinary WebODM task (named without "Thermal dataset:") with its
images and what it processed, and the Thermal Inspector's measurements saved on its map and its palette.
Temperatures are shown in the unit of your preferences (see above).

## The Thermal Inspector

On WebODM's 2D map of a task whose orthophoto holds temperatures (a single thermal band, as ODM makes from the
DJI Thermal Task's images or a workset's), a thermometer button opens the Thermal Inspector. It isn't on maps of RGB
orthophotos only, but for one the Analyzer's **Open on WebODM's map** opened, with a workset mosaic laid on it:

- **Hover**: the temperature under the cursor, in the panel under **Pointer Info** and beside the pointer (unless
  **Temperature On Pointer** is cleared, which is kept with your preferences, for the Analyzer's pages too); outside the task's crop, outside the
  orthophoto and where it has no data it says so.
- **ΔT**, beside Hover: click a first spot, then a second, labelled D1, D2…. The panel gives each spot's temperature
  (its own pixel, as a pin reads it), **ΔT**, the second's less the first's (corrected with Manual Corrections), and
  the distance between them; the map shows a thin line between the spots, each labelled with its temperature and its own ΔT, that spot's less
  the other's ("D1: 22.10 °C, ΔT -2.10 °C" and "D1: 24.20 °C, ΔT +2.10 °C"). A ΔT
  is listed under Measurements, kept in your browser, saved like a region and exported in the CSV (with
  **first_spot** and **second_spot** columns). With an overlay swiped, a ΔT can span the divider: each spot is
  read from the layer showing where it was clicked, the list names both layers, each dot shows with its own layer
  and the line only while both dots show. Such a ΔT isn't saved; it stays in the panel until the page is left.
- **Pin**: a click pins the point, labelled with its temperature beside it ("P1: 22.30 °C", saved ones under their
  name), instead of WebODM's popup; it doesn't open the source frames (Hover does). Pins are listed under Measurements (click one to go to it), with their latitude, longitude and temperature
  in the CSV.
- **Regions and lines**: draw a rectangle or a circle (press and drag) or a polygon (click its corners; double-click
  or Enter finishes, Backspace removes the last corner, Esc cancels), labelled R1, R2…, or a line (click its points,
  finished the same way), labelled L1, L2…. The panel shows the statistics of the temperatures inside a region, or
  along a line (a strip 0.25 m either side of it): minimum, maximum, mean, median, standard deviation, 2nd and 98th
  percentiles, the number of pixels, the area or length, and a histogram; the hottest and coldest pixels are marked
  on the map. It also shows the **surroundings** (the mean of a ring around a region, from its outline out to its
  size, 1 to 3 m; of a band 1 m wide beside a line) and **ΔT**, the mean's difference with them; with the isotherm
  on, the share of the region's pixels in it. A line has its **profile** instead of the histogram: its temperatures
  every pixel along it, broken where there are none. Hovering the profile marks its
  point on the map (and on a workset mosaic names the frame it came from); a click there opens the frames that saw
  it. Pixels outside the task's crop or without data are left out; a region more than 4,096 pixels across is read at
  a reduced resolution, and the panel says so. Regions and lines are listed under Measurements (click one's row for its
  statistics, or its name to go to it too), with a row of statistics each in the CSV (and the hottest and coldest
  pixels' positions; a line's profile has its own CSV).
- **Measurements**: the pins, ΔTs, regions and lines in one list, in the order made, each with its tool's icon, and
  one set of buttons for all of them: Hide/Show, CSV (a row each, with a **shape** column) and Remove all. They are
  kept in your browser for the same tasks.
- **Saved measurements**: a pin's, region's or line's Save (for those who can change the project) names it, with an
  optional comment, and keeps it with what it measures: the task, or the workset of a mosaic. It is measured again on
  the server as it is saved, with the isotherm's limits and the correction then on, and leaves Measurements.
  Everyone who can view the project sees the saved measurements of the layers on the map, dashed in green, with their
  values as saved, who saved them and when; those who can change it rename them, change their comment and delete
  them. The list downloads as CSV and GeoJSON (a line's profile as its own CSV).
- **Manual Corrections**: **Emissivity** and **Reflected**, under the colour scale's temperatures, show what the
  topmost layer was measured with, greyed out; ticking **Manual Corrections** under them lets you change them, to correct the temperatures shown for
  another emissivity and reflected temperature than the photos were measured with, from what each layer records: an orthophoto's TIFFs (the values dji-thermal-cli wrote
  in them), a workset mosaic's settings or its frames. It is approximate (a broadband model of what the surface
  gives off; the air between the drone and the surface was already corrected for when the photos were measured, so
  measure them with the right **Distance to the target**), for comparing surfaces, not calibrated values. The readout, pins, regions, lines, the legend's marks
  and the isotherm's limits change, and the colour scale keeps the temperatures it shows, so the map's colours change
  with the correction (Auto stretches the scale over the corrected layer again). A layer that doesn't record its values (an orthophoto
  not made from the plugin's TIFFs) isn't corrected, and the panel says so. It's unticked on every visit; unticking
  it forgets the values and greys the fields out again.
- **Palette**: the thermal layer's palette, from the same list as the Analyzer's: DJI's palettes (drawn by the
  plugin) and WebODM's colour maps. It is your palette everywhere: the
  Analyzer's preference, saved when you choose one here or in WebODM's own layer panel, and the one the map opens
  in. WebODM's layer panel lists only its own colour maps; one it has that the Analyzer doesn't is drawn but not
  saved.
- **(Default)**, first in the Palette list (and in the 3D Inspector's): the view without the plugin's colours, on
  this page only (it is never saved as your palette). Each orthophoto is drawn as WebODM draws it (the colour map
  and range of WebODM's layer panel, no Image adjustments), the 3D model with its own textures and the point cloud in
  its own colours, and the photos that saw a spot show as the camera saved them (the picture in the frames window and
  in Preview frame, where the temperature under the pointer is still read). A photo's own picture comes from the
  task's workset; for a task not made from one you can view, the photo stays drawn from its temperatures and the
  window says so. A workset mosaic laid on the map keeps its palette (only the plugin draws it), and its frames show
  as the camera saved them. Choosing a palette again brings the colours back, with the range and Image settings you
  had.
- **Colour scale**: under Palette, the topmost thermal layer's palette over its range, the range in your unit (typed,
  narrowed or widened by a tenth with **◀** and **▶** between its fields, raised or lowered by a tenth of its width with **▲** and **▼**
  but never past the layer's hottest or coldest temperature, or **Auto** between them: its 2nd to 98th percentile) and the layer's own coldest and hottest temperatures. It is the range
  WebODM's layer panel sets, kept in step both ways (WebODM's panel shows a range set in the Inspector once the page
  is loaded again).
- **Image**: the mosaic viewer's controls for how the topmost thermal layer is drawn: Brightness and Contrast (moving
  and narrowing the range from Auto's), Gamma, Linear or Banded (with Manual Corrections, bands of corrected
  temperatures) and Sharpening,
  and Reset. The map follows them as they move, with the colour scale, the range and the isotherm: the thermal layers
  (the task's orthophoto, in any palette, and the mosaics laid on the map) are coloured in your browser from their
  temperatures, which the plugin sends once per tile, so nothing waits on the server. WebODM's layer keeps its opacity, swipe and layer panel. The frames window
  draws its pictures alike, once a slider is let go of. Each thermal layer keeps its own range and adjustments, for
  this visit only.
- **Legend**: a colour bar of the thermal layer's palette over its range (shared out as the Image section draws it),
  in your unit, at the map's top left: its ends say the range's lowest and highest temperatures, with round values
  between. When the image's own coldest or hottest temperature lies outside that range (narrowed in the colour scale
  or WebODM's layer panel), a line under the bar gives them. It follows the palette and range; the Analyzer's
  Preferences › Thermal Inspector › Legend on the map hides it. With several thermal tasks on the map, it is the topmost one's.
- **The panel's top stays in view**: its heading, the mode buttons, Pointer Info, Palette and
  the colour scale stay at the top while the sections below scroll under them.
- **Moving them**: drag the panel by its heading, or the legend by any part, to move it out of the way; both stay
  inside the map, and the frames window moves with the panel, until it's dragged by its own heading: then it stays
  where it's dropped. Closing the panel or the frames window, hiding the legend or reloading the page puts them back
  in their places.
- **Isotherm**: paints the temperatures above, below or between limits (typed in your unit) in a colour of six,
  over each thermal layer, hidden with it, within the task's crop; the legend marks the part painted. Kept in your
  browser for the same tasks; Off removes it.
- **Mosaic Overlays**: the mosaics of the Analyzer's worksets in the project's datasets (for those who can view the
  project; shown only when one has built mosaics), last in the panel, under Ortho Overlays: a dropdown ("Mosaic Overlays: 1 of 5 shown")
  opens their checklist, each tickbox laying one on the map above WebODM's layers, and the laid ones are listed below
  it with their controls: **Mosaic**, **Harmonized** or **Source
  frame**, in your palette over its own 2nd to 98th percentile, with its opacity, **Swipe** (the Inspector's own
  divider: the mosaic on one side, WebODM's layers on the other) and zoom to it. While swiped, a button beside Swipe
  chooses its side (**Right** or **Left**; **Below** or **Above**), and a small button turns the divider horizontal
  or vertical, as a right-click on its handle does; drag the handle to move it. WebODM's own Swipe (in its layer
  panel), another plugin's divider (TweakUI's Other Tasks) and the Inspector's take turns: turning one on turns the
  others off. Hover, pins, regions, the isotherm and the
  legend read the topmost thermal layer, a mosaic or an orthophoto. They are the plugin's layers, not entries of
  WebODM's layer panel (a plugin can't add those), and are laid again on each visit; the workset's **Open on
  WebODM's map** opens the project's map with its mosaic laid. Not on WebODM's public maps.
- **Ortho Overlays**: on a task's map, the orthophotos of the project's other finished tasks, thermal or RGB, in a
  dropdown of their own above Mosaic Overlays, laid and controlled as the mosaics are (opacity, **Swipe**, zoom to).
  A thermal one is read as its task's thermal layer (hover, pins, regions, ΔT, isotherm, scale, Image), its
  measurements saved on that task; an RGB one is drawn as WebODM draws it. The readings follow WebODM's divider:
  with an overlay swiped, the cursor reads the layer shown on its side, and each measurement (pins, regions, lines,
  ΔT, saved ones) is drawn only where the layer it was read on shows, ending at the divider (a swiped mosaic too,
  and a horizontal divider alike); a ΔT across the divider compares the two layers.
  A map without temperatures shows the
  Inspector's button when the project has another task's thermal orthophoto to lay.
- **Source frames**: a click in Hover (or a pin's name clicked in the panel) on a thermal
  orthophoto or a workset mosaic opens the window of the photos that saw that point beside the panel, one at a time
  with a crosshair on the point. On a thermal orthophoto they are the task's own photos, placed with the cameras ODM
  refined at the height of the task's surface model (so on the very pixel), as on the 3D view: each drawn in the
  orthophoto's palette and range, with its temperature there, the orthophoto's and what all the photos read, from the
  one closest to straight down; those the surface hides the point from are left out and counted; the photo shown is
  marked on the map by where it was taken from, with a line to the point; **Open this frame** (the frame page, in a
  new tab) when the task came from a workset, and **Preview frame** (the whole photo at its full size over the page,
  zoomed and dragged, with the temperature under the pointer, stepping through the photos without leaving the map). A task without a surface model (`dsm` off: the plugin turns it on for the tasks it starts) or ODM's cameras shows
  instead, when it was processed from a workset whose mosaics are built, the workset's frames placed from their GPS
  and gimbal (the point can be a little off). On a mosaic, the window is the mosaic viewer's, the mosaic's own frame
  first, its outline on the map. Elsewhere a click in Hover is still WebODM's (its popup).

Temperatures are read from the orthophoto or mosaic on the server (the plugin's own API, for those who can view the
task or project) and shown in your temperature unit (the °C / °F menu at the top of the page), the same setting as
the Analyzer's; anyone viewing a public map without logging in sees the administrator's default.

### In 3D

On WebODM's 3D view of a thermal task (a DJI Thermal Task's or a workset's, its model textured by ODM from the
temperature TIFFs), the plugin colours the textured model in your palette from the temperatures its textures hold,
as soon as the page opens (ODM's own model has them as grey). WebODM 4.1 and later stream the model in 255 shades of
grey: there the colours come in small steps, which the Inspector gives, while the temperatures read stay exact. A thermometer button beside **Share** opens the 3D
Thermal Inspector, with the 2D Inspector's tools that make sense on a model:

- **Hover** (a tap on a phone), **ΔT** (two spots, and the distance between them; each spot labelled with its
  temperature and its own ΔT) and **Pin**, read where the pointer meets the model. Pins and ΔTs are listed under Measurements, kept in your browser for the task, with
  Hide/Show, CSV (x, y, z in the task's projection) and Remove all. A click measures; a drag still moves the view.
- **Palette** (your palette, shared with the 2D map), **colour scale** (Auto: the model's 2nd to 98th percentile),
  **Image**, **Isotherm** (shared with the task's 2D map), **Legend** and **Manual Corrections**, as on the map.
- **The point cloud**: coloured too, each point the temperature of the model's nearest surface within 25 cm (99.5 %
  of a measured flight's points, most within millimetres); points farther keep ODM's grey and have no temperature.
  It's coloured in your browser, in a background thread, as Potree loads its parts.
- **Saved measurements**: the pins saved on the task's 2D map, shown on the model with their values as saved, read
  only.
- **Pins** show their temperature beside them ("P1: 22.30 °C"), saved ones too.
- **The photos that saw a spot**: a click in Hover (or a pin's name clicked) opens the task's
  photos that saw that spot beside the panel, placed with the cameras ODM refined, so the spot is on the right pixel,
  walls included. Photos the model hides the spot from are left out; the rest come most squarely facing the surface
  first, one at a time in your palette with a crosshair on the spot, with that photo's temperature there, the model's,
  and what all the photos read there. Its camera is marked in the view, and **Open this frame** opens the frame's page
  in the Analyzer when the task came from a workset; **Preview frame** shows the whole photo at its full size over
  the page, zoomed and dragged, with the temperature under the pointer. ODM doesn't keep which photo it coloured the model from, so none
  is singled out.

Not in 3D: regions and lines, and the overlays. ODM blends the photos separately for the model's
textures and for the orthophoto, so a spot can read about 0.5 °C differently in 3D (the median on a measured flight).
For a temperature to report, prefer the 2D map. See [Measuring on the 3D model](docs/quickstart-3d.md).

## The converted images

Each thermal R-JPEG becomes a single-band 32-bit float TIFF of its temperatures in degrees Celsius, measured with
the Measurement settings above. It keeps all of the photo's EXIF and DJI XMP metadata, with what ODM uses (GPS,
altitudes, capture time, camera and gimbal angles, RTK accuracy), and is marked as a thermal band (`Camera:BandName` =
`LWIR`), so ODM processes it as thermal. Its XMP also records how it was measured, as dji-thermal-cli's own
outputs do (namespace `urn:dji-thermal-cli:xmp:1.0`): `Distance`, `DistanceSource` (`rangefinder`, `embedded` or
`option`), `Emissivity`, `Humidity`, `ReflectedTemperatureC`, `AmbientTemperatureC` and `Software`. The photos
themselves are not kept.

## The default temperature unit

The **DJI Thermal** page, under **Administration** in WebODM's menu (for superusers), sets the temperature unit (°C
or °F) for users who haven't picked one in the °C / °F menu at the top of every page, and for anyone viewing a public
map without logging in: °C until it's set.

## DJI's own Thermal SDK

By default the temperatures come from dji-thermal-cli's built-in port of DJI's Thermal SDK v1.8, which gives the
same results as DJI's own SDK on DJI's sample images. If you prefer DJI's own library, it can compute every
photo's temperatures instead. **It is usually only needed for development purposes: it will reduce performance of
the DJI Thermal Analyzer when used in this WebODM environment.** The **DJI Thermal** page, under **Administration** in WebODM's menu (for
superusers only), shows which of the two is in use and changes it:

- **Upload** the [DJI Thermal SDK](https://www.dji.com/downloads/softwares/dji-thermal-sdk) zip as DJI's site gives
  it (version 1.8; another version is refused). The plugin keeps only the libraries for the server (Linux x64 in
  WebODM's Docker install, Windows x64 in its native Windows install), DJI's `License.txt` and one sample image per
  camera, and checks the SDK measures those samples before using it. DJI's license terms apply to the SDK; the
  plugin does not include it. DJI builds the SDK for x64 and x86 processors only: on an ARM server, such as WebODM
  in Docker on an Apple Silicon Mac, the page says so and the built-in port is used.
- **Update** replaces it with a newer zip, **Check** measures the samples again, **Remove** goes back to the
  built-in port. On native Windows, an SDK a job is measuring with stays as it is until the job is done, and the page
  says so.
- **Updating the plugin** removes an uploaded SDK (WebODM replaces the plugin's folder): upload it again. On native
  Windows, choose Remove before updating or deleting the plugin.
- **At deployment**, `DJI_THERMAL_SDK_DIR` on WebODM's webapp container can name a folder for the SDK (an
  unpacked SDK, or an empty folder the page's upload then fills; WebODM must be able to write to it for Update). It
  wins over an upload. If it names a folder without the SDK, photos fail with that reason rather than being
  measured by another SDK.

DJI's library runs in a process of its own, never in WebODM's: if it crashes on a photo, that photo fails with
the reason and the others go on. A converted image records which SDK measured it in its XMP `Software` tag.

## Cameras

Every camera dji-thermal-cli decodes: H20N, H20T, H30T, M2EA, M30T, M3T, M3TD, M4T and XT S. The M4T has been
checked on a real flight; the others on DJI's Thermal SDK sample images only.

## Developing

The plugin is meant to be changed: fork it or send a pull request. **[Developing the plugin](docs/developing.md)**
has the code's map (what each module and script does, how a request reaches WebODM's worker and back, where data
is kept), how to run WebODM 4.0.0 and 4.1.1 with the plugin mounted (`dev/webodm.sh`), the tests, and recipes for
the usual additions: a palette, a workset output, a measuring tool, a section in the Thermal Inspector's panel, an
API route and a page.

## Community

Questions, ideas or help with WebODM: [join the WebODM Community Discord](https://discord.gg/RxHPXCSMBS).

## Thanks

This plugin stands on the work of these projects and the people behind them:

- **[WebODM](https://github.com/WebODM/WebODM)** (AGPL-3.0), by Piero Toffanin and its contributors: the app this
  plugin lives in, its plugin system, its map and its processing. With it, **[ODX](https://github.com/WebODM/ODX)**
  and **[NodeODX](https://github.com/WebODM/NodeODX)** (AGPL-3.0; formerly OpenDroneMap's ODM and NodeODM), which turn
  the temperature images into orthophotos.
- **[DJI](https://www.dji.com/)**: the [Thermal SDK](https://www.dji.com/downloads/softwares/dji-thermal-sdk) (DJI's
  own license), its documentation of the R-JPEG format and its palettes, and its sample images, which the tests read
  from your machine (none is in this repository).
- **[dji-thermal-cli](https://github.com/WinuxNomacs/dji-thermal-cli)** (AGPL-3.0): every temperature, the
  conversions, the palettes and the mosaics.
- **[NumPy](https://numpy.org/)** (BSD-3-Clause), by the NumPy developers, and
  **[Pillow](https://python-pillow.github.io/)** (MIT-CMU), by Jeffrey A. Clark and its contributors: the arrays and
  the pictures.
- **[GDAL](https://gdal.org/)** (MIT), **[rasterio](https://rasterio.readthedocs.io/)** (BSD-3-Clause) and
  **[rio-tiler](https://github.com/cogeotiff/rio-tiler)** (BSD-3-Clause), as WebODM ships them: the shapes, the
  rasters and the map's tiles.
- **[Django](https://www.djangoproject.com/)** (BSD-3-Clause), **[Django REST framework](https://www.django-rest-framework.org/)**
  (BSD-3-Clause), **[django-guardian](https://github.com/django-guardian/django-guardian)** (BSD-2-Clause),
  **[Celery](https://docs.celeryq.dev/)** (BSD-3-Clause) and **[zipstream-ng](https://github.com/pR0Ps/zipstream-ng)**
  (LGPL-3.0): the pages, the API, the permissions, the background jobs and the downloads.
- **[Leaflet](https://leafletjs.com/)** (BSD-2-Clause) and **[React](https://react.dev/)** (MIT), as WebODM ships
  them: the maps and the task panel.
- For development: **[Jest](https://jestjs.io/)** (MIT), **[Babel](https://babeljs.io/)** (MIT),
  **[ESLint](https://eslint.org/)** (MIT), **[Playwright](https://playwright.dev/)** (Apache-2.0) and
  **[Ruff](https://docs.astral.sh/ruff/)** (MIT).

The plugin was developed with the help of [Claude](https://claude.ai/), by Anthropic.

## License

[AGPL-3.0](LICENSE).
