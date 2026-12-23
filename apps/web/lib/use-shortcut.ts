import { useSyncExternalStore } from "react";

const neverChanges = () => () => {};
const readModifier = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl ");

// A shortcut as it is written on the reader's own keyboard.
export const useShortcut = (key: string) => useSyncExternalStore(neverChanges, readModifier, () => "⌘") + key;
