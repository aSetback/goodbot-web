// Raids made with the bot's /raidlink exist only as a /r/[token] page. Their
// channelID column can't be null, so it holds this -- the same value as
// functions/reserveLink.js in the bot repo.
export const NO_CHANNEL = "0";

export function hasRaidChannel(raid: { channelID: string }): boolean {
  return String(raid.channelID) !== NO_CHANNEL;
}
