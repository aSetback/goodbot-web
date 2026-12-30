import Link from "next/link";
import { Breadcrumbs } from "@/app/raids/Breadcrumbs";
import type { GuildSetupAccess } from "@/lib/requireGuildSetupAccess";

const TABS = [
  { key: "officers", label: "Officers" },
  { key: "keys", label: "Keys" },
  { key: "groupings", label: "Preferred groupings" },
  { key: "rules", label: "Raid rules" },
] as const;

export function GuildSetupShell({
  guild,
  isAdmin,
  active,
  children,
}: {
  guild: GuildSetupAccess["guild"];
  isAdmin: boolean;
  active: (typeof TABS)[number]["key"];
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-12">
      <div>
        <Breadcrumbs
          items={[{ label: guild.name, href: isAdmin ? `/dashboard/${guild.id}` : undefined }, { label: "Guild setup" }]}
        />
        <h1 className="mt-1 text-2xl font-semibold text-black dark:text-zinc-50">Guild setup</h1>
        <p className="text-sm text-zinc-500">Shared by every raid in this server.</p>
      </div>
      <div className="flex gap-6 border-b border-zinc-200 dark:border-zinc-800">
        {TABS.map((tab) => (
          <Link
            key={tab.key}
            href={`/guild/${guild.id}/${tab.key}`}
            className={
              tab.key === active
                ? "border-b-2 border-amber-600 pb-2 text-sm font-medium text-amber-600"
                : "border-b-2 border-transparent pb-2 text-sm font-medium text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
            }
          >
            {tab.label}
          </Link>
        ))}
      </div>
      {children}
    </div>
  );
}
