<div align="center">

# 🚀 ipGenz

### Live TV, movies and series in one library

Connect an authorized provider, import an M3U playlist or try a public channel. The web player can decode and convert supported media on your device.

<div style="display: flex; gap: 10px; justify-content: center; align-items: center; margin-top: 20px;">
  <img src="https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white" alt="NestJS" />
  <img src="https://img.shields.io/badge/Prisma-3982CE?style=for-the-badge&logo=Prisma&logoColor=white" alt="Prisma" />
  <img src="https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
</div>

<div style="display: flex; gap: 10px; justify-content: center; align-items: center; margin-top: 10px;">
  <a href="https://github.com/gorantlasadwik/ipGenz">
    <img src="https://img.shields.io/badge/GitHub-100000?style=for-the-badge&logo=github&logoColor=white" alt="GitHub" />
  </a>
  <a href="https://www.linkedin.com/in/sadwik-gorantla-042362282/">
    <img src="https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn" />
  </a>
</div>

</div>

---

[Format inventory](#format-inventory) · [Using your library](#using-your-library) · [Release checks](#release-checks)

## Play a stream

Start with the [ipGenz player](https://ip-genz.vercel.app/player). Enter a media URL and select **Live stream** or **Movie or episode**. HTTPS streams open in the current player. HTTP sources show a choice before you switch sites.

| Option | When to use it |
| --- | --- |
| [Public HTTP player on Surge](http://ipgenz-live.surge.sh/) | Choose **Continue to HTTP** for public streams. The page opens in the same tab and reads media directly from the provider. No player download, extension or media relay is required. |
| **Check HTTPS options** | Check whether the provider serves the stream securely. Public IPTV-org feeds can also have a matching HTTPS source. |
| **Try direct HTTP here** or **Try browser player** | Test browser access without leaving ipGenz. The browser may block the request or upgrade it to HTTPS. |
| [Download the HTML player](https://ip-genz.vercel.app/ipgenz-player.html) | Open the saved document in desktop Chrome and select a channel, file or playlist. The document includes the decoder assets. Live video still needs a connection. |
| [Download the extension ZIP](https://ip-genz.vercel.app/ipgenz-local-player.zip) | Follow the [desktop Chrome and Edge setup guide](docs/local-player.md#desktop-http-extension), then choose **Use installed extension** and approve only trusted media hosts. |
| **Save M3U for VLC** | Export a recognized, unsigned public channel and open the playlist in an external player. Private links are excluded. |

To try the round trip, choose **Malappuram Cable Vision** in the HTTP player. Select **Back to ipGenz** to return to HTTPS, or choose an HTTPS channel from **Load IPTV-org directory**. Both directions ask for confirmation. **Stay here** cancels without stopping the current stream.

**Keep private links on HTTPS.** HTTP pages can be read and changed in transit. Your login and profile stay on Vercel. For recognized public feeds the players exchange a channel ID. Other addresses stay on the original page. The HTTPS app remembers the originating section in the same tab. It can restore the list or offer to reopen the original public channel. The HTTP site has no access to the private library.

Browser security, cross-origin permissions, codec support, CPU speed and bandwidth affect playback. A browser can warn before opening HTTP. See [playback coverage](docs/playback-coverage.md) and [player troubleshooting](docs/local-player.md).

## Using your library

- **First sign-in.** Create an account and choose whether to add the [IPTV-org public playlist](https://github.com/iptv-org/iptv). The checkbox starts off. Signup creates the first profile. The Home page checks the import in the background. Open Providers to retry a failed import. Public channels can change or go offline.
- **Search and return.** Global search remembers the query and horizontal result positions. In Movies, Series and Live TV, the **All Items** field filters immediately. It follows the selected category and shows the number of matches. Names beginning with your query appear first. A one-letter search ignores common quality and availability labels. Clear with × or Escape. This tab remembers the profile’s selected category, both searches, sorting, page size and scroll positions in the grid and category list. Use Back from a title or the source picker.
- **Sources.** Matching titles are grouped. Choose the provider before playback. Regional names and release years can distinguish different versions. Importing local files keeps their catalog on the device.
- **Home.** Continue watching opens the saved movie or episode. Recent titles and top channels use up to 80 distinct openings in this browser. Personal picks favor categories you open, save or watch, excluding the related titles you already selected. New profiles see catalog shelves until the app has enough activity to personalize them.
- **Binge watching.** Start or resume a series with the standard video player. Previous and Next follow episode number across ordered seasons. A media-time countdown pauses with the video. Cancel stays in effect for that episode. The next episode starts at the end if autoplay is on and the browser permits playback.
- **Picture.** Fit preserves the frame. Fill crops to the screen. Stretch uses both dimensions. Select a fixed 16:9, 4:3 or 21:9 shape, adjust horizontal and vertical size independently from 75% to 225%, or choose fullscreen. Auto crop analyzes small frame samples for consistent black margins. Dark scenes, captions, protected content or a browser that blocks pixel reads can prevent detection. Manual sizing remains available. Settings are local to each origin.
- **Preferences.** Choose card width, corners, accent color, hover motion, detail labels, contrast, visible shelves, autoplay, countdown length, spoiler hiding and schedule country in [Settings](https://ip-genz.vercel.app/settings). Disable or clear local title activity independently of account progress.

### Private rooms with voice and video

A host and up to three friends can watch together without an ipGenz account. Open [Create room](https://ip-genz.vercel.app/party) from Home or **Watch with friends** on a movie, series or channel. Use the HTTPS site in a recent browser.

1. Choose **Create private room**. Copy the six-character code or the room link and send it privately to your friends. Keep the room tab open.
2. Friends open the link or choose **Join a friend**, enter the code and select **Request to join**. The host chooses **Admit** or **Decline** for each person. Display names are self-selected. Confirm who is joining before admitting someone.
3. **Mic** and **Camera** start off. All admitted participants receive active tracks, including guests joining later. The host can remove guests or end the room. Refreshing the page disconnects that participant.
4. The host opens **Choose from my library** and searches Live TV, Movies or Series. Pick a source for duplicate titles, or choose an episode to queue that episode and the ones after it. Signed-out participants can try the sample queue or a public DW broadcast. Signed-in hosts can find those channels under **Live TV** → **Samples**.
5. Everyone gets the wide theatre player with camera previews below. Choose audio, subtitles, picture settings and quality on your own device where available. A mobile browser may need a tap on **Start on this device** or an audio control.
6. Use **Pause for everyone** or **Resume for everyone** to control the room. Host seeks and speed changes apply to recordings. A viewer who buffers catches up independently. **Sync now** retries alignment locally. Rejoining restores the current selection and clock.
7. **Share videos** sends the playback of a local file. **Share tab or screen** sends the selected surface. These are separate peer-to-peer presentations with the presenter's audio mix.

**How synchronized playback works**

Every device fetches library video directly from an accessible source. The host sends the title, episode or public feed identifier and playback timing over the room data channel. Public directory entries can be resolved locally when a compatible HTTPS feed exists. Each viewer needs access to private titles through their own playlist. If the name or edition differs, use **Choose my copy** and select the same broadcast or cut. Provider connection limits, cross-origin restrictions and HTTPS availability still apply.

The normal on-demand and live players run locally. Devices estimate the host clock from round trips. Small timing differences can be corrected gradually and larger differences by seeking. The live player samples presented frames and maps them to broadcast timestamps. A healthy host refreshes the reference over the data channel. Compatible HLS playlists without timestamps can match the segment number and discontinuity instead. A host pause sends a frame position so other players can seek to that frame. The status shows **Broadcast clock**, **Segment sync** or **Local live edge** when no common timing is available. Resuming a live broadcast returns to current programming. Independent feeds, unseekable video, device load and network conditions can leave viewers seconds apart. Buffering and audio or subtitle changes never send a room pause.

**What goes where**

- The existing Render API matches people through `POST /party`. It holds a short code, random session tokens, display names and temporary WebRTC connection messages in process memory. Those messages can include a room title and network addresses. The host polls while the room is open. An unanswered join request expires after 90 seconds. Late ICE candidates are exchanged only between the admitted pair during setup. Connection messages are cleared after matching or expire after 45 seconds per step. The room expires after two minutes without a host check-in. No room records are written to the database.
- The optional link puts the code after `#` and the page removes it on opening. Keep the code private. A server restart or a long background pause can expire it. Existing direct calls can continue while the host gets a new code. The in-memory matcher assumes one API instance. Set `NEXT_PUBLIC_API_URL` to the API origin before building the frontend.
- Browsers use [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/) on UDP port 3478 to discover public network addresses. This exposes your public IP to the discovery service and can expose network addresses to other participants. Voice, camera, shared audio and shared video travel directly between browsers over WebRTC. Neither Render nor STUN carries media. No TURN relay is configured.
- The app requests [a fresh set of ICE candidates](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/createOffer#icerestart) when a connection stalls or drops. Some firewalls and NAT configurations [prevent direct connections](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Protocols). If recovery fails, rejoin using the host’s current code on a network that permits direct WebRTC calls.
- Only camera, microphone and explicit file or screen presentations use WebRTC media tracks. Provider logins, playlist URLs and original files stay on the originating device. A shared screen can expose notifications and other private information. Only share content you are permitted to show. [Screen sharing](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia), tab audio and capture of a playing video depend on the browser and platform. Protected video may appear blank.

**Call quality.** WebRTC encodes and decodes live audio and video on the participants’ devices. The camera requests 320 × 180 at 12 fps when available. Its per-peer target ceiling is 128 kb/s, lowered to 78 kb/s during a presentation and 42 kb/s at the lowest tier. The presentation has its own video and audio tracks. The player samples received packet loss and jitter every four seconds. Congestion can lower the outgoing rate after one interval. Recovery takes five healthy intervals per step. If [sender controls](https://developer.mozilla.org/en-US/docs/Web/API/RTCRtpSender/setParameters) are unsupported, the app tries a simpler bitrate limit and then camera capture constraints. Browser limits, retransmissions, hardware and upstream capacity affect results. No connection is guaranteed lossless.

### Public broadcasts and trending shows

The [dashboard](https://ip-genz.vercel.app/home) offers three public DW broadcasts. Join a room, share its link, react and leave. The client plays the broadcaster's video directly. The API exchanges attendance and reactions only. Viewers follow their own live edge, so devices can be a few seconds apart. Counts represent active accounts in a room on the current API instance. They expire after 45 seconds without a heartbeat and reset on restart. The most attended active room is marked trending. This measures ipGenz room activity, not worldwide channel ratings.

The optional popular shows shelf uses the [TVmaze schedule](https://www.tvmaze.com/api#show-schedule) for the selected country and current day, sorted by the show's popularity weight. Selecting a poster searches your own catalog. A listing does not guarantee availability. [TVmaze data is licensed under CC BY-SA](https://www.tvmaze.com/api#licensing). The browser requests the public schedule and artwork directly. The page links to each show's TVmaze entry.

Design references include [Jellyfin users on home screen organization](https://www.reddit.com/r/jellyfin/comments/1tyzgla/how_do_you_organize_your_home_screen/), [Plex playback preferences](https://support.plex.tv/articles/htpc-settings/) and the open source projects [WatchParty](https://github.com/howardchung/watchparty) and [Together](https://github.com/chtnnh/together).

## Screenshots from earlier releases

| Cinematic Home Dashboard | Landing Page |
|---|---|
| <img src="docs/images/dashboard.png" width="100%" /> | <img src="docs/images/landing-v3.png" width="100%" /> |
| **Movies Library Catalog** | **Movie Details & Metadata** |
| <img src="docs/images/movies-v3.png" width="100%" /> | <img src="docs/images/movie-description-page.png" width="100%" /> |
| **High-Performance Movie Player** | **Advanced Alternate Video Player** |
| <img src="docs/images/movie-player-v3.png" width="100%" /> | <img src="docs/images/movie-player-another-example.png" width="100%" /> |
| **Live TV Category Guide** | **Live TV Player with Embedded EPG** |
| <img src="docs/images/live-tv-v3.png" width="100%" /> | <img src="docs/images/live-tv-screaming-player-v3.png" width="100%" /> |
| **Series & Boxsets Navigator** | **Personal Library & Favorites** |
| <img src="docs/images/series-v3.png" width="100%" /> | <img src="docs/images/library-page.png" width="100%" /> |
| **IPTV Provider Integration** | **Real-Time Playlist Synchronization** |
| <img src="docs/images/provider-page-v3.png" width="100%" /> | <img src="docs/images/playlist-sync-v3.png" width="100%" /> |

---

## Live video and audio conversion

On the [HTTPS player](https://ip-genz.vercel.app/player) or the [public HTTP player](http://ipgenz-live.surge.sh/), open a live HLS link and choose **Transcode live**. Use this when your browser struggles with a channel's video or sound. Compatible streams can stay on original playback for full quality and lower CPU usage.

| Playback mode | What runs on your device |
| --- | --- |
| Original | Native video, HLS.js or the advanced libmedia decoder. Resolution, captions and audio tracks depend on the stream. |
| Transcode live | A browser worker runs FFmpeg on each clear, independently decodable HLS segment. The player feeds H.264 video and stereo AAC audio to one MediaSource timeline in sequence. |
| Convert audio to AAC | The advanced player copies the original video and converts audio for eligible MPEG-TS HLS streams. |
| Convert clip on device | Short recordings convert to MP4 with H.264 up to 720p and stereo AAC. Remote clips need a readable response with a known size of at most 96 MiB. |

**Auto** starts with a 480p output limit and can step down to 360p or 240p when encoding is slow. You can choose a fixed limit up to 720p. Changing resolution or the embedded audio track reopens the stream. **Original** leaves conversion mode. **Stats** shows processed segments, playback time, frame drops, interruptions and buffer depth. The initial FFmpeg download and prebuffer add startup time and live delay.

Both builds ship **35 base decoder modules** for advanced playback. The FFmpeg build lists **465 decodable codec IDs** across 256 video and image codecs, 189 audio codecs and 20 subtitle codecs. It also lists 335 input readers. Those categories overlap with the player modules. These are build inventories. Only a subset has been tested with live media.

Live conversion requires MediaSource, WebAssembly, workers, browser-readable media and sufficient processing speed. Separate audio playlists, encrypted inputs, byte ranges, partial segments, and continuous non-HLS transports require other playback paths. Live conversion does not preserve subtitles, HDR or surround sound. See [tested formats and limits](docs/playback-coverage.md).

---

## Format inventory

Both static player builds package the same decoders. Expand a table to find a codec or container by name. Counts are taken directly from the bundled libmedia files and FFmpeg WebAssembly registries. Several readers accept multiple aliases. A decoder being present does not guarantee real-time playback, output encoding, or support for every stream that uses it.

| Input or feature | What you can try |
| --- | --- |
| Catalog | M3U and M3U8 playlist files, provider playlists and Xtream Codes |
| Streaming | HTTP on the public HTTP player, HTTPS, native media, HLS including MPEG-TS and compatible fMP4 variants, and supported DASH sources on the advanced player |
| Files and direct recordings | Browser or advanced playback where compatible, plus optional FFmpeg clip conversion subject to size and access limits |
| Local text captions | SRT, WebVTT, SBV, LRC, basic TTML and DFXP. Conversion to WebVTT can handle additional readable text tracks including ASS. Bitmap subtitle decoding does not provide text recognition. |
| Live conversion output | H.264 and stereo AAC in fragmented MP4, or the original video with AAC in the separate audio-only conversion path |

The 465 codec IDs include still images and subtitle decoders. The 335 readers cover containers, raw streams, image sequences and other inputs. Some require auxiliary files, devices, or transports the web app cannot open. The advanced modules and FFmpeg registries overlap. Browser-native capabilities vary with the OS and browser. For actual playback requirements see [coverage and limits](docs/playback-coverage.md).

<!-- media-inventory -->

| Advanced player modules | Count | Names |
| --- | ---: | --- |
| Video | 16 | av1, dvvideo, h261, h263, h264, hevc, mjpeg, mpeg2video, mpeg4, msmpeg4, rv, theora, vp8, vp9, vvc, wmv |
| Audio | 14 | aac, ac3, adpcm, dca, dvaudio, eac3, flac, mp3, opus, pcm, ra, speex, vorbis, wma |
| Image | 5 | bmp, gif, png, tiff, webp |

<details>
<summary>Video and image codecs (256)</summary>

| Identifier and aliases | Description |
| --- | --- |
| 012v | Uncompressed 4:2:2 10-bit |
| 4xm | 4X Movie |
| 8bps | QuickTime 8BPS video |
| aasc | Autodesk RLE |
| agm | Amuse Graphics Movie |
| aic | Apple Intermediate Codec |
| alias_pix | Alias/Wavefront PIX image |
| amv | AMV Video |
| anm | Deluxe Paint Animation |
| ansi | ASCII/ANSI art |
| apng | APNG (Animated Portable Network Graphics) image |
| arbc | Gryphon's Anim Compressor |
| argo | Argonaut Games Video |
| asv1 | ASUS V1 |
| asv2 | ASUS V2 |
| aura | Auravision AURA |
| aura2 | Auravision Aura 2 |
| av1 | Alliance for Open Media AV1 |
| avrn | Avid AVI Codec |
| avrp | Avid 1:1 10-bit RGB Packer |
| avs | AVS (Audio Video Standard) video |
| avui | Avid Meridien Uncompressed |
| ayuv | Uncompressed packed MS 4:4:4:4 |
| bethsoftvid | Bethesda VID video |
| bfi | Brute Force & Ignorance |
| binkvideo | Bink video |
| bintext | Binary text |
| bitpacked | Bitpacked |
| bmp | BMP (Windows and OS/2 bitmap) |
| bmv_video | Discworld II BMV video |
| brender_pix | BRender PIX image |
| c93 | Interplay C93 |
| cavs | Chinese AVS (Audio Video Standard) (AVS1-P2, JiZhun profile) |
| cdgraphics | CD Graphics video |
| cdtoons | CDToons video |
| cdxl | Commodore CDXL video |
| cfhd | GoPro CineForm HD |
| cinepak | Cinepak |
| clearvideo | Iterated Systems ClearVideo |
| cljr | Cirrus Logic AccuPak |
| cllc | Canopus Lossless Codec |
| cmv | Electronic Arts CMV video (decoders: eacmv ) |
| cpia | CPiA video format |
| cri | Cintel RAW |
| cscd | CamStudio (decoders: camstudio ) |
| cyuv | Creative YUV (CYUV) |
| dds | DirectDraw Surface image decoder |
| dfa | Chronomaster DFA |
| dirac | Dirac (encoders: vc2 ) |
| dnxhd | VC3/DNxHD |
| dpx | DPX (Digital Picture Exchange) image |
| dsicinvideo | Delphine Software International CIN video |
| dvvideo | DV (Digital Video) |
| dxa | Feeble Files/ScummVM DXA |
| dxtory | Dxtory |
| dxv | Resolume DXV |
| escape124 | Escape 124 |
| escape130 | Escape 130 |
| exr | OpenEXR image |
| ffv1 | FFmpeg video codec #1 |
| ffvhuff | Huffyuv FFmpeg variant |
| fic | Mirillis FIC |
| fits | FITS (Flexible Image Transport System) |
| flashsv | Flash Screen Video v1 |
| flashsv2 | Flash Screen Video v2 |
| flic | Autodesk Animator Flic video |
| flv1 | FLV / Sorenson Spark / Sorenson H.263 (Flash Video) (decoders: flv ) (encoders: flv ) |
| fmvc | FM Screen Capture Codec |
| fraps | Fraps |
| frwu | Forward Uncompressed |
| g2m | Go2Meeting |
| gdv | Gremlin Digital Video |
| gem | GEM Raster image |
| gif | CompuServe GIF (Graphics Interchange Format) |
| h261 | H.261 |
| h263 | H.263 / H.263-1996, H.263+ / H.263-1998 / H.263 version 2 |
| h263i | Intel H.263 |
| h263p | H.263+ / H.263-1998 / H.263 version 2 |
| h264 | H.264 / AVC / MPEG-4 AVC / MPEG-4 part 10 (encoders: libx264 libx264rgb ) |
| hap | Vidvox Hap |
| hevc | H.265 / HEVC (High Efficiency Video Coding) (encoders: libx265 ) |
| hnm4video | HNM 4 video |
| hq_hqa | Canopus HQ/HQA |
| hqx | Canopus HQX |
| huffyuv | HuffYUV |
| hymt | HuffYUV MT |
| idcin | id Quake II CIN video (decoders: idcinvideo ) |
| idf | iCEDraw text |
| iff_ilbm | IFF ACBM/ANIM/DEEP/ILBM/PBM/RGB8/RGBN (decoders: iff ) |
| imm4 | Infinity IMM4 |
| imm5 | Infinity IMM5 |
| indeo2 | Intel Indeo 2 |
| indeo3 | Intel Indeo 3 |
| indeo4 | Intel Indeo Video Interactive 4 |
| indeo5 | Intel Indeo Video Interactive 5 |
| interplayvideo | Interplay MVE video |
| ipu | IPU Video |
| jpeg2000 | JPEG 2000 |
| jpegls | JPEG-LS |
| jv | Bitmap Brothers JV video |
| kgv1 | Kega Game Video |
| kmvc | Karl Morton's video codec |
| lagarith | Lagarith lossless |
| loco | LOCO |
| lscr | LEAD Screen Capture |
| m101 | Matrox Uncompressed SD |
| mad | Electronic Arts Madcow Video (decoders: eamad ) |
| magicyuv | MagicYUV video |
| mdec | Sony PlayStation MDEC (Motion DECoder) |
| mimic | Mimic |
| mjpeg | Motion JPEG |
| mjpegb | Apple MJPEG-B |
| mmvideo | American Laser Games MM Video |
| mobiclip | MobiClip Video |
| motionpixels | Motion Pixels video |
| mpeg1video | MPEG-1 video |
| mpeg2video | MPEG-2 video (decoders: mpeg2video mpegvideo ) |
| mpeg4 | MPEG-4 part 2 |
| msa1 | MS ATC Screen |
| mscc | Mandsoft Screen Capture Codec |
| msmpeg4v1 | MPEG-4 part 2 Microsoft variant version 1 |
| msmpeg4v2 | MPEG-4 part 2 Microsoft variant version 2 |
| msmpeg4v3 | MPEG-4 part 2 Microsoft variant version 3 (decoders: msmpeg4 ) (encoders: msmpeg4 ) |
| msp2 | Microsoft Paint (MSP) version 2 |
| msrle | Microsoft RLE |
| mss1 | MS Screen 1 |
| mss2 | MS Windows Media Video V9 Screen |
| msvideo1 | Microsoft Video 1 |
| mszh | LCL (LossLess Codec Library) MSZH |
| mts2 | MS Expression Encoder Screen |
| mv30 | MidiVid 3.0 |
| mvc1 | Silicon Graphics Motion Video Compressor 1 |
| mvc2 | Silicon Graphics Motion Video Compressor 2 |
| mvdv | MidiVid VQ |
| mvha | MidiVid Archive Codec |
| mwsc | MatchWare Screen Capture Codec |
| mxpeg | Mobotix MxPEG video |
| notchlc | NotchLC |
| nuv | NuppelVideo/RTJPEG |
| paf_video | Amazing Studio Packed Animation File Video |
| pam | PAM (Portable AnyMap) image |
| pbm | PBM (Portable BitMap) image |
| pcx | PC Paintbrush PCX image |
| pfm | PFM (Portable FloatMap) image |
| pgm | PGM (Portable GrayMap) image |
| pgmyuv | PGMYUV (Portable GrayMap YUV) image |
| pgx | PGX (JPEG2000 Test Format) |
| phm | PHM (Portable HalfFloatMap) image |
| photocd | Kodak Photo CD |
| pictor | Pictor/PC Paint |
| pixlet | Apple Pixlet |
| png | PNG (Portable Network Graphics) image |
| ppm | PPM (Portable PixelMap) image |
| prores | Apple ProRes (iCodec Pro) (encoders: prores prores_aw prores_ks ) |
| prosumer | Brooktree ProSumer Video |
| psd | Photoshop PSD file |
| ptx | V.Flash PTX image |
| qdraw | Apple QuickDraw |
| qoi | QOI (Quite OK Image) |
| qpeg | Q-team QPEG |
| qtrle | QuickTime Animation (RLE) video |
| r10k | AJA Kona 10-bit RGB Codec |
| r210 | Uncompressed RGB 10-bit |
| rasc | RemotelyAnywhere Screen Capture |
| rawvideo | raw video |
| rl2 | RL2 video |
| roq | id RoQ video (decoders: roqvideo ) (encoders: roqvideo ) |
| rpza | QuickTime video (RPZA) |
| rscc | innoHeim/Rsupport Screen Capture Codec |
| rv10 | RealVideo 1.0 |
| rv20 | RealVideo 2.0 |
| rv30 | RealVideo 3.0 |
| rv40 | RealVideo 4.0 |
| sanm | LucasArts SANM/SMUSH video |
| scpr | ScreenPressor |
| screenpresso | Screenpresso |
| sga | Digital Pictures SGA Video |
| sgi | SGI image |
| sgirle | SGI RLE 8-bit |
| sheervideo | BitJazz SheerVideo |
| simbiosis_imx | Simbiosis Interactive IMX Video |
| smackvideo | Smacker video (decoders: smackvid ) |
| smc | QuickTime Graphics (SMC) |
| smvjpeg | Sigmatel Motion Video |
| snow | Snow |
| sp5x | Sunplus JPEG (SP5X) |
| speedhq | NewTek SpeedHQ |
| srgc | Screen Recorder Gold Codec |
| sunrast | Sun Rasterfile image |
| svq1 | Sorenson Vector Quantizer 1 / Sorenson Video 1 / SVQ1 |
| svq3 | Sorenson Vector Quantizer 3 / Sorenson Video 3 / SVQ3 |
| targa | Truevision Targa image |
| targa_y216 | Pinnacle TARGA CineWave YUV16 |
| tdsc | TDSC |
| tgq | Electronic Arts TGQ video (decoders: eatgq ) |
| tgv | Electronic Arts TGV video (decoders: eatgv ) |
| theora | Theora (encoders: libtheora ) |
| thp | Nintendo Gamecube THP video |
| tiertexseqvideo | Tiertex Limited SEQ video |
| tiff | TIFF image |
| tmv | 8088flex TMV |
| tqi | Electronic Arts TQI video (decoders: eatqi ) |
| truemotion1 | Duck TrueMotion 1.0 |
| truemotion2 | Duck TrueMotion 2.0 |
| truemotion2rt | Duck TrueMotion 2.0 Real Time |
| tscc | TechSmith Screen Capture Codec (decoders: camtasia ) |
| tscc2 | TechSmith Screen Codec 2 |
| txd | Renderware TXD (TeXture Dictionary) image |
| ulti | IBM UltiMotion (decoders: ultimotion ) |
| utvideo | Ut Video |
| v210 | Uncompressed 4:2:2 10-bit |
| v210x | Uncompressed 4:2:2 10-bit |
| v308 | Uncompressed packed 4:4:4 |
| v408 | Uncompressed packed QT 4:4:4:4 |
| v410 | Uncompressed 4:4:4 10-bit |
| vb | Beam Software VB |
| vble | VBLE Lossless Codec |
| vbn | Vizrt Binary Image |
| vc1 | SMPTE VC-1 |
| vc1image | Windows Media Video 9 Image v2 |
| vcr1 | ATI VCR1 |
| vixl | Miro VideoXL (decoders: xl ) |
| vmdvideo | Sierra VMD video |
| vmnc | VMware Screen Codec / VMware Video |
| vp3 | On2 VP3 |
| vp4 | On2 VP4 |
| vp5 | On2 VP5 |
| vp6 | On2 VP6 |
| vp6a | On2 VP6 (Flash version, with alpha channel) |
| vp6f | On2 VP6 (Flash version) |
| vp7 | On2 VP7 |
| vp8 | On2 VP8 (decoders: vp8 libvpx ) (encoders: libvpx ) |
| vp9 | Google VP9 (decoders: vp9 libvpx-vp9 ) (encoders: libvpx-vp9 ) |
| wcmv | WinCAM Motion Video |
| webp | WebP (encoders: libwebp_anim libwebp ) |
| wmv1 | Windows Media Video 7 |
| wmv2 | Windows Media Video 8 |
| wmv3 | Windows Media Video 9 |
| wmv3image | Windows Media Video 9 Image |
| wnv1 | Winnov WNV1 |
| wrapped_avframe | AVFrame to AVPacket passthrough |
| ws_vqa | Westwood Studios VQA (Vector Quantized Animation) video (decoders: vqavideo ) |
| xan_wc3 | Wing Commander III / Xan |
| xan_wc4 | Wing Commander IV / Xxan |
| xbin | eXtended BINary text |
| xbm | XBM (X BitMap) image |
| xface | X-face image |
| xpm | XPM (X PixMap) image |
| xwd | XWD (X Window Dump) image |
| y41p | Uncompressed YUV 4:1:1 12-bit |
| ylc | YUY2 Lossless Codec |
| yop | Psygnosis YOP Video |
| yuv4 | Uncompressed packed 4:2:0 |
| zerocodec | ZeroCodec Lossless Video |
| zlib | LCL (LossLess Codec Library) ZLIB |
| zmbv | Zip Motion Blocks Video |

</details>

<details>
<summary>Audio codecs (189)</summary>

| Identifier and aliases | Description |
| --- | --- |
| 8svx_exp | 8SVX exponential |
| 8svx_fib | 8SVX fibonacci |
| aac | AAC (Advanced Audio Coding) (decoders: aac aac_fixed ) |
| aac_latm | AAC LATM (Advanced Audio Coding LATM syntax) |
| ac3 | ATSC A/52A (AC-3) (decoders: ac3 ac3_fixed ) (encoders: ac3 ac3_fixed ) |
| acelp.kelvin | Sipro ACELP.KELVIN |
| adpcm_4xm | ADPCM 4X Movie |
| adpcm_adx | SEGA CRI ADX ADPCM |
| adpcm_afc | ADPCM Nintendo Gamecube AFC |
| adpcm_agm | ADPCM AmuseGraphics Movie AGM |
| adpcm_aica | ADPCM Yamaha AICA |
| adpcm_argo | ADPCM Argonaut Games |
| adpcm_ct | ADPCM Creative Technology |
| adpcm_dtk | ADPCM Nintendo Gamecube DTK |
| adpcm_ea | ADPCM Electronic Arts |
| adpcm_ea_maxis_xa | ADPCM Electronic Arts Maxis CDROM XA |
| adpcm_ea_r1 | ADPCM Electronic Arts R1 |
| adpcm_ea_r2 | ADPCM Electronic Arts R2 |
| adpcm_ea_r3 | ADPCM Electronic Arts R3 |
| adpcm_ea_xas | ADPCM Electronic Arts XAS |
| adpcm_g722 | G.722 ADPCM (decoders: g722 ) (encoders: g722 ) |
| adpcm_g726 | G.726 ADPCM (decoders: g726 ) (encoders: g726 ) |
| adpcm_g726le | G.726 ADPCM little-endian (decoders: g726le ) (encoders: g726le ) |
| adpcm_ima_acorn | ADPCM IMA Acorn Replay |
| adpcm_ima_alp | ADPCM IMA High Voltage Software ALP |
| adpcm_ima_amv | ADPCM IMA AMV |
| adpcm_ima_apc | ADPCM IMA CRYO APC |
| adpcm_ima_apm | ADPCM IMA Ubisoft APM |
| adpcm_ima_cunning | ADPCM IMA Cunning Developments |
| adpcm_ima_dat4 | ADPCM IMA Eurocom DAT4 |
| adpcm_ima_dk3 | ADPCM IMA Duck DK3 |
| adpcm_ima_dk4 | ADPCM IMA Duck DK4 |
| adpcm_ima_ea_eacs | ADPCM IMA Electronic Arts EACS |
| adpcm_ima_ea_sead | ADPCM IMA Electronic Arts SEAD |
| adpcm_ima_iss | ADPCM IMA Funcom ISS |
| adpcm_ima_moflex | ADPCM IMA MobiClip MOFLEX |
| adpcm_ima_mtf | ADPCM IMA Capcom's MT Framework |
| adpcm_ima_oki | ADPCM IMA Dialogic OKI |
| adpcm_ima_qt | ADPCM IMA QuickTime |
| adpcm_ima_rad | ADPCM IMA Radical |
| adpcm_ima_smjpeg | ADPCM IMA Loki SDL MJPEG |
| adpcm_ima_ssi | ADPCM IMA Simon & Schuster Interactive |
| adpcm_ima_wav | ADPCM IMA WAV |
| adpcm_ima_ws | ADPCM IMA Westwood |
| adpcm_ms | ADPCM Microsoft |
| adpcm_mtaf | ADPCM MTAF |
| adpcm_psx | ADPCM Playstation |
| adpcm_sbpro_2 | ADPCM Sound Blaster Pro 2-bit |
| adpcm_sbpro_3 | ADPCM Sound Blaster Pro 2.6-bit |
| adpcm_sbpro_4 | ADPCM Sound Blaster Pro 4-bit |
| adpcm_swf | ADPCM Shockwave Flash |
| adpcm_thp | ADPCM Nintendo THP |
| adpcm_thp_le | ADPCM Nintendo THP (Little-Endian) |
| adpcm_vima | LucasArts VIMA audio |
| adpcm_xa | ADPCM CDROM XA |
| adpcm_yamaha | ADPCM Yamaha |
| adpcm_zork | ADPCM Zork |
| alac | ALAC (Apple Lossless Audio Codec) |
| amr_nb | AMR-NB (Adaptive Multi-Rate NarrowBand) (decoders: amrnb ) |
| amr_wb | AMR-WB (Adaptive Multi-Rate WideBand) (decoders: amrwb ) |
| ape | Monkey's Audio |
| aptx | aptX (Audio Processing Technology for Bluetooth) |
| aptx_hd | aptX HD (Audio Processing Technology for Bluetooth) |
| atrac1 | ATRAC1 (Adaptive TRansform Acoustic Coding) |
| atrac3 | ATRAC3 (Adaptive TRansform Acoustic Coding 3) |
| atrac3al | ATRAC3 AL (Adaptive TRansform Acoustic Coding 3 Advanced Lossless) |
| atrac3p | ATRAC3+ (Adaptive TRansform Acoustic Coding 3+) (decoders: atrac3plus ) |
| atrac3pal | ATRAC3+ AL (Adaptive TRansform Acoustic Coding 3+ Advanced Lossless) (decoders: atrac3plusal ) |
| atrac9 | ATRAC9 (Adaptive TRansform Acoustic Coding 9) |
| avc | On2 Audio for Video Codec (decoders: on2avc ) |
| binkaudio_dct | Bink Audio (DCT) |
| binkaudio_rdft | Bink Audio (RDFT) |
| bmv_audio | Discworld II BMV audio |
| comfortnoise | RFC 3389 Comfort Noise |
| cook | Cook / Cooker / Gecko (RealAudio G2) |
| derf_dpcm | DPCM Xilam DERF |
| dfpwm | DFPWM (Dynamic Filter Pulse Width Modulation) |
| dolby_e | Dolby E |
| dsd_lsbf | DSD (Direct Stream Digital), least significant bit first |
| dsd_lsbf_planar | DSD (Direct Stream Digital), least significant bit first, planar |
| dsd_msbf | DSD (Direct Stream Digital), most significant bit first |
| dsd_msbf_planar | DSD (Direct Stream Digital), most significant bit first, planar |
| dsicinaudio | Delphine Software International CIN audio |
| dss_sp | Digital Speech Standard - Standard Play mode (DSS SP) |
| dst | DST (Direct Stream Transfer) |
| dts | DCA (DTS Coherent Acoustics) (decoders: dca ) (encoders: dca ) |
| dvaudio | DV audio |
| eac3 | ATSC A/52B (AC-3, E-AC-3) |
| evrc | EVRC (Enhanced Variable Rate Codec) |
| fastaudio | MobiClip FastAudio |
| flac | FLAC (Free Lossless Audio Codec) |
| g723_1 | G.723.1 |
| g729 | G.729 |
| gremlin_dpcm | DPCM Gremlin |
| gsm | GSM |
| gsm_ms | GSM Microsoft variant |
| hca | CRI HCA |
| hcom | HCOM Audio |
| iac | IAC (Indeo Audio Coder) |
| ilbc | iLBC (Internet Low Bitrate Codec) |
| imc | IMC (Intel Music Coder) |
| interplay_dpcm | DPCM Interplay |
| interplayacm | Interplay ACM |
| mace3 | MACE (Macintosh Audio Compression/Expansion) 3:1 |
| mace6 | MACE (Macintosh Audio Compression/Expansion) 6:1 |
| metasound | Voxware MetaSound |
| mlp | MLP (Meridian Lossless Packing) |
| mp1 | MP1 (MPEG audio layer 1) (decoders: mp1 mp1float ) |
| mp2 | MP2 (MPEG audio layer 2) (decoders: mp2 mp2float ) (encoders: mp2 mp2fixed ) |
| mp3 | MP3 (MPEG audio layer 3) (decoders: mp3float mp3 ) (encoders: libmp3lame ) |
| mp3adu | ADU (Application Data Unit) MP3 (MPEG audio layer 3) (decoders: mp3adufloat mp3adu ) |
| mp3on4 | MP3onMP4 (decoders: mp3on4float mp3on4 ) |
| mp4als | MPEG-4 Audio Lossless Coding (ALS) (decoders: als ) |
| msnsiren | MSN Siren |
| musepack7 | Musepack SV7 (decoders: mpc7 ) |
| musepack8 | Musepack SV8 (decoders: mpc8 ) |
| nellymoser | Nellymoser Asao |
| opus | Opus (Opus Interactive Audio Codec) (decoders: opus libopus ) (encoders: opus libopus ) |
| paf_audio | Amazing Studio Packed Animation File Audio |
| pcm_alaw | PCM A-law / G.711 A-law |
| pcm_bluray | PCM signed 16\|20\|24-bit big-endian for Blu-ray media |
| pcm_dvd | PCM signed 20\|24-bit big-endian |
| pcm_f16le | PCM 16.8 floating point little-endian |
| pcm_f24le | PCM 24.0 floating point little-endian |
| pcm_f32be | PCM 32-bit floating point big-endian |
| pcm_f32le | PCM 32-bit floating point little-endian |
| pcm_f64be | PCM 64-bit floating point big-endian |
| pcm_f64le | PCM 64-bit floating point little-endian |
| pcm_lxf | PCM signed 20-bit little-endian planar |
| pcm_mulaw | PCM mu-law / G.711 mu-law |
| pcm_s16be | PCM signed 16-bit big-endian |
| pcm_s16be_planar | PCM signed 16-bit big-endian planar |
| pcm_s16le | PCM signed 16-bit little-endian |
| pcm_s16le_planar | PCM signed 16-bit little-endian planar |
| pcm_s24be | PCM signed 24-bit big-endian |
| pcm_s24daud | PCM D-Cinema audio signed 24-bit |
| pcm_s24le | PCM signed 24-bit little-endian |
| pcm_s24le_planar | PCM signed 24-bit little-endian planar |
| pcm_s32be | PCM signed 32-bit big-endian |
| pcm_s32le | PCM signed 32-bit little-endian |
| pcm_s32le_planar | PCM signed 32-bit little-endian planar |
| pcm_s64be | PCM signed 64-bit big-endian |
| pcm_s64le | PCM signed 64-bit little-endian |
| pcm_s8 | PCM signed 8-bit |
| pcm_s8_planar | PCM signed 8-bit planar |
| pcm_sga | PCM SGA |
| pcm_u16be | PCM unsigned 16-bit big-endian |
| pcm_u16le | PCM unsigned 16-bit little-endian |
| pcm_u24be | PCM unsigned 24-bit big-endian |
| pcm_u24le | PCM unsigned 24-bit little-endian |
| pcm_u32be | PCM unsigned 32-bit big-endian |
| pcm_u32le | PCM unsigned 32-bit little-endian |
| pcm_u8 | PCM unsigned 8-bit |
| pcm_vidc | PCM Archimedes VIDC |
| qcelp | QCELP / PureVoice |
| qdm2 | QDesign Music Codec 2 |
| qdmc | QDesign Music |
| ra_144 | RealAudio 1.0 (14.4K) (decoders: real_144 ) (encoders: real_144 ) |
| ra_288 | RealAudio 2.0 (28.8K) (decoders: real_288 ) |
| ralf | RealAudio Lossless |
| roq_dpcm | DPCM id RoQ |
| s302m | SMPTE 302M |
| sbc | SBC (low-complexity subband codec) |
| sdx2_dpcm | DPCM Squareroot-Delta-Exact |
| shorten | Shorten |
| sipr | RealAudio SIPR / ACELP.NET |
| siren | Siren |
| smackaudio | Smacker audio (decoders: smackaud ) |
| sol_dpcm | DPCM Sol |
| sonic | Sonic |
| speex | Speex |
| tak | TAK (Tom's lossless Audio Kompressor) |
| truehd | TrueHD |
| truespeech | DSP Group TrueSpeech |
| tta | TTA (True Audio) |
| twinvq | VQF TwinVQ |
| vmdaudio | Sierra VMD audio |
| vorbis | Vorbis (decoders: vorbis libvorbis ) (encoders: vorbis libvorbis ) |
| wavesynth | Wave synthesis pseudo-codec |
| wavpack | WavPack |
| westwood_snd1 | Westwood Audio (SND1) (decoders: ws_snd1 ) |
| wmalossless | Windows Media Audio Lossless |
| wmapro | Windows Media Audio 9 Professional |
| wmav1 | Windows Media Audio 1 |
| wmav2 | Windows Media Audio 2 |
| wmavoice | Windows Media Audio Voice |
| xan_dpcm | DPCM Xan |
| xma1 | Xbox Media Audio 1 |
| xma2 | Xbox Media Audio 2 |

</details>

<details>
<summary>Subtitle codecs (20)</summary>

| Identifier and aliases | Description |
| --- | --- |
| ass | ASS (Advanced SSA) subtitle (decoders: ssa ass ) (encoders: ssa ass ) |
| dvb_subtitle | DVB subtitles (decoders: dvbsub ) (encoders: dvbsub ) |
| dvd_subtitle | DVD subtitles (decoders: dvdsub ) (encoders: dvdsub ) |
| eia_608 | EIA-608 closed captions (decoders: cc_dec ) |
| hdmv_pgs_subtitle | HDMV Presentation Graphic Stream subtitles (decoders: pgssub ) |
| jacosub | JACOsub subtitle |
| microdvd | MicroDVD subtitle |
| mov_text | MOV text |
| mpl2 | MPL2 subtitle |
| pjs | PJS (Phoenix Japanimation Society) subtitle |
| realtext | RealText subtitle |
| sami | SAMI subtitle |
| stl | Spruce subtitle format |
| subrip | SubRip subtitle (decoders: srt subrip ) (encoders: srt subrip ) |
| subviewer | SubViewer subtitle |
| subviewer1 | SubViewer v1 subtitle |
| text | raw UTF-8 text |
| vplayer | VPlayer subtitle |
| webvtt | WebVTT subtitle |
| xsub | XSUB |

</details>

<details>
<summary>Input readers (335)</summary>

| Identifier and aliases | Description |
| --- | --- |
| 3dostr | 3DO STR |
| 4xm | 4X Technologies |
| aa | Audible AA format files |
| aac | raw ADTS AAC (Advanced Audio Coding) |
| aax | CRI AAX |
| ac3 | raw AC-3 |
| ace | tri-Ace Audio Container |
| acm | Interplay ACM |
| act | ACT Voice file format |
| adf | Artworx Data Format |
| adp | ADP |
| ads | Sony PS2 ADS |
| adx | CRI ADX |
| aea | MD STUDIO audio |
| afc | AFC |
| aiff | Audio IFF |
| aix | CRI AIX |
| alaw | PCM A-law |
| alias_pix | Alias/Wavefront PIX image |
| alp | LEGO Racers ALP |
| amr | 3GPP AMR |
| amrnb | raw AMR-NB |
| amrwb | raw AMR-WB |
| anm | Deluxe Paint Animation |
| apc | CRYO APC |
| ape | Monkey's Audio |
| apm | Ubisoft Rayman 2 APM |
| apng | Animated Portable Network Graphics |
| aptx | raw aptX |
| aptx_hd | raw aptX HD |
| aqtitle | AQTitle subtitles |
| argo_asf | Argonaut Games ASF |
| argo_brp | Argonaut Games BRP |
| argo_cvg | Argonaut Games CVG |
| asf | ASF (Advanced / Active Streaming Format) |
| asf_o | ASF (Advanced / Active Streaming Format) |
| ass | SSA (SubStation Alpha) subtitle |
| ast | AST (Audio Stream) |
| au | Sun AU |
| av1 | AV1 Annex B |
| avi | AVI (Audio Video Interleaved) |
| avr | AVR (Audio Visual Research) |
| avs | Argonaut Games Creature Shock |
| avs2 | raw AVS2-P2/IEEE1857.4 |
| avs3 | raw AVS3-P2/IEEE1857.10 |
| bethsoftvid | Bethesda Softworks VID |
| bfi | Brute Force & Ignorance |
| bfstm | BFSTM (Binary Cafe Stream) |
| bin | Binary text |
| bink | Bink |
| binka | Bink Audio |
| bit | G.729 BIT file format |
| bitpacked | Bitpacked |
| bmp_pipe | piped bmp sequence |
| bmv | Discworld II BMV |
| boa | Black Ops Audio |
| brender_pix | BRender PIX image |
| brstm | BRSTM (Binary Revolution Stream) |
| c93 | Interplay C93 |
| caf | Apple CAF (Core Audio Format) |
| cavsvideo | raw Chinese AVS (Audio Video Standard) |
| cdg | CD Graphics |
| cdxl | Commodore CDXL video |
| cine | Phantom Cine |
| codec2 | codec2 .c2 demuxer |
| codec2raw | raw codec2 demuxer |
| concat | Virtual concatenation script |
| cri_pipe | piped cri sequence |
| data | raw data |
| daud | D-Cinema audio |
| dcstr | Sega DC STR |
| dds_pipe | piped dds sequence |
| derf | Xilam DERF |
| dfa | Chronomaster DFA |
| dfpwm | raw DFPWM1a |
| dhav | Video DAV |
| dirac | raw Dirac |
| dnxhd | raw DNxHD (SMPTE VC-3) |
| dpx_pipe | piped dpx sequence |
| dsf | DSD Stream File (DSF) |
| dsicin | Delphine Software International CIN |
| dss | Digital Speech Standard (DSS) |
| dts | raw DTS |
| dtshd | raw DTS-HD |
| dv | DV (Digital Video) |
| dvbsub | raw dvbsub |
| dvbtxt | dvbtxt |
| dxa | DXA |
| ea | Electronic Arts Multimedia |
| ea_cdata | Electronic Arts cdata |
| eac3 | raw E-AC-3 |
| epaf | Ensoniq Paris Audio File |
| exr_pipe | piped exr sequence |
| f32be | PCM 32-bit floating-point big-endian |
| f32le | PCM 32-bit floating-point little-endian |
| f64be | PCM 64-bit floating-point big-endian |
| f64le | PCM 64-bit floating-point little-endian |
| ffmetadata | FFmpeg metadata in text |
| film_cpk | Sega FILM / CPK |
| filmstrip | Adobe Filmstrip |
| fits | Flexible Image Transport System |
| flac | raw FLAC |
| flic | FLI/FLC/FLX animation |
| flv | FLV (Flash Video) |
| frm | Megalux Frame |
| fsb | FMOD Sample Bank |
| fwse | Capcom's MT Framework sound |
| g722 | raw G.722 |
| g723_1 | G.723.1 |
| g726 | raw big-endian G.726 ("left aligned") |
| g726le | raw little-endian G.726 ("right aligned") |
| g729 | G.729 raw format demuxer |
| gdv | Gremlin Digital Video |
| gem_pipe | piped gem sequence |
| genh | GENeric Header |
| gif | CompuServe Graphics Interchange Format (GIF) |
| gif_pipe | piped gif sequence |
| gsm | raw GSM |
| gxf | GXF (General eXchange Format) |
| h261 | raw H.261 |
| h263 | raw H.263 |
| h264 | raw H.264 video |
| hca | CRI HCA |
| hcom | Macintosh HCOM |
| hevc | raw HEVC video |
| hls | Apple HTTP Live Streaming |
| hnm | Cryo HNM v4 |
| ico | Microsoft Windows ICO |
| idcin | id Cinematic |
| idf | iCE Draw File |
| iff | IFF (Interchange File Format) |
| ifv | IFV CCTV DVR |
| ilbc | iLBC storage |
| image2 | image2 sequence |
| image2pipe | piped image2 sequence |
| ingenient | raw Ingenient MJPEG |
| ipmovie | Interplay MVE |
| ipu | raw IPU Video |
| ircam | Berkeley/IRCAM/CARL Sound Format |
| iss | Funcom ISS |
| iv8 | IndigoVision 8000 video |
| ivf | On2 IVF |
| ivr | IVR (Internet Video Recording) |
| j2k_pipe | piped j2k sequence |
| jacosub | JACOsub subtitle format |
| jpeg_pipe | piped jpeg sequence |
| jpegls_pipe | piped jpegls sequence |
| jpegxl_pipe | piped jpegxl sequence |
| jv | Bitmap Brothers JV |
| kux | KUX (YouKu) |
| kvag | Simon & Schuster Interactive VAG |
| lavfi | Libavfilter virtual input device |
| live_flv | live RTMP FLV (Flash Video) |
| lmlm4 | raw lmlm4 |
| loas | LOAS AudioSyncStream |
| lrc | LRC lyrics |
| luodat | Video CCTV DAT |
| lvf | LVF |
| lxf | VR native stream (LXF) |
| m4v | raw MPEG-4 video |
| matroska,webm | Matroska / WebM |
| mca | MCA Audio Format |
| mcc | MacCaption |
| mgsts | Metal Gear Solid: The Twin Snakes |
| microdvd | MicroDVD subtitle format |
| mjpeg | raw MJPEG video |
| mjpeg_2000 | raw MJPEG 2000 video |
| mlp | raw MLP |
| mlv | Magic Lantern Video (MLV) |
| mm | American Laser Games MM |
| mmf | Yamaha SMAF |
| mods | MobiClip MODS |
| moflex | MobiClip MOFLEX |
| mov,mp4,m4a,3gp,3g2,mj2 | QuickTime / MOV |
| mp3 | MP2/3 (MPEG audio layer 2/3) |
| mpc | Musepack |
| mpc8 | Musepack SV8 |
| mpeg | MPEG-PS (MPEG-2 Program Stream) |
| mpegts | MPEG-TS (MPEG-2 Transport Stream) |
| mpegtsraw | raw MPEG-TS (MPEG-2 Transport Stream) |
| mpegvideo | raw MPEG video |
| mpjpeg | MIME multipart JPEG |
| mpl2 | MPL2 subtitles |
| mpsub | MPlayer subtitles |
| msf | Sony PS3 MSF |
| msnwctcp | MSN TCP Webcam stream |
| msp | Microsoft Paint (MSP)) |
| mtaf | Konami PS2 MTAF |
| mtv | MTV |
| mulaw | PCM mu-law |
| musx | Eurocom MUSX |
| mv | Silicon Graphics Movie |
| mvi | Motion Pixels MVI |
| mxf | MXF (Material eXchange Format) |
| mxg | MxPEG clip |
| nc | NC camera feed |
| nistsphere | NIST SPeech HEader REsources |
| nsp | Computerized Speech Lab NSP |
| nsv | Nullsoft Streaming Video |
| nut | NUT |
| nuv | NuppelVideo |
| obu | AV1 low overhead OBU |
| ogg | Ogg |
| oma | Sony OpenMG audio |
| paf | Amazing Studio Packed Animation File |
| pam_pipe | piped pam sequence |
| pbm_pipe | piped pbm sequence |
| pcx_pipe | piped pcx sequence |
| pfm_pipe | piped pfm sequence |
| pgm_pipe | piped pgm sequence |
| pgmyuv_pipe | piped pgmyuv sequence |
| pgx_pipe | piped pgx sequence |
| phm_pipe | piped phm sequence |
| photocd_pipe | piped photocd sequence |
| pictor_pipe | piped pictor sequence |
| pjs | PJS (Phoenix Japanimation Society) subtitles |
| pmp | Playstation Portable PMP |
| png_pipe | piped png sequence |
| pp_bnk | Pro Pinball Series Soundbank |
| ppm_pipe | piped ppm sequence |
| psd_pipe | piped psd sequence |
| psxstr | Sony Playstation STR |
| pva | TechnoTrend PVA |
| pvf | PVF (Portable Voice Format) |
| qcp | QCP |
| qdraw_pipe | piped qdraw sequence |
| qoi_pipe | piped qoi sequence |
| r3d | REDCODE R3D |
| rawvideo | raw video |
| realtext | RealText subtitle format |
| redspark | RedSpark |
| rl2 | RL2 |
| rm | RealMedia |
| roq | id RoQ |
| rpl | RPL / ARMovie |
| rsd | GameCube RSD |
| rso | Lego Mindstorms RSO |
| rtp | RTP input |
| rtsp | RTSP input |
| s16be | PCM signed 16-bit big-endian |
| s16le | PCM signed 16-bit little-endian |
| s24be | PCM signed 24-bit big-endian |
| s24le | PCM signed 24-bit little-endian |
| s32be | PCM signed 32-bit big-endian |
| s32le | PCM signed 32-bit little-endian |
| s337m | SMPTE 337M |
| s8 | PCM signed 8-bit |
| sami | SAMI subtitle format |
| sap | SAP input |
| sbc | raw SBC (low-complexity subband codec) |
| sbg | SBaGen binaural beats script |
| scc | Scenarist Closed Captions |
| scd | Square Enix SCD |
| sdp | SDP |
| sdr2 | SDR2 |
| sds | MIDI Sample Dump Standard |
| sdx | Sample Dump eXchange |
| ser | SER (Simple uncompressed video format for astronomical capturing) |
| sga | Digital Pictures SGA |
| sgi_pipe | piped sgi sequence |
| shn | raw Shorten |
| siff | Beam Software SIFF |
| simbiosis_imx | Simbiosis Interactive IMX |
| sln | Asterisk raw pcm |
| smjpeg | Loki SDL MJPEG |
| smk | Smacker |
| smush | LucasArts Smush |
| sol | Sierra SOL |
| sox | SoX native |
| spdif | IEC 61937 (compressed data in S/PDIF) |
| srt | SubRip subtitle |
| stl | Spruce subtitle format |
| subviewer | SubViewer subtitle format |
| subviewer1 | SubViewer v1 subtitle format |
| sunrast_pipe | piped sunrast sequence |
| sup | raw HDMV Presentation Graphic Stream subtitles |
| svag | Konami PS2 SVAG |
| svg_pipe | piped svg sequence |
| svs | Square SVS |
| swf | SWF (ShockWave Flash) |
| tak | raw TAK |
| tedcaptions | TED Talks captions |
| thp | THP |
| tiertexseq | Tiertex Limited SEQ |
| tiff_pipe | piped tiff sequence |
| tmv | 8088flex TMV |
| truehd | raw TrueHD |
| tta | TTA (True Audio) |
| tty | Tele-typewriter |
| txd | Renderware TeXture Dictionary |
| ty | TiVo TY Stream |
| u16be | PCM unsigned 16-bit big-endian |
| u16le | PCM unsigned 16-bit little-endian |
| u24be | PCM unsigned 24-bit big-endian |
| u24le | PCM unsigned 24-bit little-endian |
| u32be | PCM unsigned 32-bit big-endian |
| u32le | PCM unsigned 32-bit little-endian |
| u8 | PCM unsigned 8-bit |
| v210 | Uncompressed 4:2:2 10-bit |
| v210x | Uncompressed 4:2:2 10-bit |
| vag | Sony PS2 VAG |
| vbn_pipe | piped vbn sequence |
| vc1 | raw VC-1 |
| vc1test | VC-1 test bitstream |
| vidc | PCM Archimedes VIDC |
| vividas | Vividas VIV |
| vivo | Vivo |
| vmd | Sierra VMD |
| vobsub | VobSub subtitle format |
| voc | Creative Voice |
| vpk | Sony PS2 VPK |
| vplayer | VPlayer subtitles |
| vqf | Nippon Telegraph and Telephone Corporation (NTT) TwinVQ |
| w64 | Sony Wave64 |
| wav | WAV / WAVE (Waveform Audio) |
| wc3movie | Wing Commander III movie |
| webm_dash_manifest | WebM DASH Manifest |
| webp_pipe | piped webp sequence |
| webvtt | WebVTT subtitle |
| wsaud | Westwood Studios audio |
| wsd | Wideband Single-bit Data (WSD) |
| wsvqa | Westwood Studios VQA |
| wtv | Windows Television (WTV) |
| wv | WavPack |
| wve | Psion 3 audio |
| xa | Maxis XA |
| xbin | eXtended BINary text (XBIN) |
| xbm_pipe | piped xbm sequence |
| xmv | Microsoft XMV |
| xpm_pipe | piped xpm sequence |
| xvag | Sony PS3 XVAG |
| xwd_pipe | piped xwd sequence |
| xwma | Microsoft xWMA |
| yop | Psygnosis YOP |
| yuv4mpegpipe | YUV4MPEG pipe |

</details>

<!-- /media-inventory -->

### Playback checks

On 13 December 2026, Chrome played a transcoded public HTTP Malappuram Cable Vision feed for 120.3 seconds and HTTPS DW Español for 122.8 seconds after startup. Both advanced through consecutive live segments with no recorded stalls, freezes, backwards jumps or 15-second repeats. Chrome reported 2 dropped frames out of 3,013 and 3 out of 6,147 respectively. The HTTPS conversion reduced its output limit to 240p under load. These samples cover two public streams on one device. High-resolution input can require lower output resolution. No 4K real-time conversion guarantee is implied.

Run `node scripts/media-inventory.mjs --write` from `frontend` after rebuilding the HTTP player to refresh these tables. Run the same command without `--write` to verify them.

## 🛠 Technology Stack

### Frontend Application
* Next.js 16 with the App Router
* <img src="https://img.shields.io/badge/-React-61DAFB?style=flat-square&logo=react&logoColor=black" /> **Library:** React 19.
* <img src="https://img.shields.io/badge/-TailwindCSS-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" /> **Styling:** TailwindCSS with complex custom configuration.
* <img src="https://img.shields.io/badge/-shadcn%2Fui-000000?style=flat-square&logo=shadcnui&logoColor=white" /> **Components:** Custom-built accessible components inspired by `shadcn/ui`.
* <img src="https://img.shields.io/badge/-Lucide-FF4785?style=flat-square" /> **Icons:** `lucide-react` for crisp, scalable vector graphics.

### Backend Application
* <img src="https://img.shields.io/badge/-NestJS-E0234E?style=flat-square&logo=nestjs&logoColor=white" /> **Framework:** NestJS (Node.js). Extremely modular, highly scalable enterprise framework.
* <img src="https://img.shields.io/badge/-PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white" /> **Database:** PostgreSQL (Hosted on Neon.tech/Supabase).
* <img src="https://img.shields.io/badge/-Prisma-2D3748?style=flat-square&logo=prisma&logoColor=white" /> **ORM:** Prisma Client for type-safe database queries.
* <img src="https://img.shields.io/badge/-JWT-000000?style=flat-square&logo=jsonwebtokens&logoColor=white" /> **Authentication:** JWT (JSON Web Tokens) with Passport.js.
* <img src="https://img.shields.io/badge/-Axios-5A29E4?style=flat-square&logo=axios&logoColor=white" /> **HTTP Client:** Axios for lightning-fast provider syncing.

### Infrastructure & Deployment
* <img src="https://img.shields.io/badge/-Vercel-000000?style=flat-square&logo=vercel&logoColor=white" /> **Vercel:** Hosts the Next.js frontend, taking advantage of Edge caching and CDN global distribution.
* Render runs the NestJS API for accounts and provider synchronization. See [database deployment](docs/database-deployment.md).
* Surge serves static player files only. The media travels directly between the browser and stream provider.

### Release checks

Run these commands from `frontend` with Node.js 22 or 24.

```sh
npm ci
npm run test:player
npm run test:catalog
npm run test:party
npm run build:http
node scripts/media-inventory.mjs
npm run build
```

Publish only `frontend/out/http` to the dedicated HTTP host. Configure `NEXT_PUBLIC_HTTP_PLAYER_ORIGIN=http://ipgenz-live.surge.sh` in the production Vercel frontend before building it. Leave this variable unset to disable the HTTP handoff. A Git push updates the connected Vercel project. The static player is a separate deployment. Follow the [release checklist](docs/local-player.md#release-checklist) after each change.

---

## 💻 Local Development Setup

### Prerequisites
* Node.js 22 or 24
* PostgreSQL

### 1. Clone the Repository
```bash
git clone https://github.com/gorantlasadwik/ipGenz.git
cd ipGenz
```

### 2. Configure Backend
```bash
cd backend
npm install
```
Create `backend/.env`:
```env
DATABASE_URL="postgresql://user:password@localhost:5432/ipgenz"
JWT_SECRET="your-super-secret-jwt-key"
PORT=3001
```
```bash
npx prisma generate
npx prisma db push
npm run start:dev
```

### 3. Configure Frontend
Open a new terminal:
```bash
cd frontend
npm install
```
Create `frontend/.env.local`:
```env
NEXT_PUBLIC_API_URL="http://localhost:3001"
```
```bash
npm run dev
```

The application will now be running on `http://localhost:3000`.

---

## 💖 Support the Project

Developing and maintaining ipGenz takes a significant amount of time and effort. If this project helped you, please consider supporting its ongoing development! 

Your support directly helps in adding new features, maintaining the codebase, and keeping the platform fast and modern.

### Support via UPI (India)

**UPI ID:** `sadwik.india@oksbi`

<img src="https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=upi%3A%2F%2Fpay%3Fpa%3Dsadwik.india%40oksbi%26pn%3DSadwik" alt="UPI QR Code" width="250" height="250" />

*Scan the QR code above with Google Pay, PhonePe, Paytm, or any UPI app to donate!*

---

<div align="center">
  <p>Built with ❤️ by the IPTV community.</p>
  <p><strong>ipGenz — The Next Generation IPTV Platform</strong></p>
</div>
