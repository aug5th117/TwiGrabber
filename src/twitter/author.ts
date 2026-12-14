import dayjs from 'dayjs';
import { TwitterUser } from '../interfaces/TwitterUser';
import { fetchXData, useXSession, XRequestError } from './session';

interface AuthorResult {
  __typename?: string;
  rest_id?: string;
  core?: { name?: string; screen_name?: string; created_at?: string };
  avatar?: { image_url?: string };
  privacy?: { protected?: boolean };
  relationship_perspectives?: { following?: boolean };
  legacy?: {
    name?: string;
    screen_name?: string;
    created_at?: string;
    profile_image_url_https?: string;
    protected?: boolean;
    following?: boolean;
    media_count?: number;
  };
}

export async function getUser(screenName: string): Promise<TwitterUser> {
  const account = useXSession.getState().account;
  const data = await fetchXData<{ user?: { result?: AuthorResult } }>(
    'author',
    {
      features: JSON.stringify({
        hidden_profile_likes_enabled: true,
        hidden_profile_subscriptions_enabled: true,
        responsive_web_graphql_exclude_directive_enabled: true,
        verified_phone_label_enabled: false,
        subscriptions_verification_info_is_identity_verified_enabled: true,
        subscriptions_verification_info_verified_since_enabled: true,
        highlights_tweets_tab_ui_enabled: true,
        responsive_web_twitter_article_notes_tab_enabled: false,
        creator_subscriptions_tweet_preview_api_enabled: true,
        responsive_web_graphql_skip_user_profile_image_extensions_enabled:
          false,
        responsive_web_graphql_timeline_navigation_enabled: true,
      }),
      fieldToggles: JSON.stringify({ withAuxiliaryUserLabels: false }),
      variables: JSON.stringify({
        screen_name: screenName,
        withSafetyModeUserFields: true,
      }),
    },
  );

  const author = data?.user?.result;
  if (!author || author.__typename === 'UserUnavailable') {
    throw new XRequestError('author-unavailable');
  }
  const { core, legacy } = author;
  const id = author.rest_id;
  const name = core?.name ?? legacy?.name;
  const handle = core?.screen_name ?? legacy?.screen_name;
  if (!id || !name || !handle) throw new XRequestError('unexpected-response');

  if (
    (author.privacy?.protected ?? legacy?.protected) &&
    handle.toLowerCase() !== account?.screenName.toLowerCase()
  ) {
    const following =
      author.relationship_perspectives?.following ??
      legacy?.following ??
      (await fetchXData<boolean>('friendship', { target_screen_name: handle }));
    if (!following) throw new XRequestError('access-denied');
  }

  return {
    id,
    name,
    screenName: handle,
    avatar: author.avatar?.image_url ?? legacy?.profile_image_url_https ?? '',
    mediaCount: legacy?.media_count,
    registerTime: dayjs(core?.created_at ?? legacy?.created_at ?? null),
  };
}
