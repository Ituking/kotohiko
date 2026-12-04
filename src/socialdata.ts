import type { Tweet } from "./text.ts";

const MAX_PAGES = 5;

type Page = { next_cursor?: string | null; tweets: Tweet[] };

async function fetchPage(env: Env, cursor: string | undefined): Promise<Page> {
  const url = new URL(
    `https://api.socialdata.tools/twitter/user/${env.X_USER_ID}/tweets-and-replies`,
  );
  if (cursor) url.searchParams.set("cursor", cursor);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${env.SOCIALDATA_API_KEY}` },
  });
  if (!res.ok) throw new Error(`SocialData ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function fetchTweetsAfter(
  env: Env,
  afterId: string | null,
): Promise<Tweet[]> {
  const after = afterId === null ? null : BigInt(afterId);
  const found = new Map<string, Tweet>();
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { tweets, next_cursor } = await fetchPage(env, cursor);
    for (const tweet of tweets) {
      if (after === null || BigInt(tweet.id_str) > after) {
        found.set(tweet.id_str, tweet);
      }
    }
    const reachedOld =
      after !== null && tweets.some((t) => BigInt(t.id_str) <= after);
    if (after === null || reachedOld || !next_cursor || tweets.length === 0) {
      break;
    }
    cursor = next_cursor;
  }
  return [...found.values()].sort((a, b) =>
    BigInt(a.id_str) < BigInt(b.id_str) ? -1 : 1,
  );
}
