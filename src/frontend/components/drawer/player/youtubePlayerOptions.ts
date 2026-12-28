// YouTube IFrame player parameters for every SimpleShow YouTube embed
// (output windows, previews, mirrors and the slide editor scrub preview).
// https://developers.google.com/youtube/player_parameters
//
// YouTube's own controls are never shown: SimpleShow's media controls in the
// right bar drive play/pause/seek/volume/mute. Previously controls were only
// hidden when the "hide cursor in output" setting was on, so otherwise the
// YouTube controls showed at start and on hover before fading out.
//
// cc_load_policy: 0 asks YouTube not to show captions by default. Captions are
// off by default and can be turned on with the "Subtitles" button in the
// right-bar media controls (see helpers/subtitleToggle.ts).
export type YouTubePlayerVars = {
    autoplay: 1
    loop: boolean
    controls: 0
    cc_load_policy: 0
    disablekb: 1
    fs: 0
    iv_load_policy: 3
    rel: 0
    playsinline: 1
}

export function youtubePlayerVars(loop: boolean = false): YouTubePlayerVars {
    return {
        autoplay: 1,
        loop: !!loop,
        controls: 0,
        cc_load_policy: 0,
        disablekb: 1,
        fs: 0,
        iv_load_policy: 3,
        rel: 0,
        playsinline: 1
    }
}

export function youtubePlayerOptions(loop: boolean = false): { playerVars: YouTubePlayerVars } {
    return { playerVars: youtubePlayerVars(loop) }
}
