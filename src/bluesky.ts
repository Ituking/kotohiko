import type { Post } from "./text.ts";

const SERVICE = "https://bsky.social/xrpc";

export type Session = {
  accessJwt: string;
  did: string;
  didDoc?: { service?: { id: string; serviceEndpoint: string }[] };
};

async function call<T>(
  method: string,
  body: unknown,
  token?: string,
): Promise<T> {
  const res = await fetch(`${SERVICE}/${method}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Bluesky ${method} ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

export function createSession(env: Env): Promise<Session> {
  return call("com.atproto.server.createSession", {
    identifier: env.BSKY_HANDLE,
    password: env.BSKY_APP_PASSWORD,
  });
}

export type Blob = {
  $type: "blob";
  ref: { $link: string };
  mimeType: string;
  size: number;
};

export type External = {
  uri: string;
  title: string;
  description: string;
  thumb?: Blob;
};

export type Image = {
  image: Blob;
  alt: string;
  aspectRatio?: { width: number; height: number };
};

export type Video = {
  $type: "app.bsky.embed.video";
  video: Blob;
  alt?: string;
  aspectRatio?: { width: number; height: number };
  presentation?: "gif";
};

export type Embed =
  | { $type: "app.bsky.embed.images"; images: Image[] }
  | { $type: "app.bsky.embed.external"; external: External }
  | Video;

export async function getServiceAuth(
  session: Session,
  lxm: string,
): Promise<string> {
  const pds = session.didDoc?.service?.find((s) =>
    s.id.endsWith("#atproto_pds"),
  )?.serviceEndpoint;
  if (!pds) throw new Error("Bluesky session has no PDS endpoint");
  const url = new URL(`${SERVICE}/com.atproto.server.getServiceAuth`);
  url.searchParams.set("aud", `did:web:${new URL(pds).host}`);
  url.searchParams.set("lxm", lxm);
  url.searchParams.set("exp", String(Math.floor(Date.now() / 1000) + 30 * 60));
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${session.accessJwt}` },
  });
  if (!res.ok) {
    throw new Error(
      `Bluesky getServiceAuth ${res.status}: ${await res.text()}`,
    );
  }
  const { token } = await res.json<{ token: string }>();
  return token;
}

export type Ref = { uri: string; cid: string };

export type Reply = { root: Ref; parent: Ref };

export async function uploadBlob(
  session: Session,
  bytes: ArrayBuffer,
  mimeType: string,
): Promise<Blob> {
  const res = await fetch(`${SERVICE}/com.atproto.repo.uploadBlob`, {
    method: "POST",
    headers: {
      "Content-Type": mimeType,
      Authorization: `Bearer ${session.accessJwt}`,
    },
    body: bytes,
  });
  if (!res.ok) {
    throw new Error(`Bluesky uploadBlob ${res.status}: ${await res.text()}`);
  }
  const { blob } = await res.json<{ blob: Blob }>();
  return blob;
}

export function createPost(
  session: Session,
  post: Post,
  embed?: Embed,
  reply?: Reply,
): Promise<Ref> {
  return call(
    "com.atproto.repo.createRecord",
    {
      repo: session.did,
      collection: "app.bsky.feed.post",
      record: {
        $type: "app.bsky.feed.post",
        text: post.text,
        facets: post.facets,
        ...(embed ? { embed } : {}),
        ...(reply ? { reply } : {}),
        createdAt: new Date().toISOString(),
      },
    },
    session.accessJwt,
  );
}
