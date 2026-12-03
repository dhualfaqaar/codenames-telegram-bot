# Yout: FAK Labs audio fallback

The selected YouTube ID is the only video passed to the public FAK Labs
[developer API](https://github.com/faizanahmadkhichi/youtube-download-api-docs).
The bot requests MP3 and downloads the documented signed `/dl` response only
when both returned video IDs and format match. It does not send Telegram IDs,
chat IDs, bot tokens, or search terms to that API. Users' selected YouTube video
IDs are shared with the provider, as with the existing external sources.

The signed URL must be HTTPS on the documented origin, and redirects are
rejected. JSON, stream time and size are bounded; incomplete, oversized, HTML,
and structurally invalid MP3 files are rejected. Structural checks cannot prove
the audio decodes or that the provider actually returned the selected song.

The per-isolate limiter is below the API's documented fair-use limits, allows
one request at a time, and backs off after HTTP 429. Other clients may share the
outbound IP and isolates/restarts do not share limiter state, so these local
limits do not guarantee the provider's aggregate per-IP allowance. Never retry
through an alternate account, key or host to bypass a provider's limits.

`npm run test:yout` exercises the adapter and its Worker path using generated
MP3 audio, a mocked provider, and mocked Telegram. It does not prove the API
works for any real video or from Cloudflare. `/youttest <YouTube URL>` in the
owner's private chat reports this stage, but does not upload or decode audio.

## Native request budgets (experimental)

The Yout-specific native stage previously allowed the optional visitor request
or an early client to consume most of its 12-second budget. This experiment
bounds the visitor request and individual player requests, leaving later client
profiles a chance to run; the requested video ID never changes. A mocked slow
client test verifies this control flow, not access from production or delivery.
A shorter deadline can also reject a slow but otherwise healthy response. It is
not a demonstrated fix for the observed upstream failures, and does not change
how SoundCloud selections are resolved.

## Experimental MP4 response handling

The production diagnostic for the reported video showed the FAK API and file
requests returning HTTP 200, followed by rejection before upload. The reason
was not recorded, so this did **not** establish the returned file type or
whether it was complete. A later API response advertised MP3 while its signed
link referenced an upstream MP4; it is still not proof of what bytes arrived
in production. A GitHub-hosted attempt returned 403 and could not inspect the
file.

When complete bytes actually pass the MP4 audio container check, the adapter
now attempts a bounded (20 MiB maximum) no-reencoding extraction that removes
video tracks and validates the resulting audio. It keeps the selected video ID,
and fails closed for unsupported or malformed containers. It continues to
reject redirects, partials and mismatched metadata. Tests compare real FFmpeg
PCM from a synthetic MP4 with its mocked Telegram upload and run the path in
workerd with mocked network traffic. They do not establish live availability,
Telegram delivery, complete playback of a real song, or track identity. Larger
MP4s and fragmented or unsupported containers are not converted.
