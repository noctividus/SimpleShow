import { activeProfile, showChangeProfileMenu } from "../stores"

export function getAccess(_id: string): { [key: string]: any } {
    return {}
}

export function openProfileByName(_profileName: string) {
    activeProfile.set("")
}

export function autoOpenLastUsedProfile() {
    activeProfile.set("")
    showChangeProfileMenu.set(false)
}

// doesn't need to be secure
export function encodePassword(password: string) {
    return encrypt(password)
}
export function checkPassword(password: string, encoded: string) {
    if (!password || !encoded) return false
    return encoded === encrypt(password)
}
const k = "bw46feskw4"
const encrypt = (text: string) => Array.from(text, (char: string, i) => ("0" + (char.charCodeAt(0) ^ k.charCodeAt(i % k.length)).toString(16)).slice(-2)).join("")

export function isGroupHidden(_groupId: string): boolean {
    return false
}
