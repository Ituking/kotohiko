import { createPost, createSession, type Session } from "./bluesky.ts";
import { linkCard } from "./card.ts";
import { fetchTweetsAfter } from "./socialdata.ts";
import { isTarget, toPost } from "./text.ts";

const LAST_ID = "last_id";

function saveLastId(env: Env, id: string): D1PreparedStatement {
  return env.DB.prepare(
    "INSERT INTO state (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2",
  ).bind(LAST_ID, id);
}

export async function forward(env: Env): Promise<void> {
  const lastId = await env.DB.prepare("SELECT value FROM state WHERE key = ?1")
    .bind(LAST_ID)
    .first<string>("value");
  const tweets = await fetchTweetsAfter(env, lastId);

  if (lastId === null) {
    const newest = tweets.at(-1);
    if (newest) await saveLastId(env, newest.id_str).run();
    return;
  }

  let session: Session | undefined;
  for (const tweet of tweets) {
    const posted = await env.DB.prepare("SELECT 1 FROM posts WHERE x_id = ?1")
      .bind(tweet.id_str)
      .first();
    if (!isTarget(tweet, env.X_USER_ID) || posted) {
      await saveLastId(env, tweet.id_str).run();
      continue;
    }
    session ??= await createSession(env);
    const link = tweet.entities?.urls?.[0]?.expanded_url;
    const card = link ? await linkCard(session, link) : undefined;
    const { uri, cid } = await createPost(session, toPost(tweet), card);
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO posts (x_id, bsky_uri, bsky_cid) VALUES (?1, ?2, ?3)",
      ).bind(tweet.id_str, uri, cid),
      saveLastId(env, tweet.id_str),
    ]);
  }
}
