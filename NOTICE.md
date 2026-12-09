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

LICENSE and existing source copyright headers are unchanged. Distribute corresponding source for each binary build under GPL-3.0; recipients must have access even while this fork is private.
