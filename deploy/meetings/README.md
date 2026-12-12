# Meetings server (LiveKit, recorder, Redis)

Runs on the app server next to the API, as its own compose project in `/opt/livekit`. A deploy of the API or web app
does not touch it.

| Thing | Where |
|---|---|
| Compose file | `/opt/livekit/docker-compose.yml` (copy of this folder's) |
| Keys | `/opt/livekit/.env` and `/opt/nandivex/.env`, made on the server |
| Signalling | `wss://app.nandivex.com/livekit`, Caddy forwards only `/livekit/rtc*` |
| Media | ports 7881/tcp and 7882/udp, open in the security group `nandivex-app` |
| Recordings in progress | Docker volume `nandivex-recordings`, mounted in the API as `/recordings` |
| Finished recordings | the platform's S3 bucket, like other stored files |

In `/opt/caddy/Caddyfile`, inside `app.nandivex.com`:

```
handle /livekit/rtc* {
	uri strip_prefix /livekit
	reverse_proxy livekit:7880
}
```

The API needs `LIVEKIT_URL=wss://app.nandivex.com/livekit`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`,
`LIVEKIT_API_URL=http://livekit:7880` and `RECORDINGS_DIR=/recordings`, plus the `recordings` volume in
`/opt/nandivex/docker-compose.yml`.

Update the images with `cd /opt/livekit && docker compose pull && docker compose up -d` when no meeting is running.
