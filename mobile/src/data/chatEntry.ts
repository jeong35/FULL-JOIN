export type ChatEntrySource = 'chat_button' | 'chat_hint' | 'comparison' | 'direct';

let pendingSource: ChatEntrySource | null = null;

export function setPendingChatEntrySource(source: ChatEntrySource): void {
  pendingSource = source;
}

export function consumePendingChatEntrySource(): ChatEntrySource | null {
  const source = pendingSource;
  pendingSource = null;
  return source;
}
