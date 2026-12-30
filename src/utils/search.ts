/** "MR-061  W1" -> "mr-061 w1" (lowercase, single space) */
export const normKey = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** Dash / space / dot ignore: "MR-061" -> "mr061" */
export const looseKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

export const queryTokens = (query: string) => normKey(query).split(' ').filter(Boolean);

/** Ek token kisi bhi field me mila? (dash/space ignore karke bhi) */
export function tokenHits(fields: string[], token: string): boolean {
  const l = looseKey(token);
  if (!l && !token) return false;
  const norm = fields.map(normKey);
  const loose = fields.map(looseKey);
  return norm.some(f => f.includes(token)) || (l.length >= 2 && loose.some(f => f.includes(l)));
}

/**
 * Query ke saare tokens kam se kam ek-ek field me milne chahiye.
 * "mr-061 w1" -> MR-061 batch + W1-D9 godown dono match; "mr061" bhi MR-061 pakadta hai.
 */
export function hitTokens(fields: string[], query: string): boolean {
  const tokens = queryTokens(query);
  return tokens.length > 0 && tokens.every(tok => tokenHits(fields, tok));
}
