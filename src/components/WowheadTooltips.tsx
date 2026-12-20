"use client";

import Script from "next/script";

declare global {
  interface Window {
    $WowheadPower?: { refreshLinks?: () => void };
    whTooltips?: { colorLinks?: boolean; iconizeLinks?: boolean; renameLinks?: boolean };
  }
}

// power.js reads this global when it loads; setting it as this module is
// evaluated on the client guarantees it's there before the afterInteractive script.
if (typeof window !== "undefined") {
  window.whTooltips = { colorLinks: true, iconizeLinks: true, renameLinks: false };
}

// Loads Wowhead's tooltip widget: any wowhead.com item link on the page gets a
// hover card, plus Wowhead's quality colour and icon.
export function WowheadTooltips() {
  return <Script src="https://wow.zamimg.com/widgets/power.js" strategy="afterInteractive" />;
}

// Re-scan for links added after the widget loaded (sorting, opening a dropdown).
export function refreshWowheadLinks() {
  window.$WowheadPower?.refreshLinks?.();
}
