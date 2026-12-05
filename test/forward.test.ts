import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { forward } from "../src/forward.ts";
import type { Tweet } from "../src/text.ts";

const tweet = (id: string, overrides: Partial<Tweet> = {}): Tweet => ({
  id_str: id,
  full_text: `post ${id}`,
  in_reply_to_status_id_str: null,
  is_quote_status: false,
  retweeted_status: null,
  user: { id_str: "1", screen_name: "me" },
  ...overrides,
});

let timeline: Tweet[] = [];
let failPost = false;
let failOnce: string | undefined;
let limitOnce: string | undefined;
const posted: string[] = [];
const embeds: unknown[] = [];
const replies: unknown[] = [];

beforeEach(async () => {
  timeline = [];
  failPost = false;
  failOnce = undefined;
  limitOnce = undefined;
  posted.length = 0;
  embeds.length = 0;
  replies.length = 0;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM posts"),
    env.DB.prepare("DELETE FROM state"),
  ]);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === "https://blog.example/post") {
      return new Response(
        '<meta property="og:title" content="Post"><meta property="og:description" content="About">',
        { headers: { "Content-Type": "text/html" } },
      );
    }
    if (url.startsWith("https://pbs.twimg.com/")) {
      return new Response("jpg", { headers: { "Content-Type": "image/jpeg" } });
    }
    if (url.endsWith("/com.atproto.repo.uploadBlob")) {
      return Response.json({
        blob: {
          $type: "blob",
          ref: { $link: "bafy" },
          mimeType: "image/jpeg",
          size: 3,
        },
      });
    }
    if (url.startsWith("https://api.socialdata.tools/")) {
      return Response.json({ next_cursor: null, tweets: timeline });
    }
    if (url.endsWith("/com.atproto.server.createSession")) {
      return Response.json({ accessJwt: "jwt", did: "did:plc:me" });
    }
    if (url.endsWith("/com.atproto.repo.createRecord")) {
      const { record } = JSON.parse(String(init?.body));
      if (record.text === limitOnce) {
        limitOnce = undefined;
        throw new Error("Too many subrequests by single Worker invocation.");
      }
      if (failPost || record.text === failOnce) {
        failOnce = undefined;
        return new Response("down", { status: 500 });
      }
      posted.push(record.text);
      embeds.push(record.embed);
      replies.push(record.reply);
      return Response.json({
        uri: `at://did:plc:me/app.bsky.feed.post/${posted.length}`,
        cid: `cid${posted.length}`,
      });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const lastId = () =>
  env.DB.prepare("SELECT value FROM state WHERE key = 'last_id'").first<string>(
    "value",
  );

test("the first run only records the newest post", async () => {
  timeline = [tweet("20"), tweet("10")];
  await forward(env);
  expect(posted).toEqual([]);
  expect(await lastId()).toBe("20");
});

test("forwards new own posts oldest first and skips the rest", async () => {
  timeline = [tweet("10")];
  await forward(env);

  timeline = [
    tweet("40"),
    tweet("30", { retweeted_status: {} }),
    tweet("20"),
    tweet("10"),
  ];
  await forward(env);

  expect(posted).toEqual(["post 20", "post 40"]);
  expect(await lastId()).toBe("40");
  const { results } = await env.DB.prepare(
    "SELECT x_id, bsky_uri FROM posts ORDER BY x_id",
  ).all();
  expect(results).toEqual([
    { x_id: "20", bsky_uri: "at://did:plc:me/app.bsky.feed.post/1" },
    { x_id: "40", bsky_uri: "at://did:plc:me/app.bsky.feed.post/2" },
  ]);
});

test("stops at a failed post and retries it on the next run", async () => {
  timeline = [tweet("10")];
  await forward(env);

  timeline = [tweet("30"), tweet("20"), tweet("10")];
  failPost = true;
  await expect(forward(env)).rejects.toThrow("Bluesky");
  expect(await lastId()).toBe("10");

  failPost = false;
  await forward(env);
  expect(posted).toEqual(["post 20", "post 30"]);
  expect(await lastId()).toBe("30");
});

test("attaches a link card for the first link in the post", async () => {
  timeline = [tweet("10")];
  await forward(env);

  timeline = [
    tweet("20", {
      full_text: "New post https://t.co/a",
      entities: {
        urls: [
          { url: "https://t.co/a", expanded_url: "https://blog.example/post" },
        ],
      },
    }),
    tweet("10"),
  ];
  await forward(env);

  expect(posted).toEqual(["New post https://blog.example/post"]);
  expect(embeds).toEqual([
    {
      $type: "app.bsky.embed.external",
      external: {
        uri: "https://blog.example/post",
        title: "Post",
        description: "About",
      },
    },
  ]);
});

test("attaches photos instead of a link card", async () => {
  timeline = [tweet("10")];
  await forward(env);

  timeline = [
    tweet("20", {
      full_text: "Look https://t.co/a https://t.co/img",
      entities: {
        urls: [
          { url: "https://t.co/a", expanded_url: "https://blog.example/post" },
        ],
      },
      extended_entities: {
        media: [
          {
            type: "photo",
            media_url_https: "https://pbs.twimg.com/media/a.jpg",
          },
        ],
      },
    }),
    tweet("10"),
  ];
  await forward(env);

  expect(posted).toEqual(["Look https://blog.example/post"]);
  expect(embeds).toEqual([
    {
      $type: "app.bsky.embed.images",
      images: [
        {
          image: {
            $type: "blob",
            ref: { $link: "bafy" },
            mimeType: "image/jpeg",
            size: 3,
          },
          alt: "",
        },
      ],
    },
  ]);
});

const reply = (id: string, parent: string, overrides: Partial<Tweet> = {}) =>
  tweet(id, {
    full_text: `@me post ${id}`,
    in_reply_to_status_id_str: parent,
    in_reply_to_user_id_str: "1",
    ...overrides,
  });

test("forwards replies to my own posts as a Bluesky thread", async () => {
  timeline = [tweet("10")];
  await forward(env);

  timeline = [reply("40", "30"), reply("30", "20"), tweet("20"), tweet("10")];
  await forward(env);

  const first = { uri: "at://did:plc:me/app.bsky.feed.post/1", cid: "cid1" };
  const second = { uri: "at://did:plc:me/app.bsky.feed.post/2", cid: "cid2" };
  expect(posted).toEqual(["post 20", "post 30", "post 40"]);
  expect(replies).toEqual([
    undefined,
    { root: first, parent: first },
    { root: first, parent: second },
  ]);
});

test("skips replies whose parent was not forwarded", async () => {
  timeline = [tweet("10")];
  await forward(env);

  timeline = [
    reply("40", "5"),
    reply("30", "10", { in_reply_to_user_id_str: "2" }),
    tweet("10"),
  ];
  await forward(env);

  expect(posted).toEqual([]);
  expect(await lastId()).toBe("40");
});

test("skips a post after three failed attempts and moves on", async () => {
  timeline = [tweet("10")];
  await forward(env);

  timeline = [tweet("30"), tweet("20"), tweet("10")];
  failPost = true;
  await expect(forward(env)).rejects.toThrow("Bluesky");
  await expect(forward(env)).rejects.toThrow("Bluesky");
  failPost = false;
  posted.length = 0;
  failOnce = "post 20";
  await forward(env);

  expect(posted).toEqual(["post 30"]);
  expect(await lastId()).toBe("30");
  expect(
    await env.DB.prepare(
      "SELECT value FROM state WHERE key = 'failure'",
    ).first(),
  ).toBeNull();
});

test("links to the X post when a video cannot be forwarded", async () => {
  timeline = [tweet("10")];
  await forward(env);

  timeline = [
    tweet("20", {
      full_text: "Long video https://t.co/vid",
      extended_entities: {
        media: [
          {
            type: "video",
            media_url_https: "https://pbs.twimg.com/thumb.jpg",
            video_info: { duration_millis: 600_000, variants: [] },
          },
        ],
      },
    }),
    tweet("10"),
  ];
  await forward(env);

  expect(posted).toEqual(["Long video\nhttps://x.com/me/status/20"]);
  expect(embeds).toEqual([undefined]);
});

test("stops at the subrequest limit without counting a failure", async () => {
  timeline = [tweet("10")];
  await forward(env);

  timeline = [tweet("30"), tweet("20"), tweet("10")];
  limitOnce = "post 30";
  await forward(env);
  expect(posted).toEqual(["post 20"]);
  expect(await lastId()).toBe("20");
  expect(
    await env.DB.prepare(
      "SELECT value FROM state WHERE key = 'failure'",
    ).first(),
  ).toBeNull();

  await forward(env);
  expect(posted).toEqual(["post 20", "post 30"]);
  expect(await lastId()).toBe("30");
});
