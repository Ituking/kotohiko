import { type External, type Session, uploadBlob } from "./bluesky.ts";

const MAX_THUMB_BYTES = 1_000_000;
const HEADERS = {
  "User-Agent": "Kotohiko (+https://github.com/Ituking/kotohiko)",
};

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (match, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? match;
    const code =
      name[1].toLowerCase() === "x"
        ? Number.parseInt(name.slice(2), 16)
        : Number(name.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

async function readMeta(res: Response): Promise<Map<string, string>> {
  const meta = new Map<string, string>();
  let title = "";
  await new HTMLRewriter()
    .on("meta", {
      element(el) {
        const key = el.getAttribute("property") ?? el.getAttribute("name");
        const content = el.getAttribute("content");
        if (key && content && !meta.has(key)) {
          meta.set(key, decodeEntities(content));
        }
      },
    })
    .on("title", {
      text(chunk) {
        title += chunk.text;
      },
    })
    .transform(res)
    .arrayBuffer();
  if (title.trim()) meta.set("title", decodeEntities(title.trim()));
  return meta;
}

async function thumb(session: Session, url: URL) {
  const res = await fetch(url, { headers: HEADERS });
  const type = res.headers.get("Content-Type") ?? "";
  if (!res.ok || !type.startsWith("image/")) return undefined;
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > MAX_THUMB_BYTES) return undefined;
  return uploadBlob(session, bytes, type.split(";")[0]);
}

export async function linkCard(
  session: Session,
  uri: string,
): Promise<External | undefined> {
  try {
    const res = await fetch(uri, { headers: HEADERS });
    if (!res.ok || !res.headers.get("Content-Type")?.includes("text/html")) {
      return undefined;
    }
    const meta = await readMeta(res);
    const title =
      meta.get("og:title") ?? meta.get("twitter:title") ?? meta.get("title");
    if (!title) return undefined;
    const card: External = {
      uri,
      title,
      description:
        meta.get("og:description") ??
        meta.get("twitter:description") ??
        meta.get("description") ??
        "",
    };
    const image = meta.get("og:image") ?? meta.get("twitter:image");
    if (image) {
      card.thumb = await thumb(session, new URL(image, res.url || uri)).catch(
        () => undefined,
      );
    }
    return card;
  } catch (error) {
    console.warn(`link card for ${uri} failed`, error);
    return undefined;
  }
}
