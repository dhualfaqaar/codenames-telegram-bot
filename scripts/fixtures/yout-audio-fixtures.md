# YouTube audio test fixtures

`yout-tone.m4a` and `yout-tone.mp3` contain a generated two-second 440 Hz
sine wave, not copyrighted music. They exercise real AAC/MP4 and MP3 containers
in the mocked Yout delivery tests. Generate equivalents with FFmpeg:

```
ffmpeg -f lavfi -i 'sine=frequency=440:duration=2' -c:a aac -b:a 64k yout-tone.m4a
ffmpeg -f lavfi -i 'sine=frequency=440:duration=2' -c:a libmp3lame -b:a 64k yout-tone.mp3
```

Fixtures prove the tested samples decode; the lightweight container validator
cannot guarantee arbitrary downloaded files decode, are complete or contain
non-silent audio. Provider and Telegram requests in these tests are mocked.
