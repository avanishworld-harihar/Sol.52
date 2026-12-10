"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Phone = Design Studio view-only (inspect + shadow time checks).
 * iPad / desktop keep full edit. Landscape phones still view-only via UA.
 */
function computeMobileViewOnly(): boolean {
  if (typeof window === "undefined") return false;

  // iPadOS often reports as Macintosh + touch — keep editable.
  const isIpad =
    /iPad/i.test(navigator.userAgent) ||
    ( /Macintosh/i.test(navigator.userAgent) && (navigator.maxTouchPoints ?? 0) > 1 );
  if (isIpad) return false;

  return (
    /iPhone|iPod|Windows Phone|webOS|BlackBerry|Android.*Mobile/i.test(
      navigator.userAgent
    )
  );
}

export function useDesignStudioMobileViewOnly(): boolean {
  return useSyncExternalStore(subscribe, computeMobileViewOnly, () => false);
}
