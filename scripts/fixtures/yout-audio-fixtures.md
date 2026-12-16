# YouTube audio test fixtures

`yout-tone.m4a` and `yout-tone.mp3` contain a generated two-second 440 Hz
sine wave, not copyrighted music. They exercise real AAC/MP4 and MP3 containers
in the mocked Yout delivery tests. Generate equivalents with FFmpeg:

```
ffmpeg -f lavfi -i 'sine=frequency=440:duration=2' -c:a aac -b:a 64k yout-tone.m4a
ffmpeg -f lavfi -i 'sine=frequency=440:duration=2' -c:a libmp3lame -b:a 64k yout-tone.mp3
```

`yout-fragmented-muxed.mp4` and `yout-fragmented-audio.mp4` are generated from
those files (and the existing generated `yout-muxed.mp4`) with stream-copy:

```
ffmpeg -i yout-muxed.mp4 -c copy -movflags +frag_keyframe+empty_moov -f mp4 yout-fragmented-muxed.mp4
ffmpeg -i yout-tone.m4a -c copy -movflags +frag_keyframe+empty_moov -f mp4 yout-fragmented-audio.mp4
```

The fragmented fixture tests stripping video track references and video samples
without re-encoding or changing byte offsets. We also verified the extracted
fixture decodes with FFmpeg locally. Fixtures prove only the tested samples
decode; the lightweight validator cannot guarantee arbitrary downloaded files
decode, are complete or contain non-silent audio. Provider and Telegram
requests in these tests are mocked.
