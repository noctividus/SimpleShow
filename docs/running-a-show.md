# Running a show

## Shows and projects

- A **show** is a set of slides, for example the photos for one speaker or one part of a program.
- A **project** is a list of shows in the order you will run them, for example a whole evening's program. Projects can be divided with **sections**.

Use the project list on the left side of the **Show** page to create, rename, and open projects and shows. Click a show to open it in the slide area.

## Add images and videos

Drag image or video files from File Explorer (or Finder) onto the slide area of the open show. You can drop several files at once.

- Each file becomes its own slide.
- The image or video is a **full-slide media item**: fitted to the screen and centered on black, so nothing is cropped.
- The slide's label is the file name (without the extension), which makes slides easy to find.
- Videos play once, with sound, when their slide is shown.

Supported files include common image types (JPG, PNG, GIF, BMP, SVG, WebP, TIFF, AVIF, HEIC). HEIC photos are converted to a JPEG copy saved next to the original, and the slide uses that copy and video types (MP4, WebM, MOV, M4V, AVI, MKV, WMV, and others). If a video does not play, convert it to MP4 (H.264 video with AAC audio).

You can also have a script or bot add files for you. See [API](api.md).

## Import a PowerPoint or PDF presentation

If a talk already exists as a PowerPoint or PDF file, use **File > Import** (Ctrl+I):

- **PDF**: each page is added to your project as an image slide.
- **PowerPoint**: SimpleShow converts the presentation to PDF first, which needs LibreOffice or PowerPoint installed, and then adds each page as an image slide. There is also an online conversion option.

After importing, the pages behave like any other image slides, so you can reorder them by dragging.
## Reorder slides

Drag a slide to a new position in the slide area. Dragging only changes the order; dropping one slide onto another does not merge them.

## Add YouTube or Vimeo slides

Drag a YouTube or Vimeo link from your web browser onto the slide area. The clip becomes a regular slide, labeled with the video's title, and plays like a normal video when the slide is shown. The computer needs an internet connection to play online clips.

## Video in and out points

To play only part of a video:

1. Select the video slide and open the **Edit** page (top bar).
2. Click the video so it is selected. The **in and out point** controls appear in the edit tools.
3. Set the start (**in**) and end (**out**) of the part you want:
   - **Drag** the in or out handle. The preview scrubs live, so you see the exact frame you are choosing.
   - **Scroll** over a handle or a time box to nudge it (hold **Shift** for 5-second steps, **Ctrl** for 0.1-second steps).
   - **Type** a time in the in or out box, as `m:ss` or seconds.
4. Click **Reset** to go back to playing the whole video.

In and out points work for local videos and for YouTube and Vimeo clips.

## Playback volume

The playback controls under the preview include a **volume** slider. It sets the volume of the video or sound that is playing, including YouTube and Vimeo clips. Media audio goes straight to the computer's default audio output.

## Clock, show timer, and messages

The bottom of the right panel holds three simple controls:

- **Clock**: the current time.
- **Show timer**: a single timer for the program. Use play/pause, stop (reset), and the edit button to set it up, for example as a countdown to the end of a talk.
- **Message box**: type a short message in **Type message**, then click **Stage** to show it on the stage display or **Main output** to show it on the main screen. Click the same button again to hide it, or click **Clear**. Press **Enter** in the box to show the message on the main output, and **Escape** to clear it.

See [Stage display](stage-display.md) for more on messages.
