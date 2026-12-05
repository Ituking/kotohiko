import {
  createPost,
  createSession,
  type Embed,
  type Ref,
  type Reply,
  type Session,
} from "./bluesky.ts";
import { linkCard } from "./card.ts";
import { uploadImages } from "./media.ts";
import { fetchTweetsAfter } from "./socialdata.ts";
import { isTarget, type Tweet, toPost } from "./text.ts";
import { findVideo, uploadVideo } from "./video.ts";

const LAST_ID = "last_id";
const FAILURE = "failure";
const MAX_ATTEMPTS = 3;

function saveLastId(env: Env, id: string): D1PreparedStatement {
  return env.DB.prepare(
    "INSERT INTO state (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2",
  ).bind(LAST_ID, id);
}

async function embedFor(
  session: Session,
  tweet: Tweet,
): Promise<Embed | "unavailable" | undefined> {
  const video = findVideo(tweet);
  if (video) return (await uploadVideo(session, tweet, video)) ?? "unavailable";
  const images = await uploadImages(session, tweet);
  if (images.length > 0) return { $type: "app.bsky.embed.images", images };
  const link = tweet.entities?.urls?.[0]?.expanded_url;
  const card = link ? await linkCard(session, link) : undefined;
  return card
    ? { $type: "app.bsky.embed.external", external: card }
    : undefined;
}

type Row = {
  bsky_uri: string;
  bsky_cid: string;
  root_uri: string | null;
  root_cid: string | null;
};

async function replyFor(
  env: Env,
  tweet: Tweet,
): Promise<Reply | null | undefined> {
  const parentId = tweet.in_reply_to_status_id_str;
  if (!parentId) return undefined;
  const parent = await env.DB.prepare(
    "SELECT bsky_uri, bsky_cid, root_uri, root_cid FROM posts WHERE x_id = ?1",
  )
    .bind(parentId)
    .first<Row>();
  if (!parent) return null;
  return {
    root: {
      uri: parent.root_uri ?? parent.bsky_uri,
      cid: parent.root_cid ?? parent.bsky_cid,
    },
    parent: { uri: parent.bsky_uri, cid: parent.bsky_cid },
  };
}

async function shouldGiveUp(env: Env, id: string): Promise<boolean> {
  const saved = await env.DB.prepare("SELECT value FROM state WHERE key = ?1")
    .bind(FAILURE)
    .first<string>("value");
  const last: { id: string; count: number } | null = saved
    ? JSON.parse(saved)
    : null;
  const count = last?.id === id ? last.count + 1 : 1;
  if (count >= MAX_ATTEMPTS) {
    await env.DB.prepare("DELETE FROM state WHERE key = ?1")
      .bind(FAILURE)
      .run();
    return true;
  }
  await env.DB.prepare(
    "INSERT INTO state (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2",
  )
    .bind(FAILURE, JSON.stringify({ id, count }))
    .run();
  return false;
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

  try {
    await forwardTweets(env, tweets);
  } catch (error) {
    if (!isSubrequestLimit(error)) throw error;
    console.warn("reached the subrequest limit, continuing next run", error);
  }
}

function isSubrequestLimit(error: unknown): boolean {
  return error instanceof Error && /too many subrequests/i.test(error.message);
}

async function forwardTweets(env: Env, tweets: Tweet[]): Promise<void> {
  let session: Session | undefined;
  for (const tweet of tweets) {
    const posted = await env.DB.prepare("SELECT 1 FROM posts WHERE x_id = ?1")
      .bind(tweet.id_str)
      .first();
    const reply = await replyFor(env, tweet);
    if (!isTarget(tweet, env.X_USER_ID) || posted || reply === null) {
      await saveLastId(env, tweet.id_str).run();
      continue;
    }
    session ??= await createSession(env);
    let created: Ref;
    try {
      const embed = await embedFor(session, tweet);
      created = await createPost(
        session,
        toPost(tweet, { linkToSource: embed === "unavailable" }),
        embed === "unavailable" ? undefined : embed,
        reply,
      );
    } catch (error) {
      if (isSubrequestLimit(error)) throw error;
      if (!(await shouldGiveUp(env, tweet.id_str))) throw error;
      console.error(
        `skipped ${tweet.id_str} after ${MAX_ATTEMPTS} failed attempts`,
        error,
      );
      await saveLastId(env, tweet.id_str).run();
      continue;
    }
    const { uri, cid } = created;
    const root = reply?.root ?? { uri, cid };
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO posts (x_id, bsky_uri, bsky_cid, root_uri, root_cid) VALUES (?1, ?2, ?3, ?4, ?5)",
      ).bind(tweet.id_str, uri, cid, root.uri, root.cid),
      saveLastId(env, tweet.id_str),
    ]);
  }
}
