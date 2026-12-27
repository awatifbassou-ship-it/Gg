/** A fresh Realtime topic per subscription, so a remount never reuses a channel that is closing.
 *  (crypto.randomUUID is not used: it is missing on plain-HTTP origins.) */
export const channelName = (base: string) => `${base}-${Math.random().toString(36).slice(2, 10)}`;
