# Getting started

## Install and open SimpleShow

1. Download the latest Windows installer or portable build from the [SimpleShow releases page](https://github.com/noctividus/SimpleShow/releases), or [build it from source](building-and-updates.md).
2. Run the installer, or unzip the portable build and start `SimpleShow.exe`.
3. On first launch SimpleShow opens on the **Show** page, with your projects and shows on the left, the slides of the selected show in the middle, and the output preview on the right.

## Shared data folder with FreeShow

SimpleShow keeps using FreeShow's data folders so existing settings and shows stay available:

- Settings: `%APPDATA%\freeshow` (Windows) or the matching FreeShow application-data folder on other systems.
- Shows, projects, and media: `Documents\FreeShow`.

Because the folders are shared:

- **Back up** both folders before switching between FreeShow and SimpleShow.
- **Do not run FreeShow and SimpleShow at the same time.** They would write to the same files.

Images and videos added through the API from web links are saved in `Documents\FreeShow\Media\API Downloads`.

## Set up the main output and stage display

1. Connect the projector or main screen, and the stage monitor if you use one. Set the computer to **Extend** these displays (Windows: Settings > System > Display), not Duplicate.
2. Open **Settings** (gear icon in the top bar) and go to the **Outputs** tab.
3. Select the main output (**Primary**) and choose which screen it should appear on under **Output screen**.
4. If you have a stage monitor, add or enable a stage output and choose its screen. See [Stage display](stage-display.md).
5. Close Settings. Click a slide to show it on the output. Use the output controls near the preview to turn the output on or off, or to clear it.

## Two-minute walkthrough for volunteers

1. Open SimpleShow.
2. Pick the show for today's program in the project list on the left, or create a new show.
3. Drag your images and videos from a folder on the computer straight onto the slide area. Each file becomes its own slide, labeled with its file name.
4. Drag slides left or right to put them in the right order.
5. Click the first slide. It appears on the main screen.
6. Press the **Right arrow** or **Space** to go to the next slide, and the **Left arrow** to go back. You can also click any slide to jump to it.
7. To black out the screen between items, use the clear button by the preview.
8. If someone on stage needs a cue, type it in the **Type message** box at the bottom right and click **Stage**.

That's all most programs need. For video cueing, timers, and messages, see [Running a show](running-a-show.md).
