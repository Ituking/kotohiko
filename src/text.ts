export type Media = {
  type: string;
  media_url_https: string;
  ext_alt_text?: string | null;
  original_info?: { width: number; height: number };
  video_info?: {
    duration_millis?: number;
    aspect_ratio?: [number, number];
    variants: { bitrate?: number; content_type: string; url: string }[];
  };
};

export type Tweet = {
  id_str: string;
  full_text: string;
  in_reply_to_status_id_str: string | null;
  in_reply_to_user_id_str?: string | null;
  is_quote_status: boolean;
  retweeted_status: unknown;
  user: { id_str: string; screen_name: string };
  entities?: {
    urls?: { url: string; expanded_url: string }[];
    media?: Media[];
  };
  extended_entities?: { media?: Media[] };
};

export type Facet = {
  index: { byteStart: number; byteEnd: number };
  features: { $type: "app.bsky.richtext.facet#link"; uri: string }[];
};

export type Post = { text: string; facets: Facet[] };

const MAX_GRAPHEMES = 300;
const segmenter = new Intl.Segmenter();
const encoder = new TextEncoder();

export function isTarget(tweet: Tweet, userId: string): boolean {
  return (
    tweet.user.id_str === userId &&
    !tweet.retweeted_status &&
    !tweet.is_quote_status &&
    (!tweet.in_reply_to_status_id_str ||
      tweet.in_reply_to_user_id_str === userId)
  );
}

function graphemes(text: string): string[] {
  return Array.from(segmenter.segment(text), (s) => s.segment);
}

function linkFacets(text: string, uris: string[]): Facet[] {
  const facets: Facet[] = [];
  for (const uri of new Set(uris)) {
    let from = text.indexOf(uri);
    while (from !== -1) {
      const byteStart = encoder.encode(text.slice(0, from)).length;
      facets.push({
        index: { byteStart, byteEnd: byteStart + encoder.encode(uri).length },
        features: [{ $type: "app.bsky.richtext.facet#link", uri }],
      });
      from = text.indexOf(uri, from + uri.length);
    }
  }
  return facets.sort((a, b) => a.index.byteStart - b.index.byteStart);
}

export function toPost(
  tweet: Tweet,
  options: { linkToSource?: boolean } = {},
): Post {
  const urls = tweet.entities?.urls ?? [];
  let text = tweet.full_text.replace(
    new RegExp(`^(@${tweet.user.screen_name}\\s+)+`, "i"),
    "",
  );
  for (const { url, expanded_url } of urls) {
    text = text.replaceAll(url, expanded_url);
  }
  text = text
    .replace(/\s*https:\/\/t\.co\/\w+/g, "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .trim();

  const links = urls.map((u) => u.expanded_url);
  const chars = graphemes(text);
  if (options.linkToSource || chars.length > MAX_GRAPHEMES) {
    const source = `https://x.com/${tweet.user.screen_name}/status/${tweet.id_str}`;
    const room = MAX_GRAPHEMES - graphemes(`\n${source}`).length;
    if (chars.length > room) {
      text = `${chars
        .slice(0, room - 1)
        .join("")
        .trimEnd()}…`;
    }
    text = text ? `${text}\n${source}` : source;
    links.push(source);
  }
  return { text, facets: linkFacets(text, links) };
}
