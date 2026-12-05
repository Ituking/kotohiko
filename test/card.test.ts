import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { decodeEntities, linkCard } from "../src/card.ts";

const session = { accessJwt: "jwt", did: "did:plc:me" };
const blob = {
  $type: "blob",
  ref: { $link: "bafy" },
  mimeType: "image/png",
  size: 3,
};

let pages: Record<string, Response | (() => Response)> = {};
const uploads: string[] = [];

beforeEach(() => {
  pages = {};
  uploads.length = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith("/com.atproto.repo.uploadBlob")) {
      uploads.push(new Headers(init?.headers).get("Content-Type") ?? "");
      return Response.json({ blob });
    }
    const page = pages[url];
    if (!page) throw new Error(`unexpected fetch ${url}`);
    return typeof page === "function" ? page() : page;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const html = (head: string) =>
  new Response(`<html><head>${head}</head><body></body></html>`, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });

test("builds a card from Open Graph tags and uploads the image", async () => {
  pages["https://blog.example/post"] = html(
    `<title>Fallback</title>
     <meta property="og:title" content="記事のタイトル">
     <meta property="og:description" content="Summary &amp; more">
     <meta property="og:image" content="/og.png">`,
  );
  pages["https://blog.example/og.png"] = new Response("png", {
    headers: { "Content-Type": "image/png" },
  });

  expect(await linkCard(session, "https://blog.example/post")).toEqual({
    uri: "https://blog.example/post",
    title: "記事のタイトル",
    description: "Summary & more",
    thumb: blob,
  });
  expect(uploads).toEqual(["image/png"]);
});

test("falls back to the title tag and skips a missing image", async () => {
  pages["https://blog.example/plain"] = html(
    `<title> Plain &#39;page&#x27; </title><meta name="description" content="Desc">`,
  );

  expect(await linkCard(session, "https://blog.example/plain")).toEqual({
    uri: "https://blog.example/plain",
    title: "Plain 'page'",
    description: "Desc",
  });
  expect(uploads).toEqual([]);
});

test("keeps the card without a thumbnail when the image is too large", async () => {
  pages["https://blog.example/big"] = html(
    `<meta property="og:title" content="Big"><meta property="og:image" content="https://cdn.example/big.jpg">`,
  );
  pages["https://cdn.example/big.jpg"] = new Response(
    new Uint8Array(1_000_001),
    { headers: { "Content-Type": "image/jpeg" } },
  );

  const card = await linkCard(session, "https://blog.example/big");
  expect(card?.title).toBe("Big");
  expect(card?.thumb).toBeUndefined();
});

test("returns no card for errors, non-HTML, or pages without a title", async () => {
  pages["https://blog.example/404"] = new Response("no", { status: 404 });
  pages["https://blog.example/file.pdf"] = new Response("pdf", {
    headers: { "Content-Type": "application/pdf" },
  });
  pages["https://blog.example/untitled"] = html("");
  pages["https://blog.example/down"] = () => {
    throw new Error("network");
  };

  for (const path of ["404", "file.pdf", "untitled", "down"]) {
    expect(
      await linkCard(session, `https://blog.example/${path}`),
    ).toBeUndefined();
  }
});

test("decodes named and numeric HTML entities", () => {
  expect(decodeEntities("A &amp; B &lt;C&gt; &#12354;&#x3044; &unknown;")).toBe(
    "A & B <C> あい &unknown;",
  );
});
