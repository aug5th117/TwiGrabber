export function buildPostUrl(screenName: string, postId: string) {
  return screenName
    ? `https://twitter.com/${screenName}/status/${postId}`
    : `https://twitter.com/i/web/status/${postId}`;
}

export function buildUserUrl(screenName: string) {
  return `https://twitter.com/${screenName}`;
}
const authorName = /^[a-z0-9_]{1,15}$/i;
const profileHosts = new Set([
  'x.com',
  'www.x.com',
  'twitter.com',
  'www.twitter.com',
]);
const reservedPaths = new Set([
  'account',
  'bookmarks',
  'communities',
  'compose',
  'download',
  'explore',
  'hashtag',
  'home',
  'i',
  'intent',
  'login',
  'logout',
  'messages',
  'notifications',
  'privacy',
  'search',
  'settings',
  'share',
  'signup',
  'tos',
]);

export function parseAuthorInput(input: string): string | undefined {
  const value = input.trim();
  const handle = value.replace(/^@/, '');
  if (authorName.test(handle)) return handle;

  const match = /^(?:https?:\/\/)?([^/?#]+)\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(
    value,
  );
  if (!match || !profileHosts.has(match[1].toLowerCase())) return undefined;
  const name = match[2];
  if (!authorName.test(name) || reservedPaths.has(name.toLowerCase()))
    return undefined;
  return name;
}
