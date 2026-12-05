import {
  type Blob,
  getServiceAuth,
  type Session,
  type Video,
} from "./bluesky.ts";
import type { Media, Tweet } from "./text.ts";

const VIDEO_SERVICE = "https://video.bsky.app/xrpc";
const MAX_DURATION_MS = 180_000;
const MAX_BYTES = 100_000_000;
const MAX_POLLS = 10;

type JobStatus = {
  jobId?: string;
  state?: string;
  blob?: Blob;
  jobStatus?: JobStatus;
};

export function findVideo(tweet: Tweet): Media | undefined {
  const media = tweet.extended_entities?.media ?? tweet.entities?.media ?? [];
  return media.find((m) => m.type === "video" || m.type === "animated_gif");
}

async function download(media: Media): Promise<Response | undefined> {
  const variants = (media.video_info?.variants ?? [])
    .filter((v) => v.content_type === "video/mp4")
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
  for (const variant of variants) {
    const res = await fetch(variant.url);
    if (res.status === 404 || res.status === 410) return undefined;
    if (!res.ok) throw new Error(`Video ${res.status}: ${variant.url}`);
    const size = Number(res.headers.get("Content-Length"));
    if (size > 0 && size <= MAX_BYTES) return res;
    await res.body?.cancel();
  }
  return undefined;
}

async function readJob(res: Response): Promise<JobStatus> {
  const body = await res.json<JobStatus>().catch((): JobStatus => ({}));
  return body.jobStatus ?? body;
}

export async function uploadVideo(
  session: Session,
  tweet: Tweet,
  media: Media,
  pollIntervalMs = 5_000,
): Promise<Video | undefined> {
  if ((media.video_info?.duration_millis ?? 0) > MAX_DURATION_MS) {
    return undefined;
  }
  const file = await download(media);
  if (!file?.body) return undefined;

  const token = await getServiceAuth(session, "com.atproto.repo.uploadBlob");
  const size = Number(file.headers.get("Content-Length"));
  const { readable, writable } = new FixedLengthStream(size);
  const piped = file.body.pipeTo(writable);
  const url = new URL(`${VIDEO_SERVICE}/app.bsky.video.uploadVideo`);
  url.searchParams.set("did", session.did);
  url.searchParams.set("name", `${tweet.id_str}.mp4`);
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "video/mp4",
      "Content-Length": String(size),
    },
    body: readable,
  });
  await piped;
  if (res.status >= 500) {
    throw new Error(`Bluesky uploadVideo ${res.status}: ${await res.text()}`);
  }
  let job = await readJob(res);

  for (let poll = 0; !job.blob; poll++) {
    if (job.state === "JOB_STATE_FAILED" || !job.jobId) return undefined;
    if (poll === MAX_POLLS) {
      throw new Error(`Bluesky video job ${job.jobId} did not finish`);
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    const status = new URL(`${VIDEO_SERVICE}/app.bsky.video.getJobStatus`);
    status.searchParams.set("jobId", job.jobId);
    job = await readJob(await fetch(status));
  }

  const ratio = media.video_info?.aspect_ratio;
  const aspect = ratio
    ? { width: ratio[0], height: ratio[1] }
    : media.original_info;
  return {
    $type: "app.bsky.embed.video",
    video: job.blob,
    ...(media.ext_alt_text ? { alt: media.ext_alt_text } : {}),
    ...(aspect ? { aspectRatio: aspect } : {}),
    ...(media.type === "animated_gif" ? { presentation: "gif" as const } : {}),
  };
}
