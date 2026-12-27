// Next.js hides a thrown server-action error's message in production (the
// page only sees "Minified React error"), so actions a page calls return
// { error } instead.
export type ActionResult = { error?: string };

export async function attempt(action: () => Promise<void>): Promise<ActionResult> {
  try {
    await action();
    return {};
  } catch (err) {
    console.error("Action failed", err);
    const message = err instanceof Error ? err.message : String(err);
    return { error: message.replace(/^Bot internal API error \d+ on [^:]+: /, "Discord said: ") };
  }
}
