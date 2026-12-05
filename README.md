# Kotohiko

A Cloudflare Worker that forwards your own posts on X to Bluesky.

The name comes from Japanese: _koto_ (言) means "words", and _hiko_ (彦) comes from _yamabiko_ (山彦), the spirit of the mountains that sends your voice back as an echo. Your words, echoed on another network.

> [!NOTE]
> Work in progress. Text, links, and photos of your own posts are forwarded, with a link card for the first link when there are no photos. Threads and videos are not yet.

## How it works

- Every 15 minutes, the Worker fetches your recent posts from X through [SocialData](https://socialdata.tools/) and posts the new ones to Bluesky.
- It forwards your posts and your replies to yourself (threads). Reposts, quotes, and replies to other people are not forwarded.
- Text, links, images, and link cards are carried over. Threads stay threads on Bluesky.
- On the first run it does not forward old posts. It starts from your latest post at that time.
- The forwarded posts are recorded in D1, so each post is forwarded only once.

## HTTP API

Both endpoints need the header `Authorization: Bearer <ADMIN_TOKEN>`.

| Endpoint          | What it does                                                                         |
| ----------------- | ------------------------------------------------------------------------------------ |
| `POST /api/run`   | Runs the forwarding now, without waiting for the next 15-minute run.                 |
| `GET /api/status` | Returns the last seen X post ID, the number of forwarded posts, and the latest five. |

## Stack

- [Cloudflare Workers](https://developers.cloudflare.com/workers/) with Cron Triggers and [D1](https://developers.cloudflare.com/d1/)
- TypeScript and [Hono](https://hono.dev/)
- [Vitest](https://vitest.dev/) with the [Workers Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/)
- [Biome](https://biomejs.dev/)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
