// Commander avatars: a built-in portrait (`p:01` … `p:16`) or an uploaded picture. An upload that passes the server's
// checks shows to everyone at once; one hidden after reports falls back to the built-in portrait (server/src/avatar.ts).
import { esc, sprite } from './html';
import { PORTRAIT_KEYS, isAvatarImage, isPortraitKey } from '../core/avatar';

export const PORTRAITS = PORTRAIT_KEYS;
const isPortrait = isPortraitKey;

/** A stable built-in portrait for anyone who has not picked one (from their name, so it never flickers). */
export function defaultPortrait(name: string): string {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return PORTRAITS[h % PORTRAITS.length];
}

/** The picture URL for an avatar key: a portrait, an approved upload (a data URL) or the name's default portrait. */
export function avatarUrl(key: string | undefined, name: string): string {
  if (isAvatarImage(key)) return key;
  const k = isPortrait(key) ? key : defaultPortrait(name);
  return sprite(`portraits/p${k.slice(2)}`);
}

/** A round avatar: `cls` sizes it (ava-s for chat lines, ava-m for rosters, ava-l for profiles). */
export function avatarHtml(key: string | undefined, name: string, cls = 'ava-m'): string {
  return `<i class="ava ${cls}" style="background-image:url('${esc(avatarUrl(key, name))}')" aria-hidden="true"></i>`;
}
