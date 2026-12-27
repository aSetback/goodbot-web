import { redirect } from "next/navigation";

export default async function GuildSetupPage({ params }: { params: Promise<{ serverID: string }> }) {
  redirect(`/guild/${(await params).serverID}/officers`);
}
