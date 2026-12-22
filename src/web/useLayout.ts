/** Layout state kept in localStorage. */
import { useEffect, useReducer } from "react";
import { layoutReducer, parseLayout } from "./layout";

const STORAGE_KEY = "videoEditor.layout";

export function useLayout() {
  const [layout, dispatch] = useReducer(layoutReducer, null, () => parseLayout(readStorage(STORAGE_KEY)));
  useEffect(() => writeStorage(STORAGE_KEY, JSON.stringify(layout)), [layout]);
  return [layout, dispatch] as const;
}

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be full or blocked; the setting then lasts only for this page.
  }
}
