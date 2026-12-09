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

LICENSE and existing source copyright headers are unchanged. Distribute corresponding source for each binary build under GPL-3.0; recipients must have access even while this fork is private.
