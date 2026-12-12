# Playback coverage

See the [full list of decoder modules, codec IDs and input readers](../README.md#format-inventory). The main player decodes media on the device. Conversion is an optional fallback. Decoder names are evidence that a build can attempt a format. They do not verify a whole file, a provider, or a device.

| Area | What the player can do | Limits |
| --- | --- | --- |
| HTTP and HTTPS | Use the public HTTP player in the same tab or the HTTPS player for secure sources | Top-level playback depends on the native browser player. Inline HTTP is subject to mixed-content restrictions and CORS. |
| HLS | Ordered playback for independent MPEG-TS segments. Optional local H.264 and stereo AAC conversion with MediaSource or audio-only conversion for MPEG-TS. Native HLS and HLS.js paths on compatible devices | Alternate renditions, byte ranges, encrypted playlists and fragmented MP4 can require the original player. |
| DASH, CMAF and recordings | Existing adaptive and native playback where the source, browser and codecs agree | No general DRM or guaranteed variant support. No new Smooth Streaming integration. |
| Video | Original decoder includes H.264, HEVC, VP8, VP9, AV1, VVC, MPEG-2, MPEG-4, Theora and MJPEG modules. FFmpeg clip conversion also includes ProRes, DNxHD, CineForm and VC-1 decoders | Profile, device, demuxer, memory and CPU limits apply. No JPEG XS decoder in this FFmpeg build. No promise of HDR metadata, 4K or 8K at full speed. |
| Audio | Original or conversion paths include MP3, AAC, Vorbis, Opus, WMA, AC-3, E-AC-3, DTS, FLAC, ALAC, PCM, AMR, ATRAC variants, Musepack, APE, WavPack, TTA, TAK, WMA Lossless and DSD decoders | No AC-4 or MQA integration. No guaranteed DFF container support, spatial metadata, Atmos, DTS:X, bit-perfect or multichannel passthrough. |
| Containers | The installed FFmpeg build lists MOV/MP4, Matroska/WebM, AVI, MPEG-TS/PS, ASF, FLV, 3GP, MXF, Ogg, WAV, AIFF and DSF input readers among others | File extensions alone do not determine compatibility. Conversion uses the first video stream and available audio tracks. |
| Captions | Local text cues for SRT, VTT, SBV, LRC and basic TTML/DFXP. Other text files including ASS use the FFmpeg WebVTT converter. Embedded tracks depend on the source and decoder | No general bitmap-to-text conversion for VobSub, PGS or DVB. Plain text rendering loses advanced typography, karaoke and placement. |
| Other systems | Existing M3U and Xtream catalog integration remains separate from playback | SMB, NFS, FTP, SFTP, raw RTMP/RTSP, RTP, SRT, RIST, MMS, DLNA, WebRTC signaling, server login integrations, broadcast tuners and licensing systems are separate features. A browser decoder does not implement these transports. |

## Reproducible checks

The media conversion tests run the installed FFmpeg WebAssembly binary with synthetic media in memory. They verify ProRes and ALAC to H.264 and AAC, FLAC to AAC, AC-3 to AAC in MPEG-TS with unchanged video timestamps, recovery after invalid input, and ASS to WebVTT. Queue tests check missing sequences, retries, cancellation, out-of-order completion and continuity counters. Subtitle tests cover plain text parsing and timing. These tests do not replace device testing.

Run the checks from the frontend directory with `npm run test:player` and `npm run test:catalog`. Open [Device player](https://ip-genz.vercel.app/player?stats=1) for the HEVC file with two Dolby tracks. Test both audio selections and allow the clip to reach the end.

## Bundled components

The build serves the unmodified single-thread [@ffmpeg/core 0.12.10 package](https://www.npmjs.com/package/@ffmpeg/core/v/0.12.10) on demand. See its [source and build scripts](https://github.com/ffmpegwasm/ffmpeg.wasm), the [GPL v2 text](../frontend/public/ffmpeg/COPYING.GPLv2.txt), and the existing libmedia license and notices served under /libmedia/. The browser worker passes only media bytes to the converter and restricts FFmpeg input protocols to local files.
