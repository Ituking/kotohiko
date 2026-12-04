import type { Post } from "./text.ts";

const SERVICE = "https://bsky.social/xrpc";

export type Session = { accessJwt: string; did: string };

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

export function createPost(
  session: Session,
  post: Post,
): Promise<{ uri: string; cid: string }> {
  return call(
    "com.atproto.repo.createRecord",
    {
      repo: session.did,
      collection: "app.bsky.feed.post",
      record: {
        $type: "app.bsky.feed.post",
        text: post.text,
        facets: post.facets,
        createdAt: new Date().toISOString(),
      },
    },
    session.accessJwt,
  );
}
