// The right-side preview controls used to switch to a timer panel (TimerControls) when the
// global show timer started. That timer already has its dedicated "Show Timer" card at the
// bottom of the right bar, so the preview area only shows the timer panel for slide
// "next slide" timers (transitions) and overlay timers, never for the global show timer.

export function outputHasSlideTransition(outputs: Record<string, any> | null | undefined, outputIds: string[]): boolean {
    return (outputIds || []).some((id) => {
        const transition = outputs?.[id]?.out?.transition
        return !!transition
    })
}

export function outputsHaveOverlayTimer(overlayTimers: Record<string, any> | null | undefined, outputIds: string[]): boolean {
    const timers = Object.values(overlayTimers || {}) as any[]
    return (outputIds || []).some((outputId) => timers.some((a) => a?.outputId === outputId))
}

// Whether the preview controls area should offer/show the "next timer" panel.
// A running global show timer is intentionally ignored here.
export function shouldShowPreviewNextTimer(outputs: Record<string, any> | null | undefined, overlayTimers: Record<string, any> | null | undefined, outputIds: string[]): boolean {
    return outputHasSlideTransition(outputs, outputIds) || outputsHaveOverlayTimer(overlayTimers, outputIds)
}
