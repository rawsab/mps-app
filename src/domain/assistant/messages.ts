/** A turn as the chat keeps it. A `note` records what the coach did in the app (saved or skipped a proposal). */
export type ChatTurn = { role: 'user' | 'assistant'; content: string; note?: boolean };

/** Marks a message as coming from the app, so the model does not mistake it for something the coach typed or it said. */
export const APP_UPDATE_PREFIX = '[App update, not typed by the coach] ';

/** What goes to the function: a note becomes an app update from the user's side. */
export function toApiMessages(turns: ChatTurn[]): { role: 'user' | 'assistant'; content: string }[] {
  return turns.map((t) => (t.note ? { role: 'user', content: `${APP_UPDATE_PREFIX}${t.content}` } : { role: t.role, content: t.content }));
}
