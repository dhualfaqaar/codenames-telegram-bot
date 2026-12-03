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
