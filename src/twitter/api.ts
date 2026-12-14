import dayjs from 'dayjs';
import { CollectionSource } from '../constants/scan-sources';
import * as R from 'ramda';
import {
  TwitterMedia,
  TwitterMediaBase,
  TwitterMediaGif,
  TwitterMediaPhoto,
  TwitterMediaVideo,
} from '../interfaces/TwitterMedia';
import { TwitterPost } from '../interfaces/TwitterPost';
import MediaType from '../enums/MediaType';

import { fetchXData, XRequestError } from './session';

const mapTwitterPosts = (posts: any[]) => {
  const mapTwitterMedias = (medias: any[]) => {
    const toTwitterMediaBase: (v: any) => TwitterMediaBase = (v: any) => {
      return {
        id: v?.id_str,
        url: v?.media_url_https,
        width: v?.original_info?.width,
        height: v?.original_info?.height,
      };
    };

    const toPhoto: (v: any) => TwitterMediaPhoto = (v: any) => ({
      ...toTwitterMediaBase(v),
      type: MediaType.Photo,
    });

    const toVideo: (v: any) => TwitterMediaVideo = (v: any) => ({
      ...toTwitterMediaBase(v),
      type: MediaType.Video,
      videoInfo: {
        duration: v?.video_info?.duration_millis,
        variants: v?.video_info?.variants?.map?.((item: any) => ({
          bitrate: item?.bitrate,
          contentType: item?.content_type ?? item?.contentType,
          url: item?.url,
        })),
        aspectRatio: v?.video_info?.aspect_ratio,
      },
    });

    const toGif: (v: any) => TwitterMediaGif = (v: any) => ({
      ...toTwitterMediaBase(v),
      type: MediaType.Gif,
      videoInfo: {
        url: v?.video_info?.variants?.[0]?.url,
        aspectRatio: v?.video_info?.aspect_ratio,
      },
    });

    return R.pipe<any[], (TwitterMedia | null)[], TwitterMedia[]>(
      R.map<any, TwitterMedia | null>(
        R.cond<any, TwitterMedia | null>([
          [R.propEq('photo', 'type'), toPhoto],
          [R.propEq('video', 'type'), toVideo],
          [R.propEq('animated_gif', 'type'), toGif],
          [R.T, R.always(null)],
        ]),
      ),
      R.filter<TwitterMedia | null, TwitterMedia>(R.isNotNil),
    )(medias);
  };
  return R.map<any, TwitterPost>((item) => {
    const createdAt = item.legacy?.created_at ?? item.details?.created_at_ms;
    const date = createdAt == null ? undefined : dayjs(createdAt);
    const user = item.core?.user_results?.result;
    const screenName =
      user?.core?.screen_name ?? user?.legacy?.screen_name ?? '';
    const authorId = item.legacy?.user_id_str ?? user?.rest_id;
    return {
      id: item?.rest_id,
      views: R.isNotNil(item?.views?.count)
        ? Number(item.views.count)
        : undefined,
      createdAt: date?.isValid() ? date : undefined,
      bookmarkCount: item?.legacy?.bookmark_count,
      bookmarked: item?.legacy?.bookmarked,
      favoriteCount: item?.legacy?.favorite_count,
      favorited: item?.legacy?.favorited,
      fullText: item?.legacy?.full_text ?? item.details?.full_text,
      lang: item?.legacy?.lang,
      possiblySensitive: item?.legacy?.possibly_sensitive,
      replyCount: item?.legacy?.reply_count,
      retweeted: item?.legacy?.retweeted,
      retweetCount: item?.legacy?.retweet_count,
      medias: mapTwitterMedias(item.legacy.extended_entities.media),
      tags: R.pipe<any, any[], string[]>(
        R.path<any>(['legacy', 'entities', 'hashtags']),
        R.ifElse(R.isNotNil, R.map(R.prop('text')), R.always([])),
      )(item),
      user: {
        id: authorId ?? (screenName || `post:${item.rest_id}`),
        avatar:
          user?.avatar?.image_url ??
          user?.legacy?.profile_image_url_https ??
          '',
        mediaCount: user?.legacy?.media_count,
        name:
          user?.core?.name ?? user?.legacy?.name ?? (screenName || '未知作者'),
        screenName,
        registerTime: dayjs(
          user?.core?.created_at ?? user?.legacy?.created_at ?? null,
        ),
      },
    };
  })(posts);
};

interface TimelineItem {
  promotedMetadata?: unknown;
  promoted_metadata?: unknown;
  tweet_results?: { result?: any };
}

interface TimelineContent {
  itemContent?: TimelineItem;
  content?: TimelineItem;
  items?: { item?: TimelineContent }[];
  cursorType?: string;
  cursor_type?: string;
  value?: string;
}

interface TimelineEntry {
  entryId?: string;
  entry_id?: string;
  content?: TimelineContent;
}

interface TimelineInstruction {
  type?: string;
  __typename?: string;
  direction?: string;
  entries?: TimelineEntry[];
  entry?: TimelineEntry;
  moduleItems?: { item?: TimelineContent }[];
  module_items?: { item?: TimelineContent }[];
}

export interface TimelinePage {
  twitterPosts: TwitterPost[];
  cursor: string | null;
}

export function parseTimelinePage(data: unknown, userId: string): TimelinePage {
  const result = R.path<Record<string, unknown>>(['user', 'result'], data);
  const instructions =
    R.path<TimelineInstruction[]>(
      ['timeline_v2', 'timeline', 'instructions'],
      result,
    ) ??
    R.path<TimelineInstruction[]>(
      ['timeline', 'timeline', 'instructions'],
      result,
    );
  return parseInstructions(instructions, userId);
}

export function parseCollectionPage(
  data: unknown,
  collection: CollectionSource,
): TimelinePage {
  const paths =
    collection === 'bookmarks'
      ? [
          ['bookmark_timeline_v2'],
          ['bookmark_collection_timeline'],
          ['bookmark_timeline'],
        ]
      : [
          ['user', 'result', 'timeline_v2'],
          ['user', 'result', 'timeline'],
          ['user_result_by_rest_id', 'result', 'favorites_by_time_timeline_v2'],
        ];
  for (const path of paths) {
    const instructions = R.path<TimelineInstruction[]>(
      [...path, 'timeline', 'instructions'],
      data,
    );
    if (Array.isArray(instructions)) return parseInstructions(instructions);
  }
  throw new XRequestError('unexpected-response');
}

function parseInstructions(
  instructions: TimelineInstruction[] | undefined,
  userId?: string,
): TimelinePage {
  if (!Array.isArray(instructions)) {
    throw new XRequestError('unexpected-response');
  }

  const posts: any[] = [];
  let cursor: string | null = null;
  let bottomTerminated = false;
  const addPost = (content?: TimelineContent) => {
    const item = content?.itemContent ?? content?.content;
    if (item?.promotedMetadata || item?.promoted_metadata) return;
    const result = item?.tweet_results?.result;
    const post =
      result?.__typename === 'TweetWithVisibilityResults'
        ? result.tweet
        : result;
    const legacy = post?.legacy;
    const authorId =
      legacy?.user_id_str ?? post?.core?.user_results?.result?.rest_id;
    if (
      typeof post?.rest_id !== 'string' ||
      (!legacy && !post.details) ||
      (userId !== undefined && authorId !== userId)
    )
      return;
    if (
      legacy?.retweeted_status_result ||
      legacy?.retweeted_status_id_str ||
      post.retweeted_status_result ||
      post.retweeted_tweet_results
    )
      return;

    const attachments =
      legacy?.extended_entities?.media ??
      post.media_entities2 ??
      legacy?.entities?.media;
    const ownAttachments = Array.isArray(attachments)
      ? attachments.flatMap((media) => {
          const mediaKey =
            typeof media?.media_key === 'string'
              ? media.media_key.split('_').pop()
              : undefined;
          const id = media?.id_str ?? mediaKey ?? media?.media_url_https;
          if (
            typeof id !== 'string' ||
            (media.source_status_id_str &&
              media.source_status_id_str !== post.rest_id) ||
            (media.source_user_id_str && media.source_user_id_str !== authorId)
          )
            return [];
          return [{ ...media, id_str: id }];
        })
      : [];
    posts.push({
      ...post,
      legacy: { ...legacy, extended_entities: { media: ownAttachments } },
    });
  };

  for (const instruction of instructions) {
    const type = instruction?.type ?? instruction?.__typename;
    if (
      type === 'TimelineTerminateTimeline' &&
      instruction?.direction === 'Bottom'
    ) {
      bottomTerminated = true;
    }
    if (type === 'TimelineAddToModule') {
      for (const moduleItem of instruction.moduleItems ??
        instruction.module_items ??
        [])
        addPost(moduleItem.item);
    }

    const entries =
      type === 'TimelineAddEntries'
        ? instruction.entries ?? []
        : instruction?.entry
          ? [instruction.entry]
          : [];
    for (const { content, entryId, entry_id } of entries) {
      const cursorType = content?.cursorType ?? content?.cursor_type;
      const bottom =
        cursorType?.toLowerCase() === 'bottom' ||
        (cursorType === undefined &&
          (entryId ?? entry_id)?.startsWith('cursor-bottom'));
      if (bottom && typeof content?.value === 'string') {
        cursor = content.value || null;
      }
      addPost(content);
      for (const moduleItem of content?.items ?? []) addPost(moduleItem.item);
    }
  }

  return {
    twitterPosts: mapTwitterPosts(posts),
    cursor: bottomTerminated ? null : cursor,
  };
}

export async function getUserMedias(
  userId: string,
  cursor?: string,
  count = 20,
): Promise<TimelinePage> {
  const data = await fetchXData<unknown>('media', {
    features: JSON.stringify({
      responsive_web_graphql_exclude_directive_enabled: true,
      verified_phone_label_enabled: false,
      creator_subscriptions_tweet_preview_api_enabled: true,
      responsive_web_graphql_timeline_navigation_enabled: true,
      responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
      c9s_tweet_anatomy_moderator_badge_enabled: true,
      tweetypie_unmention_optimization_enabled: true,
      responsive_web_edit_tweet_api_enabled: true,
      graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
      view_counts_everywhere_api_enabled: true,
      longform_notetweets_consumption_enabled: true,
      responsive_web_twitter_article_tweet_consumption_enabled: true,
      tweet_awards_web_tipping_enabled: false,
      freedom_of_speech_not_reach_fetch_enabled: true,
      standardized_nudges_misinfo: true,
      tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled:
        true,
      rweb_video_timestamps_enabled: true,
      longform_notetweets_rich_text_read_enabled: true,
      longform_notetweets_inline_media_enabled: true,
      responsive_web_media_download_video_enabled: false,
      responsive_web_enhance_cards_enabled: false,
    }),
    variables: JSON.stringify({
      userId,
      count,
      cursor,
      includePromotedContent: false,
      withClientEventToken: false,
      withBirdwatchNotes: false,
      withVoice: true,
      withV2Timeline: true,
    }),
  });

  return parseTimelinePage(data, userId);
}

export async function getUserTweets(
  userId: string,
  cursor?: string,
  count = 20,
): Promise<TimelinePage> {
  const data = await fetchXData<unknown>('tweets', {
    features: JSON.stringify({
      rweb_tipjar_consumption_enabled: true,
      responsive_web_graphql_exclude_directive_enabled: true,
      verified_phone_label_enabled: false,
      creator_subscriptions_tweet_preview_api_enabled: true,
      responsive_web_graphql_timeline_navigation_enabled: true,
      responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
      communities_web_enable_tweet_community_results_fetch: true,
      c9s_tweet_anatomy_moderator_badge_enabled: true,
      articles_preview_enabled: false,
      tweetypie_unmention_optimization_enabled: true,
      responsive_web_edit_tweet_api_enabled: true,
      graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
      view_counts_everywhere_api_enabled: true,
      longform_notetweets_consumption_enabled: true,
      responsive_web_twitter_article_tweet_consumption_enabled: true,
      tweet_awards_web_tipping_enabled: false,
      creator_subscriptions_quote_tweet_preview_enabled: false,
      freedom_of_speech_not_reach_fetch_enabled: true,
      standardized_nudges_misinfo: true,
      tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled:
        true,
      tweet_with_visibility_results_prefer_gql_media_interstitial_enabled:
        false,
      rweb_video_timestamps_enabled: true,
      longform_notetweets_rich_text_read_enabled: true,
      longform_notetweets_inline_media_enabled: true,
      responsive_web_enhance_cards_enabled: false,
    }),
    variables: JSON.stringify({
      userId,
      count,
      cursor,
      includePromotedContent: false,
      withQuickPromoteEligibilityTweetFields: true,
      withVoice: true,
      withV2Timeline: true,
    }),
  });

  return parseTimelinePage(data, userId);
}

// Feature switches shared by X's Bookmarks and Likes web operations.
const collectionFeatures = {
  rweb_video_screen_enabled: false,
  rweb_cashtags_enabled: true,
  profile_label_improvements_pcf_label_in_post_enabled: true,
  responsive_web_profile_redirect_enabled: true,
  rweb_tipjar_consumption_enabled: false,
  verified_phone_label_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  premium_content_api_read_enabled: false,
  communities_web_enable_tweet_community_results_fetch: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  responsive_web_grok_analyze_button_fetch_trends_enabled: false,
  responsive_web_grok_analyze_post_followups_enabled: true,
  rweb_cashtags_composer_attachment_enabled: true,
  responsive_web_jetfuel_frame: true,
  rweb_sports_post_context_enabled: true,
  x_elections_post_context_enabled: true,
  responsive_web_grok_share_attachment_enabled: true,
  responsive_web_grok_annotations_enabled: true,
  articles_preview_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  rweb_conversational_replies_downvote_enabled: false,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  content_disclosure_indicator_enabled: true,
  content_disclosure_ai_generated_indicator_enabled: true,
  responsive_web_grok_show_grok_translated_post: true,
  responsive_web_grok_analysis_button_from_backend: true,
  post_ctas_fetch_enabled: true,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: false,
  responsive_web_nested_quote_preview_enabled: true,
  responsive_web_grok_image_annotation_enabled: true,
  responsive_web_grok_imagine_annotation_enabled: true,
  responsive_web_made_on_x_label_enabled: false,
  responsive_web_grok_community_note_auto_translation_is_enabled: true,
  responsive_web_enhance_cards_enabled: false,
};

export async function getCollectionPage(
  collection: CollectionSource,
  cursor?: string,
): Promise<TimelinePage> {
  const variables = { count: 20, cursor, includePromotedContent: false };
  const query: Record<string, string> =
    collection === 'bookmarks'
      ? {
          variables: JSON.stringify(variables),
          features: JSON.stringify({
            ...collectionFeatures,
            graphql_timeline_v2_bookmark_timeline: true,
          }),
        }
      : {
          variables: JSON.stringify({
            ...variables,
            withClientEventToken: false,
            withBirdwatchNotes: false,
            withVoice: true,
          }),
          features: JSON.stringify(collectionFeatures),
          fieldToggles: JSON.stringify({
            withPayments: false,
            withArticlePlainText: false,
          }),
        };
  const data = await fetchXData<unknown>(collection, query);
  return parseCollectionPage(data, collection);
}
