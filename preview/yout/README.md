# Isolated Yout preview

Run `npx tsx preview/yout/server.mjs`. The standalone Express process is not
imported by the production Worker and does not read Telegram credentials or
send requests to Telegram. No deploy is necessary. It is an in-memory preview;
searches expire after five minutes and a successfully resolved audio file is
kept for two minutes at most, with at most one file kept. On restart all data
is discarded.

The default examples include fictional candidates inspired by the supplied screenshot (try `يوت انغام بالمختصر`). They do not assert actual video IDs, availability, or origin. The default examples are fictional and no audio or upload is simulated as a
success. Live mode calls the current engine (and its external providers); the
sandbox's outbound network restrictions may prevent it from working. If a file
is resolved it is playable locally, not uploaded to Telegram. Neither live-mode
success nor the UI can establish production Worker or Telegram delivery.
