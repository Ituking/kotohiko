import { describe, expect, test } from "vitest";
import { isTarget, type Tweet, toPost } from "../src/text.ts";

const tweet = (overrides: Partial<Tweet>): Tweet => ({
  id_str: "100",
  full_text: "",
  in_reply_to_status_id_str: null,
  is_quote_status: false,
  retweeted_status: null,
  user: { id_str: "1", screen_name: "me" },
  ...overrides,
});

const bytes = (text: string) => new TextEncoder().encode(text).length;

describe("isTarget", () => {
  test("accepts my own posts", () => {
    expect(isTarget(tweet({}), "1")).toBe(true);
  });

  test("accepts replies to my own posts", () => {
    expect(
      isTarget(
        tweet({
          in_reply_to_status_id_str: "99",
          in_reply_to_user_id_str: "1",
        }),
        "1",
      ),
    ).toBe(true);
  });

  test("rejects other users, reposts, quotes, and replies", () => {
    expect(
      isTarget(tweet({ user: { id_str: "2", screen_name: "x" } }), "1"),
    ).toBe(false);
    expect(isTarget(tweet({ retweeted_status: {} }), "1")).toBe(false);
    expect(isTarget(tweet({ is_quote_status: true }), "1")).toBe(false);
    expect(isTarget(tweet({ in_reply_to_status_id_str: "99" }), "1")).toBe(
      false,
    );
  });
});

describe("toPost", () => {
  test("expands t.co links into link facets with byte offsets", () => {
    const post = toPost(
      tweet({
        full_text: "記事を書きました https://t.co/abc",
        entities: {
          urls: [
            {
              url: "https://t.co/abc",
              expanded_url: "https://example.com/post",
            },
          ],
        },
      }),
    );
    expect(post.text).toBe("記事を書きました https://example.com/post");
    const byteStart = bytes("記事を書きました ");
    expect(post.facets).toEqual([
      {
        index: {
          byteStart,
          byteEnd: byteStart + bytes("https://example.com/post"),
        },
        features: [
          {
            $type: "app.bsky.richtext.facet#link",
            uri: "https://example.com/post",
          },
        ],
      },
    ]);
  });

  test("removes my own leading mention from replies", () => {
    expect(toPost(tweet({ full_text: "@Me @me  続き @me" })).text).toBe(
      "続き @me",
    );
  });

  test("links to the X post when asked", () => {
    const post = toPost(tweet({ full_text: "動画です" }), {
      linkToSource: true,
    });
    const source = "https://x.com/me/status/100";
    expect(post.text).toBe(`動画です\n${source}`);
    expect(post.facets.map((f) => f.features[0].uri)).toEqual([source]);
    expect(toPost(tweet({}), { linkToSource: true }).text).toBe(source);
  });

  test("removes media links and decodes HTML entities", () => {
    const post = toPost(
      tweet({ full_text: "A &amp; B &lt;3 https://t.co/media" }),
    );
    expect(post).toEqual({ text: "A & B <3", facets: [] });
  });

  test("truncates long text to 300 graphemes and links to the X post", () => {
    const post = toPost(tweet({ full_text: "あ".repeat(400) }));
    const source = "https://x.com/me/status/100";
    const chars = Array.from(new Intl.Segmenter().segment(post.text));
    expect(chars).toHaveLength(300);
    expect(post.text.endsWith(`…\n${source}`)).toBe(true);
    expect(post.facets).toHaveLength(1);
    expect(post.facets[0].features[0].uri).toBe(source);
    expect(post.facets[0].index.byteEnd).toBe(bytes(post.text));
  });
});
