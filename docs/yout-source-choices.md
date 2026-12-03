# Yout: explicit choices from free sources

The bot shows up to eight YouTube/Music suggestions and appends up to three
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
redirects for SoundCloud and JioSaavn are rejected. For hearthis.at,
up to three redirects are followed manually only to HTTPS hosts on its domain;
loops, other destinations and non-audio responses are rejected. SoundCloud HLS must be a
complete, unencrypted, bounded playlist. An audio container check is applied
before upload; it does not prove full decode, duration, or track identity.

`npm run test:yout` covers these choices and Telegram delivery with mocked
providers and Telegram and real sample audio fixtures. It is not a live test,
and this change does **not** fix the previously observed failure to retrieve
that exact YouTube video. Separate source choices cannot guarantee that the
same recording is available or downloadable.


## Experimental phrase search

For multiword text, the bot additionally searches YouTube with the
phrase quoted, in parallel with the existing searches. If no title and artist
fully match, these are offered as suggestions before weak text matches; exact
video IDs remain attached to every button. YouTube can ignore quotes or return
incorrect versions, so no result is claimed to be the original. A one-off web
page lookup outside Cloudflare returned an Angham video for two exact phrases;
this is not a test of the app's InnerTube endpoint, the Worker, or delivery.
The unit and Worker tests mock providers and Telegram. Exact phrase searching
may miss misspellings, omit songs, or find a cover, and adds one search call.
No Genius website API is used: its terms restrict automated harvesting. The
experiment does not fetch, store, or display complete lyrics; one short
phrase is used as a mocked regression fixture.

## Experimental hearthis download redirects

The hearthis source lookup requests up to 12 results before filtering to
downloadable ones. Its selected download URL may follow a maximum of three
validated redirects within hearthis.at/hearthis.app domains. Every response
remains subject to audio validation and size limits; it is never an implicit
replacement for a YouTube choice. The tests use mocked redirects, files and
Telegram. The actual source can redirect outside these domains or reject the
request, so this is not proof of live delivery, nor permission to redistribute
the content.

`FFMPEG=/path/to/ffmpeg npx tsx scripts/check-yout-decode.ts` uses a real
decoder to compare fixture PCM before and after mocked uploads. All provider
and Telegram traffic is mocked; it does not validate any live delivery.

For equally relevant search results, a complete short song-title match can
rank ahead of a different longer title containing the same words. This is a
ranking heuristic, not proof that a result is the original recording. The
search example based on the supplied screenshot uses fabricated results.


## Lyric searches and exact selections

A user observed a previously failing group search, while the exact video
`lqyQnk028IA` was later successfully sent to the group via a direct link.
The group screenshot did not identify the selected search-result video ID,
and the attempts were at different times, so it does not establish whether
the failure was caused by a different result or a transient provider error.

For longer searches with no full title/artist match, exact-phrase YouTube
results now come before unquoted provider results, without padding a successful
phrase search with unrelated Music suggestions. Full title/artist matches are
not padded with weaker matches either. A YouTube results page accessed outside
the Worker returned `lqyQnk028IA` first for the reported lyric query (including
the quoted form); it does not establish Cloudflare search availability. Test
fixtures simulate these responses and group upload; they do not prove the live
search, selected ID, audio decodability or Telegram delivery. The selected
video ID remains unchanged and other sources remain separate explicit choices.

After v119, the user confirmed that the first result for the reported lyric
search sent successfully in the group, but said the other options failed.
Their IDs and provider-stage errors were not supplied, so the cause remains
unknown. A local regression test now exercises the first three buttons and
confirms each is resolved by its own video ID with mocked providers and
Telegram; it is not a live result or proof that those videos are available.
A separate YouTube web-page lookup listed `vL9L_8uUR5Q` as another result;
it is not proof that the production bot offered that same video or that its
FAK download can be extracted. The FAK metadata returned a signed MP4 link
for that ID outside Cloudflare, but the file request returned HTTP 500.

The owner then ran `/youttest` for `vL9L_8uUR5Q` and reported FAK HTTP 200
and MP4 extraction from 7,344,514 bytes. This demonstrates only preparation
for that video at that time, not a group upload or the actual failed choice.

For diagnosis, a failed group selection made by the owner now sends the owner
a private, bounded report of that exact selected YouTube ID, provider stages
and Telegram status, if available. It does not record other users' selections,
chat IDs, titles, signed URLs or audio, nor repeat the upload. This diagnostic
is not itself a fix. Tests use mocked Telegram/providers and workerd.

## SoundCloud failure diagnosis (not a fix)

The owner reported that a SoundCloud choice failed with `unavailable`; that
report included no track ID or failure stage, so it does not establish which
request failed. For the owner's own group selection only, the failure report
now includes the selected numeric track ID and bounded, non-secret stage
statuses (client availability, track/stream/playlist HTTP status, format
counts, validation and Telegram status when reached). It contains no chat ID,
title, client ID, provider URL or media and performs no additional fetch or
retry. Other users' selections do not produce this report. The workerd and
provider tests are mocked and do not establish a live cause or delivery.

[SoundCloud's API terms](https://developers.soundcloud.com/docs/api/terms-of-use)
prohibit copying/ripping API content and offline downloads even where a track is
marked downloadable, absent relevant separate arrangements. This diagnostic
does not add another mechanism for capturing a SoundCloud stream, a bypass, or
an implicit replacement with a different recording. It does not establish
that the existing legacy path is permitted; a compliant audio-distribution
solution requires appropriate permissions or a separately licensed source.

## Reported SoundCloud playlist failure

The owner reported track `2421091956`: track HTTP 200, no progressive streams,
three HLS transcodings, one HLS HTTP 404 and other HTTP 200 responses rejected
before playlist fetch. The old `playlist URL rejected` message did not
distinguish missing or malformed URLs from a host/security-policy mismatch.
It is not proof that the provider returned an allowed link, or that any file
can be sent or decoded. The public widget for this track rendered its title,
but a separate GitHub network probe did not obtain the same API metadata.

The owner-only report now gives a fixed rejection category (missing, malformed,
non-HTTPS, credentials, port, another SoundCloud host, or other host), never a
hostname, path, URL, key or token. The allowlist is unchanged. Duplicate HLS
entries created by overlapping format filters are attempted once per selection;
this reduces duplicate requests but can remove a transient retry and is not a
proven fix. Mocked tests cover the categories, privacy, same track, and no
fetch of rejected hosts; they do not demonstrate production delivery. The
SoundCloud API usage restrictions described above still apply.
