import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { uploadImages } from "../src/media.ts";
import type { Media, Tweet } from "../src/text.ts";

const session = { accessJwt: "jwt", did: "did:plc:me" };

const tweet = (
  media: Media[],
  key: "extended" | "entities" = "extended",
): Tweet => ({
  id_str: "1",
  full_text: "",
  in_reply_to_status_id_str: null,
  is_quote_status: false,
  retweeted_status: null,
  user: { id_str: "1", screen_name: "me" },
  ...(key === "extended"
    ? { extended_entities: { media } }
    : { entities: { media } }),
});

const photo = (name: string, extra: Partial<Media> = {}): Media => ({
  type: "photo",
  media_url_https: `https://pbs.twimg.com/media/${name}.jpg`,
  ...extra,
});

let sizes: Record<string, number> = {};
let imageStatus = 200;
const fetched: string[] = [];
const uploads: number[] = [];

beforeEach(() => {
  sizes = {};
  imageStatus = 200;
  fetched.length = 0;
  uploads.length = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith("/com.atproto.repo.uploadBlob")) {
      uploads.push((init?.body as ArrayBuffer | undefined)?.byteLength ?? 0);
      return Response.json({
        blob: {
          $type: "blob",
          ref: { $link: `bafy${uploads.length}` },
          mimeType: "image/jpeg",
          size: 1,
        },
      });
    }
    if (url.startsWith("https://pbs.twimg.com/")) {
      fetched.push(url);
      if (imageStatus !== 200) {
        return new Response("error", { status: imageStatus });
      }
      const size = new URL(url).searchParams.get("name") ?? "";
      return new Response(new Uint8Array(sizes[size] ?? 10), {
        headers: { "Content-Type": "image/jpeg" },
      });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("uploads photos with alt text and aspect ratio", async () => {
  const images = await uploadImages(
    session,
    tweet([
      photo("a", {
        ext_alt_text: "A cat",
        original_info: { width: 1200, height: 800 },
      }),
      photo("b"),
    ]),
  );

  expect(images).toEqual([
    {
      image: expect.objectContaining({ ref: { $link: "bafy1" } }),
      alt: "A cat",
      aspectRatio: { width: 1200, height: 800 },
    },
    { image: expect.objectContaining({ ref: { $link: "bafy2" } }), alt: "" },
  ]);
  expect(fetched).toEqual([
    "https://pbs.twimg.com/media/a.jpg?name=large",
    "https://pbs.twimg.com/media/b.jpg?name=large",
  ]);
});

test("reads media from entities when extended_entities is missing", async () => {
  expect(
    await uploadImages(session, tweet([photo("a")], "entities")),
  ).toHaveLength(1);
});

test("skips videos and keeps at most four photos", async () => {
  const media = [
    { ...photo("v"), type: "video" },
    ...["a", "b", "c", "d", "e"].map((n) => photo(n)),
  ];
  expect(await uploadImages(session, tweet(media))).toHaveLength(4);
  expect(fetched).not.toContain("https://pbs.twimg.com/media/v.jpg?name=large");
});

test("falls back to smaller sizes and skips photos that never fit", async () => {
  sizes = { large: 2_000_000, medium: 900_000 };
  expect(await uploadImages(session, tweet([photo("a")]))).toHaveLength(1);
  expect(uploads).toEqual([900_000]);

  sizes = { large: 2_000_000, medium: 2_000_000, small: 2_000_000 };
  expect(await uploadImages(session, tweet([photo("b")]))).toEqual([]);
});

test("skips a photo that no longer exists", async () => {
  imageStatus = 404;
  expect(await uploadImages(session, tweet([photo("a")]))).toEqual([]);
  expect(uploads).toEqual([]);
});

test("throws on other download errors so the post is retried", async () => {
  imageStatus = 503;
  await expect(uploadImages(session, tweet([photo("a")]))).rejects.toThrow(
    "Image 503",
  );
});
