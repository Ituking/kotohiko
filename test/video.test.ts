import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Media, Tweet } from "../src/text.ts";
import { findVideo, uploadVideo } from "../src/video.ts";

const session = {
  accessJwt: "jwt",
  did: "did:plc:me",
  didDoc: {
    service: [
      { id: "#atproto_pds", serviceEndpoint: "https://pds.example.com" },
    ],
  },
};

const blob = {
  $type: "blob" as const,
  ref: { $link: "bafyvideo" },
  mimeType: "video/mp4",
  size: 10,
};

const video = (overrides: Partial<Media> = {}): Media => ({
  type: "video",
  media_url_https: "https://pbs.twimg.com/thumb.jpg",
  video_info: {
    duration_millis: 30_000,
    aspect_ratio: [16, 9],
    variants: [
      {
        content_type: "application/x-mpegURL",
        url: "https://video.twimg.com/v.m3u8",
      },
      {
        bitrate: 832000,
        content_type: "video/mp4",
        url: "https://video.twimg.com/low.mp4",
      },
      {
        bitrate: 2176000,
        content_type: "video/mp4",
        url: "https://video.twimg.com/high.mp4",
      },
    ],
  },
  ...overrides,
});

const tweet = (media: Media[]): Tweet => ({
  id_str: "100",
  full_text: "",
  in_reply_to_status_id_str: null,
  is_quote_status: false,
  retweeted_status: null,
  user: { id_str: "1", screen_name: "me" },
  extended_entities: { media },
});

let sizes: Record<string, number> = {};
let upload: () => Response;
let statuses: object[] = [];
const fetched: string[] = [];

beforeEach(() => {
  sizes = {};
  statuses = [];
  fetched.length = 0;
  upload = () => Response.json({ jobId: "job1", state: "JOB_STATE_CREATED" });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    fetched.push(url.split("?")[0]);
    if (url.startsWith("https://video.twimg.com/")) {
      const size = sizes[url] ?? 10;
      return new Response(new Uint8Array(10), {
        headers: {
          "Content-Type": "video/mp4",
          "Content-Length": String(size),
        },
      });
    }
    if (url.includes("/com.atproto.server.getServiceAuth")) {
      expect(new URL(url).searchParams.get("aud")).toBe(
        "did:web:pds.example.com",
      );
      return Response.json({ token: "service-token" });
    }
    if (url.includes("/app.bsky.video.uploadVideo")) {
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer service-token",
      );
      await new Response(init?.body).arrayBuffer();
      return upload();
    }
    if (url.includes("/app.bsky.video.getJobStatus")) {
      return Response.json({ jobStatus: statuses.shift() });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("finds the first video or GIF", () => {
  expect(
    findVideo(tweet([{ type: "photo", media_url_https: "x" }, video()]))?.type,
  ).toBe("video");
  expect(
    findVideo(tweet([{ type: "photo", media_url_https: "x" }])),
  ).toBeUndefined();
});

test("uploads the best mp4 and waits for processing", async () => {
  statuses = [
    { jobId: "job1", state: "JOB_STATE_ENCODING" },
    { jobId: "job1", state: "JOB_STATE_COMPLETED", blob },
  ];
  const embed = await uploadVideo(
    session,
    tweet([video()]),
    video({ ext_alt_text: "demo" }),
    0,
  );
  expect(embed).toEqual({
    $type: "app.bsky.embed.video",
    video: blob,
    alt: "demo",
    aspectRatio: { width: 16, height: 9 },
  });
  expect(fetched).toEqual([
    "https://video.twimg.com/high.mp4",
    "https://bsky.social/xrpc/com.atproto.server.getServiceAuth",
    "https://video.bsky.app/xrpc/app.bsky.video.uploadVideo",
    "https://video.bsky.app/xrpc/app.bsky.video.getJobStatus",
    "https://video.bsky.app/xrpc/app.bsky.video.getJobStatus",
  ]);
});

test("falls back to a smaller variant and marks GIFs", async () => {
  sizes = { "https://video.twimg.com/high.mp4": 200_000_000 };
  upload = () =>
    Response.json({
      jobStatus: { jobId: "job1", state: "JOB_STATE_FAILED", blob },
    });
  const embed = await uploadVideo(
    session,
    tweet([video()]),
    video({ type: "animated_gif" }),
    0,
  );
  expect(embed?.presentation).toBe("gif");
  expect(fetched.slice(0, 2)).toEqual([
    "https://video.twimg.com/high.mp4",
    "https://video.twimg.com/low.mp4",
  ]);
});

test("returns nothing for videos that cannot be forwarded", async () => {
  const long = video({
    video_info: {
      ...video().video_info,
      duration_millis: 200_000,
      variants: video().video_info?.variants ?? [],
    },
  });
  expect(await uploadVideo(session, tweet([long]), long, 0)).toBeUndefined();

  statuses = [{ jobId: "job1", state: "JOB_STATE_FAILED" }];
  expect(
    await uploadVideo(session, tweet([video()]), video(), 0),
  ).toBeUndefined();

  upload = () => new Response("limit", { status: 400 });
  expect(
    await uploadVideo(session, tweet([video()]), video(), 0),
  ).toBeUndefined();
});

test("throws when processing does not finish so the post is retried", async () => {
  statuses = Array.from({ length: 20 }, () => ({
    jobId: "job1",
    state: "JOB_STATE_ENCODING",
  }));
  await expect(
    uploadVideo(session, tweet([video()]), video(), 0),
  ).rejects.toThrow("did not finish");
});
