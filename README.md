# Kotohiko

A Cloudflare Worker that forwards your own posts on X to Bluesky.

The name comes from Japanese: _koto_ (言) means "words", and _hiko_ (彦) comes from _yamabiko_ (山彦), the spirit of the mountains that sends your voice back as an echo. Your words, echoed on another network.

> [!NOTE]
> Work in progress. Text, links, photos, videos, and GIFs of your own posts and threads are forwarded, with a link card for the first link when there is no media.

## Architecture

![Kotohiko architecture: SocialData reads my X posts, Cron Triggers start Kotohiko on Cloudflare every 15 minutes, posts go to Bluesky, forwarded posts are recorded in D1, GitHub Actions deploys with cf, and Cloudflare Access lets only me open /api/status](docs/architecture.svg)

## How it works

- Every 15 minutes, the Worker fetches your recent posts from X through [SocialData](https://socialdata.tools/) and posts the new ones to Bluesky.
- It forwards your posts and your replies to yourself (threads). Reposts, quotes, and replies to other people are not forwarded.
- Text, links, images, videos, GIFs, and link cards are carried over. Threads stay threads on Bluesky.
- Videos longer than 3 minutes, or that Bluesky cannot process, are replaced with a link to the post on X.
- On the first run it does not forward old posts. It starts from your latest post at that time.
- The forwarded posts are recorded in D1, so each post is forwarded only once.

## Status page

`GET /api/status` returns the last seen X post ID, the number of forwarded posts, and the latest five.

It is protected by [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/). Open it in a browser and sign in. Requests that did not pass Access get `401`.
To set it up, open the Worker in the Cloudflare dashboard, go to **Access**, select **Protect this Worker behind Access** with **All traffic**, and allow only your own email address.

## Stack

- [Cloudflare Workers](https://developers.cloudflare.com/workers/) with Cron Triggers and [D1](https://developers.cloudflare.com/d1/)
- TypeScript and [Hono](https://hono.dev/)
- [Vitest](https://vitest.dev/) with the [Workers Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/)
- [Biome](https://biomejs.dev/)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
