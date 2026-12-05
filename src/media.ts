import { type Image, type Session, uploadBlob } from "./bluesky.ts";
import type { Tweet } from "./text.ts";

const MAX_IMAGES = 4;
const MAX_BYTES = 1_000_000;
const SIZES = ["large", "medium", "small"];

async function download(url: string) {
  for (const size of SIZES) {
    const sized = new URL(url);
    sized.searchParams.set("name", size);
    const res = await fetch(sized);
    if (res.status === 404 || res.status === 410) {
      console.warn(`skipped missing image ${sized}`);
      return undefined;
    }
    if (!res.ok) throw new Error(`Image ${res.status}: ${sized}`);
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength <= MAX_BYTES) {
      const type = res.headers.get("Content-Type")?.split(";")[0];
      return { bytes, type: type?.startsWith("image/") ? type : "image/jpeg" };
    }
  }
  return undefined;
}

export async function uploadImages(
  session: Session,
  tweet: Tweet,
): Promise<Image[]> {
  const media = tweet.extended_entities?.media ?? tweet.entities?.media ?? [];
  const images: Image[] = [];
  for (const item of media
    .filter((m) => m.type === "photo")
    .slice(0, MAX_IMAGES)) {
    const file = await download(item.media_url_https);
    if (!file) continue;
    images.push({
      image: await uploadBlob(session, file.bytes, file.type),
      alt: item.ext_alt_text ?? "",
      ...(item.original_info
        ? {
            aspectRatio: {
              width: item.original_info.width,
              height: item.original_info.height,
            },
          }
        : {}),
    });
  }
  return images;
}
