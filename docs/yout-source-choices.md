# Yout: explicit choices from free sources

Text searches retain up to five YouTube/Music suggestions and append up to three
relevant options from the pre-existing SoundCloud, JioSaavn and hearthis.at
searches. Each button identifies the source and uploader or artist. Alternative
sources are independent recordings: they are never presented as the selected
YouTube video. Direct YouTube links still return exactly one video and never
search for another recording. Selecting any result resolves that item only.

The search phrase is sent to those external services, as it was before the
YouTube-only search change. They can be unavailable, geographically restricted,
return no relevant matches, or later fail to serve audio. Only hearthis.at
items explicitly marked downloadable are offered; SoundCloud snippets are
excluded. Direct file and SoundCloud URLs are limited to allowed HTTPS hosts;
redirects in this new selection path are rejected. SoundCloud HLS must be a
complete, unencrypted, bounded playlist. An audio container check is applied
before upload; it does not prove full decode, duration, or track identity.

`npm run test:yout` covers these choices and Telegram delivery with mocked
providers and Telegram and real sample audio fixtures. It is not a live test,
and this change does **not** fix the previously observed failure to retrieve
that exact YouTube video. Separate source choices cannot guarantee that the
same recording is available or downloadable.
