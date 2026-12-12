# SimpleShow notices

SimpleShow is a modified version of FreeShow (c) ChurchApps/Live Church Solutions, GPL-3.0. Modified by Rich Mayfield beginning December 2026.

Original source: https://github.com/ChurchApps/FreeShow

Modified source: https://github.com/noctividus/SimpleShow

## Window 1 changes

- Disabled update checks in both processes through a shared flag; disabled automatic download/install and pinned release feeds, build metadata and publishing to SimpleShow.
- Removed Google Analytics credentials and reporting behavior, Sentry initialization and its dependency tree, and the crash-reporting consent control. Local error logs remain available.
- Renamed application/package/build identities and visible primary UI to SimpleShow; updated About and README with source and GPL attribution.
- Removed upstream donation links, Azure signing configuration and WinGet publishing; restricted release jobs to the SimpleShow repository.
- Preserved data compatibility: userData remains appData/freeshow and content remains in Documents/FreeShow. Both apps share this data; back it up and avoid concurrent use. No single-instance lock exists in this checkout, so no distinct lock was added.
- Kept custom protocols, Firebase and functional integrations unchanged for later windows.
- TODO before public distribution: replace the FreeShow logo/icons. GPL does not grant trademark/logo rights. Existing artwork is unchanged.

## Window 2 changes

- Removed Planning Center, ChurchApps/B1, OnStage and AmazingLife connections, content/service synchronization, provider-linked project controls, and ChurchApps cloud sync/socket support.
- Removed provider-only popups, timer creation options, English labels, an unused encryption key, and the Polinrider scan workflow.
- Kept Canva, S3 and Google Drive sync, AI, Interactions, Calendar, and FreeShow attribution. Scripture and worship formats remain for later windows.
- Ignore legacy provider settings and tokens; disable unsupported saved cloud providers. Preserve show/project origin data and safe handling of existing live timers.

## Window 3 changes

- Removed worship-software song imports, CSV song import, associated logos, and SQLite/MDB/ProPresenter protobuf readers and schemas.
- Removed Lessons.church import/download IPC and special slide loading; existing imported shows use normal slide loading and retain saved content and references.
- Plain text import now preserves headings, brackets, chord-like lines and footer text literally; blank lines and the line-count setting split slides. Removed song-section/CCLI/chord detection and obsolete formatting controls. Text export no longer inserts chords.
- Removed direct mdb-reader, protobufjs, better-sqlite3 and @types/better-sqlite3 dependencies. Retained Word extraction and chord-transposer; protobuf remains transitively required by Firebase.
- Preserved FreeShow data paths, Show.ts fields, native show/project/template/overlay/stage formats and Bible import behavior (including the Bible-only portion of OpenSong). Legacy text-formatting settings are ignored.

## Window 4 changes

- Removed the Scripture drawer, Bible import/converters and Electron IPC, verse-of-the-day UI, Scripture reference UI, remote pages and stage items.
- Removed Scripture stores and persistence keys, dynamic values, and Scripture style/template overrides. The start_scripture, scripture_next and scripture_previous API actions and their MIDI/OSC entries were intentionally removed.
- Removed the unused server verse helper, Scripture slide-generation helper, default Scripture template category, stale UI code and unreferenced English labels. Existing saved categories, icons and text formatting remain readable.
- Ignore legacy scriptures/scriptureSettings and drawerTabsData.scripture settings, reset obsolete navigation to Shows, and ignore saved Scripture style overrides. Old shows with Scripture references use normal editing, layout and search controls; Show.ts data fields remain unchanged.
- Preserved the freeshow userData path, all user content (including the Bibles folder), Canva, S3/Google Drive cloud sync, general AI, Interactions, Calendar, neutral slide groups and FreeShow attribution.
- Deferred Scripture AI code/settings and the default Bible/scriptureSettings definitions to Window 5. No dependencies removed: json-bible is still used by the deferred AI code. Other languages are unchanged.

## Window 5 changes

- Removed Scripture AI detection, its tests/options, default Bibles and Scripture settings; preserved speech-to-text captions and generic LLM features.
- Removed chord editing/transposition, context menus, stage rendering/controls and chord-sheet PDF export; removed lyrics view/search and remote Lyrics/AddGroups/GroupsEdit pages. Neutral slide groups and generic remote pages remain.
- Removed song usage logging, its store/persistence/API and CCLI metadata controls; removed unused English labels and the chord-transposer/json-bible dependencies.
- Preserve Show.ts and legacy metadata, references, origins, chords, groups and live timer fields. Ignore obsolete settings and reset removed views/edit modes; keep legacy content, custom text styling and category icons readable. FreeShow userData path and attribution remain unchanged.
- Removed residual CCLI search/indexing, unused provider song/service types, obsolete toolbar icons and the lyrics help shortcut. Legacy metadata still resolves in saved dynamic text; unknown store value requests safely return null.
- Kept Canva, S3/Google Drive sync, AI, Firebase Interactions and Calendar. Other languages remain for a later window.

## Window 6 changes

- Kept Canva and its OAuth/content browser, simplified the provider base/registry, and removed unused provider discovery, licensing, playback pingbacks, protected media encryption/protocol and key helpers.
- Removed project placeholder creation, editing and replacement UI; old placeholders remain disabled entries and section items remain supported. Show.ts is unchanged; obsolete protected media references resolve as unavailable.
- Ignore legacy Scripture collections and Bible folders during cloud synchronization, preserving their cloud archive contents and ledger records without downloading, deleting or generating tombstones. Uploads also preserve retired cloud content and abort on failed cloud reads.
- Replaced obsolete sync test fixtures with shows/styles and added legacy sync regressions. Removed an unreferenced English placeholder label and obsolete media/stage fields; no dependencies removed.
- Preserved FreeShow userData paths, attribution, Canva, S3/Google Drive sync, general AI, Firebase Interactions, Calendar and neutral slide groups. Other languages remain for a later window.

## Window 7 changes

- Neutralized new category labels, default slide labels, starter templates, onboarding, tips and AI descriptions; removed worship starter videos and church/song-specific help entries. Slide-group UI now says Labels.
- Renamed remaining visible application, stream, recording, import-dialog and remote web text to SimpleShow. Preserved About credit, copyright headers, generic upstream help URLs, compatibility identifiers/protocols and FreeShow data/download paths.
- Removed four provably unused English keys and the matching keys from other locales using a temporary Node script; updated the remote fallback dictionary. Kept dynamic category/group translations for saved data; other translated wording remains unchanged.
- Preserved Show.ts, existing category/group IDs and user-defined groups; existing obsolete-setting/navigation guards remain in place. No dependencies removed.
- Logos/icons and code-signing/publisher settings remain unchanged and are deferred.

LICENSE and existing source copyright headers are unchanged. Distribute corresponding source for each binary build under GPL-3.0; recipients must have access even while this fork is private.

## Window 8 changes

- Removed the overlays drawer, editor, selector, output layer, live layer buttons, public overlay actions and timer list/creation UI. Overlay disk stores are neither opened nor saved; legacy overlay settings/navigation are ignored and cloud archives retain retired overlay data.
- Slide drags use reorder targets only; center-drop content behavior remains available for media. Existing show items, layout media references and Show.ts fields are unchanged.
- Expose one configurable counter/clock/event timer and at most one active timer. Keep the first legacy timer, preserve ignored timer records on disk, and accept pco_live data.
- STOPPED/RISK: retain the background/video engine, legacy layout media rendering, shared transition/scene cleanup and compatibility stores. The media-item renderer mutes video, so converting the main video path without live playback verification risks audio, controls, transitions and multi-output/NDI.
- Preserved freeshow userData, FreeShow attribution, Canva, cloud sync, general AI, Interactions, Calendar and slide labels. No dependencies removed.

## Window 9 changes

- Image drops create one contained, full-slide media item per file in drop order, with filename labels; center drops add image items to the existing slide. Explorer and drawer drops use the same insertion targets. Undo preserves the original slide/layout/media state.
- Removed slide templates: drawer, editor/selector/preview popups, show/slide/item application, actions, shortcuts, default presets, stores and persistence registration. New text uses a built-in text box style. Ignore old template references and reset obsolete template navigation; template files on disk and retired cloud archive entries remain untouched.
- New shows have no background media and default to black. New output styles, including the live preset, default to black. Existing show/output backgrounds remain supported by the unchanged background engine.
- Removed song-arrangement views, automatic group sorting, group navigation shortcuts and song-group color controls/default lists. Slides display in saved order; new text imports create a plain ordered list. Neutral labels remain, and legacy layouts/children expand in their saved order.
- STOPPED/RISK: video drops still use the background engine. MediaItem remains muted because VideoPlayer owns audio; media-item video audio routing and live output/stage/audio behavior could not be verified without launching Electron. Keep shared legacy inline text-style markers (disableTemplate) and legacy child-layout decoding to preserve saved content; neither applies templates or sorts by label.
- Preserved Show.ts fields, freeshow userData, About credit, FreeShow attribution, Canva, S3/Google Drive sync, generic AI, Interactions and Calendar. Project schedule presets and emitter message templates are separate from removed slide templates and remain. Removed unreferenced English labels only; other locales and dependencies are unchanged.
