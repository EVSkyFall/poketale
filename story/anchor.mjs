export const ANCHOR_EARLIER = 3;

export function anchorAtEnd(messages) {
  const index = messages.length - 1;
  const earlier = messages.slice(Math.max(0, index - ANCHOR_EARLIER), Math.max(0, index)).map(m => m?.chatId).filter(isChatId).reverse();
  return { chatId: messages[index]?.chatId ?? null, index, ...(earlier.length ? { earlier } : {}) };
}
const isChatId = id => id !== null && id !== undefined;

export function importPlace(messages, record) {
  const { chatId, index, earlier } = record.at ?? {};
  const where = id => (isChatId(id) ? messages.findIndex(m => m?.chatId === id) : -1);
  const found = where(chatId);
  if (found >= 0) return found;
  for (const id of Array.isArray(earlier) ? earlier : []) {
    const place = where(id);
    if (place >= 0) return place;
  }
  return Math.max(-1, Math.min(Number.isInteger(index) ? index : -1, messages.length - 1));
}
