import { track } from './events';

const completed = new Set<string>();
const navigated = new Set<string>();

function normalizedActionId(value: string | string[] | undefined): string | null {
  const id = Array.isArray(value) ? value[0] : value;
  return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

export function markChatActionNavigation(
  actionIdValue: string | string[] | undefined,
  actionType: string | string[] | undefined,
  targetScreen: string,
): void {
  const id = normalizedActionId(actionIdValue);
  const type = Array.isArray(actionType) ? actionType[0] : actionType;
  if (id === null || navigated.has(id)) return;
  navigated.add(id);
  track('chat_action_navigation_success', {
    action_id: id,
    action_type: typeof type === 'string' ? type : 'unknown',
    target_screen: targetScreen,
  });
}

export function completeChatAction(
  actionId: string | string[] | undefined,
  actionType: string | string[] | undefined,
  targetScreen: string,
  extra: Record<string, string | number | boolean | null> = {},
): void {
  const id = normalizedActionId(actionId);
  const type = Array.isArray(actionType) ? actionType[0] : actionType;
  if (id === null || completed.has(id)) return;
  markChatActionNavigation(id, type, targetScreen);
  completed.add(id);
  track('chat_action_completed', {
    action_id: id,
    action_type: typeof type === 'string' ? type : 'unknown',
    target_screen: targetScreen,
    success: true,
    ...extra,
  });
}
