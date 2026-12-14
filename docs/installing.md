# Installing

The plugin needs WebODM 4.0.0 or later, installed any of the ways WebODM is (for 3.x, see [WebODM 3.x](#webodm-3x)):

- **Docker**, on Linux, Windows or macOS. WebODM's macOS installer is a manager for Docker, so it's the same.
- **WebODM's native Windows installer**.

Both have been checked end to end: Docker on Linux, and the native installer on Windows.

## From WebODM's plugin list

Once the plugin is in WebODM's plugin directory: **Administration > Plugins**, find **DJI Thermal Analyzer** and
install it, then restart WebODM.

## From a release

1. Download `dji-thermal-X.Y.Z.zip` from the
   [releases](https://github.com/WinuxNomacs/webodm-dji-thermal/releases). Its sha256 is given there.
2. In WebODM: **Administration > Plugins > Load Plugin (.zip)**, and choose the zip.
3. Restart WebODM. Until then only some of its web processes know the plugin, and its pages may answer "not found".

The zip includes the plugin's built scripts, so WebODM needs no build tools of its own (the native Windows install
has none).

## Updating or reinstalling

1. Wait for the plugin's jobs to finish: one started between the update and the restart fails, and has to be started
   again.
2. **From WebODM's plugin list**, in **Administration > Plugins**, update **DJI Thermal Analyzer**. **With a zip**,
   delete the plugin there first (its bin icon), then load the new zip: WebODM refuses one while the plugin is there.
3. Restart WebODM: until then it runs the version it started with.

The plugin's whole folder is replaced. Your tasks, datasets and worksets aren't in it, but
[DJI's own Thermal SDK](dji-sdk.md), if you uploaded it, is: upload it again afterwards.

On WebODM's native Windows install, Windows doesn't let a folder be moved or deleted while DJI's SDK runs from it. If
you uploaded the SDK, then before updating or deleting the plugin, wait for its jobs to finish and choose **Remove** on
the DJI Thermal page. From version 1.5.0 or earlier, restart WebODM instead, and update before using the plugin.

## What it installs

WebODM installs the plugin's requirements in the plugin's own folder: dji-thermal-cli, with numpy and Pillow at
WebODM's own versions. This needs an internet connection the first time.

The plugin calls no outside service: photos are converted, analyzed and mosaicked on your WebODM server. The maps'
base layers are WebODM's own, loaded by your browser as on WebODM's other maps.

## WebODM 3.x

Version 1.5.0 is the last that runs on WebODM 3.3.2. On WebODM 3.x:

- Keep 1.5.0 if you have it: a later version isn't loaded, and WebODM's plugin list shows "Requires WebODM 4.0.0".
- To install it, download `dji-thermal-1.5.0.zip` from
  [its release](https://github.com/WinuxNomacs/webodm-dji-thermal/releases/tag/v1.5.0) and load it as above.
- If you loaded a later version, WebODM says it was installed but doesn't load it: it's missing from the plugins, and
  1.5.0's zip is refused ("A plugin with the name dji-thermal already exist"). Delete the plugin's folder,
  `plugins/dji-thermal` in WebODM's media folder, then load 1.5.0's zip. Your tasks, datasets and worksets aren't in
  that folder; DJI's own Thermal SDK, if you uploaded it, is, so upload it again. With WebODM's Docker install:

  ```bash
  docker exec webapp rm -rf /webodm/app/media/plugins/dji-thermal
  ```

When you upgrade WebODM to 4.x, the plugin installs its packages again for WebODM's new Python by itself. Then update
the plugin.

## Notes by system

- **ARM servers** (such as Docker on an Apple Silicon Mac): everything works with the built-in port of DJI's SDK.
  [DJI's own Thermal SDK](dji-sdk.md) is built for x64 and x86 processors only, so it can't be used there.
