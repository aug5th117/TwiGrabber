export const scanSourceLabels = {
  medias: 'Media',
  tweets: 'Posts',
  bookmarks: 'Bookmarks',
  likes: 'Likes',
} as const;

export type ScanSource = keyof typeof scanSourceLabels;
export type CollectionSource = 'bookmarks' | 'likes';
