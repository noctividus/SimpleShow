# SimpleShow API

SimpleShow includes the external API inherited from FreeShow. Scripts, bots, Stream Deck / Bitfocus Companion buttons, and other tools can use it to control playback and to add images and videos to shows.

## Turn on the API

The API is **off by default**.

1. Open **Settings** and go to the **Connection** tab.
2. Click **API** and create one or more labeled **API keys** (for example: `n8n`, `Stream Deck`, `Automation`).
3. Turn on the **API** toggle. Every request must include a valid API key.

## Transports and ports

| Transport | Default port | How to send |
| --- | --- | --- |
| WebSocket (Socket.IO) | 5505 | Emit a `data` event with a JSON object. Replies arrive as `data` events. |
| OSC (UDP) | 5505 | Send to address `/freeshow/<action>`, optionally with a JSON string argument. |
| REST (HTTP) | 5506 | `POST http://<host>:5506/` with a JSON body, or `GET` with `?action=<action>&data=<json>`. |

Every request is a JSON object with an `action` field and any parameters for that action, for example:

```json
{ "action": "next_slide" }
```

Most actions reply with **204 No Content**. Actions whose name starts with `get_`, and `add_media_slides`, reply with JSON.

If the API port is changed in Settings, REST uses that port plus 1.

## Authentication

An **API key is required** for all REST, WebSocket, and OSC requests. If no API keys have been created yet, all requests are rejected with `401 Unauthorized`.

Create and revoke labeled API keys anytime in **Settings → Connection → API** (changes take effect immediately without restarting SimpleShow).

Send your API key in any of these ways:

- **REST (recommended):** HTTP header `Authorization: Bearer <api-key>` or `X-API-Key: <api-key>`
- **REST (alternative):** query parameter `?api_key=<api-key>` or JSON body field `"apiKey": "<api-key>"`
- **WebSocket (Socket.IO):** handshake `auth: { apiKey: "<api-key>" }`, `Authorization: Bearer <api-key>`, `X-API-Key: <api-key>`, or query `?api_key=<api-key>`
- **OSC (UDP):** include `"apiKey": "<api-key>"` in the JSON argument

Requests with a missing, invalid, or revoked API key receive `401 Unauthorized`.

## Common actions

| Action | What it does | Parameters |
| --- | --- | --- |
| `next_slide` / `previous_slide` | Move to the next or previous slide | |
| `index_select_slide` | Show a slide by number (starting at 1) | `index` |
| `start_show` | Start the selected show | |
| `id_select_show` / `name_select_show` | Select a show | `id` / `name` |
| `next_project_item` / `previous_project_item` | Move through the project | |
| `clear_all` | Clear the output | |
| `clear_slide` | Clear the slide from the output | |
| `toggle_playing_media` | Pause or resume the playing video | |
| `video_seekto` | Seek the playing video | seconds |
| `play_media` | Play a local media file on the output | `path` |
| `create_show` | Create a show | `name` |
| `create_project` | Create a project | `name` |
| `add_to_project` | Add an item to a project | |
| `get_shows` / `get_projects` | List shows or projects | |
| `get_output` | Read what is on the output | |

Index parameters in the API start at **1**.

Example with curl (PowerShell: use `curl.exe`):

```bash
curl -X POST http://localhost:5506/ -H "Authorization: Bearer ss_your_api_key" -H "Content-Type: application/json" -d '{"action":"next_slide"}'
```

## add_media_slides

Adds image or video files as slides in a show, exactly like dragging the files into the show: each file becomes its own slide with the media fitted full-slide on black and labeled with its file name.

### Request fields

| Field | Description |
| --- | --- |
| `paths` | List of files to add, in order. Each entry is a local file path, a `file://` URL, or an `http(s)` URL. A newline-separated string also works. `images` or `files` can be used instead of `paths`. |
| `showId` | Target show by ID. |
| `showName` | Target show by name (exact match first, then case-insensitive). |
| `createShow` | `true` to create a new show instead. Name it with `showName` (or `name`). |
| `projectId` / `projectName` | Add the show to this project (a new show, or an existing show not already in it). |
| `section` | For a **new** show placed in a project: the project section to put it in, created at the end of the project if it does not exist. Otherwise: the slide label (section) inside the show to add the slides after. |
| `group` | The slide label (section) inside the show to add the slides after. Takes priority over `section` for slide placement. |
| `insertIndex` | Position in the show, starting at 0. Overrides section placement. |
| `index` | Position in the show, starting at 1. Overrides section placement. |

If no show is given, the slides go into the show that is currently open.

A **slide section** starts at the slide with that label and runs through the following unlabeled slides. New slides are added at the end of that section. If no slide has that label yet, the new slides are added at the end of the show and the first one gets that label, so they form the new section.

Supported image types: jpg, jpeg, png, gif, bmp, svg, webp, tiff, tif, jfif, avif, heic. HEIC images are converted to JPEG when added: the JPEG is saved next to the original (same name, `.jpg`), or in `Media\Converted` if that folder cannot be written to, and the slide uses the JPEG. If conversion fails, the original file is kept and an error is logged.
Supported video types: mp4, webm, ogv, mov, m4v, 3gp, 3g2, avi, mkv, flv, mpeg, mpg, wmv.

### Web links and Google Drive

Entries that are `http(s)` URLs are downloaded by SimpleShow into `Documents\FreeShow\Media\API Downloads` and then added as slides. Google Drive share links such as `https://drive.google.com/file/d/<id>/view` are turned into direct download links. The file must be shared so anyone with the link can view it; links that need sign-in are reported in `failed`. Downloads are limited to 500 MB per file and 2 minutes each.

A typical bot flow: download images from Google Drive to the SimpleShow computer, then call `add_media_slides` with those local paths. Or pass the Drive share links directly.

### Response

```json
{
  "ok": true,
  "showId": "a1b2c3",
  "showName": "Friday Program",
  "created": false,
  "addedCount": 2,
  "slideIds": ["x9y8z", "q7w6e"],
  "failed": [],
  "insertIndex": 7,
  "section": "Photos"
}
```

- `ok`: `true` if slides were added, or if nothing failed.
- `created`: `true` if a new show was created.
- `addedCount` and `slideIds`: the slides that were added.
- `failed`: entries that were skipped, each with `path` and `error` (for example `File not found`, `Unsupported file type .txt`, or a download error).
- `insertIndex`: where the slides were placed in the show, starting at 0.
- `section`: the slide section used, if any.
- `projectId` and `projectIndex`: included when a project was given.
- `error`: included when `ok` is `false`, for example show not found, show locked, project not found, or no paths given.

### Examples

Add local images to the end of a show:

```json
{
  "action": "add_media_slides",
  "showName": "Friday Program",
  "paths": [
    "C:\Users\YourName\Downloads\a.jpg",
    "C:\Users\YourName\Downloads\b.png"
  ]
}
```

```bash
curl -X POST http://localhost:5506/ -H "Content-Type: application/json" -d '{"action":"add_media_slides","showName":"Friday Program","paths":["C:\\Users\\YourName\\Downloads\\a.jpg","C:\\Users\\YourName\\Downloads\\b.png"]}'
```

Add images to the end of the "Photos" section of a show:

```json
{
  "action": "add_media_slides",
  "showName": "Friday Program",
  "section": "Photos",
  "paths": ["C:\Users\YourName\Downloads\c.jpg"]
}
```

Create a new show from Google Drive links and put it in a project section:

```json
{
  "action": "add_media_slides",
  "createShow": true,
  "showName": "Speaker Photos",
  "projectName": "Friday Program",
  "section": "Speakers",
  "paths": [
    "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing",
    "https://example.com/images/logo.png"
  ]
}
```

Insert at the start of a show:

```json
{
  "action": "add_media_slides",
  "showId": "a1b2c3",
  "insertIndex": 0,
  "paths": ["C:\Users\YourName\Downloads\welcome.jpg"]
}
```

PowerShell example:

```powershell
$body = @{
  action   = "add_media_slides"
  showName = "Friday Program"
  section  = "Photos"
  paths    = @("C:\Users\YourName\Downloads\a.jpg", "C:\Users\YourName\Downloads\b.png")
} | ConvertTo-Json
Invoke-RestMethod -Uri "http://localhost:5506/" -Method Post -ContentType "application/json" -Body $body
```

If a password is set, add `-Headers @{ Authorization = "Bearer <password>" }`.
