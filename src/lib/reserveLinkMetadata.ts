import type { Metadata } from "next";
import { raidTypeName } from "@/lib/raidsCatalog";

type RaidLike = {
  raid: string;
  name: string;
  title: string | null;
  date: string;
  time: string | null;
  locked: boolean | null;
};

// Raid times are free text, often typed like "0830pm-1100pm EST".
export function readableRaidTime(time: string): string {
  return time.replace(/\b(\d{1,2})(\d{2})\s*([ap]m)/gi, (_, hour, minute, half) =>
    `${Number(hour)}:${minute}${half.toLowerCase()}`
  );
}

// The card Discord and other chat apps show for a /r/[token] link. It's
// visible without signing in, so it must not name players or their reserves.
export function reserveLinkMetadata(raid: RaidLike): Metadata {
  const instance = raid.raid.split("+").map((part) => raidTypeName(part.trim())).join(" + ");
  const title = `Soft Reserves: ${raid.title || raid.name || instance}`;
  const date = new Date(raid.date + "T00:00:00").toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const when = raid.time && raid.time !== "-" ? `${date}, ${readableRaidTime(raid.time)}` : date;
  const description = `${instance}\n${when}\n${
    raid.locked ? "This raid is locked." : "Sign in with Discord to view or pick your reserve."
  }`;
  // Same icon the bot puts on the raid's sign-up embed (functions/embed.js).
  const icon = encodeURIComponent(raid.raid.toLowerCase().replace(/\s/g, ""));

  return {
    metadataBase: new URL("https://goodbot.me"),
    title,
    description,
    robots: { index: false },
    openGraph: {
      siteName: "GoodBot",
      type: "website",
      title,
      description,
      images: [{ url: `/images/icons/${icon}.png`, width: 200, height: 200 }],
    },
    // "summary" keeps the icon as a small thumbnail instead of a wide banner.
    twitter: { card: "summary" },
  };
}
