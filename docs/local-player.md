# ipGenz Local Player

Open [Device player](https://ip-genz.vercel.app/player) or choose **Open a file or stream on this device** under Providers. Pick a file to decode locally, paste a direct media URL, or play the 36-second HEVC test clip. The **Audio** menu switches between Dolby Digital Plus and Dolby Digital. The file stays in the tab. A link goes directly to the media host.

The advanced player uses libmedia, WebCodecs and on-demand WebAssembly decoders served by ipGenz. In **Playback settings**, switch **Video decoder** from **Auto** to **Software** to bypass hardware video decoding. This reopens the source. Recordings try to resume at the current position and live streams rejoin the broadcast. Software decoding can be CPU-intensive, particularly at 4K. It cannot bypass DRM or browser network restrictions.

Live HLS uses the native browser player on compatible WebKit devices. The advanced player is available there when the required browser features are present. A browser player fallback uses native playback or HLS.js on supported Media Source devices. Movie and episode playback offers both standard and advanced players for local playlists and synced providers.

## HTTP sources

### Same-tab public HTTP player

The public player runs as a separate, static HTTP website. Only the page and decoder assets come from the static host. The browser reads the media directly from the provider. Keep sign-in, account data and saved playlists on the HTTPS site. An attacker on the network can read or modify an HTTP page, including the player and its links.

1. In `frontend`, run `npm ci` and `npm run build:http`. Publish only `out/http` at the root of a dedicated host that permits plain HTTP. Keep it on a separate domain from any account cookies. Serve JavaScript as `text/javascript` and WASM as `application/wasm`.
2. Verify the public URL stays on HTTP, then test a channel in a fresh browser session. Some hosts enforce HTTPS and some browsers automatically upgrade or warn before opening HTTP. Provider CORS restrictions and codec support still apply.
3. Set `NEXT_PUBLIC_HTTP_PLAYER_ORIGIN` to the confirmed HTTP origin in the HTTPS frontend's build environment and rebuild the frontend. Leaving this variable unset disables outbound links. Republish the static build separately after player changes.

Opening HTTP on Vercel asks before switching to the public player. Selecting an HTTPS entry in the public player or pressing **Back to ipGenz** asks before switching back. **Stay here** cancels. Both sites use same-tab navigation with no referrer. A recognized public channel passes only its IPTV-org feed ID in the fragment. The destination resolves that ID from its own presets or the public directory. Unrecognized addresses stay on the original page and open the other player's selection screen. Never paste credentials or private links into the unencrypted page.

The login and profile remain in storage on the HTTPS origin. Before leaving, the HTTPS player saves just the catalog section and any public feed ID in that tab's session storage. On return, it consumes that record once. Catalog pages can restore their existing filters and scroll position. The device player offers to reopen the original public channel. Selecting a new HTTPS feed takes precedence. If storage is unavailable or the tab changes, the device player is the fallback. The HTTP page never needs an account token or a return URL.

### Checking HTTP playback

Open [Malappuram Cable Vision](http://ipgenz-live.surge.sh/#MalappuramCableVision.in@SD) in Chrome and select **Stats**. **Browser HLS** uses HLS.js and the browser's video decoder. It builds a contiguous buffer before playing, typically about 19 seconds of media for a playlist with three 10-second segments. Short playlists use a smaller target. The player runs at normal speed and can be several segments behind the broadcast. If Chrome starts muted, use the video volume control. Choose **Advanced player** for software decoding or audio conversion.

For a continuity check, keep the video visible for at least 10 minutes after it starts. Avoid pausing, seeking or switching players during the run.

- Compare **elapsed** with **media**. A growing difference indicates lost playback time. Neither clock measures the delay from the broadcaster's camera.
- Check for increasing segment numbers, zero reversals and zero missing segments. **Media responses** counts completed main media requests by their final HTTP or HTTPS scheme, including segments fetched ahead.
- Check frame drops separately from interruptions. The player samples progress about every 100 ms. A stutter means at least 250 ms without observed frame progress and a freeze means at least one second. A freeze counts in both totals. The player uses media time if frame counts are unavailable.
- **Waits** counts buffering events after startup outside seeks and pauses. **Minimum** is the lowest sampled forward buffer while playing. A depleted buffer can indicate a slow connection or a late source segment.

These measurements can reveal a player loop. Repeated footage already encoded by the broadcaster can still have advancing timestamps and segment numbers.

### Portable player

[Download the portable ipGenz player](https://ip-genz.vercel.app/ipgenz-player.html) once and open the saved HTML file in desktop Chrome. It contains the same LiveEngine, ordered HLS reader, software decoders and FFmpeg worker. The browser reads video directly from the provider. No media relay, local server, extension or settings change is needed for compatible streams.

- Choose Malappuram Cable Vision or Malabar Channel Live to try a public HTTP stream. Switching channels keeps the player in the same tab.
- Paste a media URL, choose Live TV or Movie or episode, and press **Play**. **Open file** accepts local media and M3U channel lists. To bring an unsigned public channel from the website, use **Save channel M3U** there, then **Open file** here. The HTML file contains no login, private playlist or watch history.
- **Load IPTV-org directory** requests the public channel list only when selected. Some providers restrict direct playback.
- **Stats** shows elapsed and media time, rendered frames, jumps, stalls and the final scheme of validated MPEG-TS segment responses. Counts include segments fetched ahead of playback. Buffering a few segments adds delay relative to the broadcast.

The hosted HTTPS page still has browser [mixed-content restrictions](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Mixed_content). **Try direct HTTP here** tests that page's access. Local HTML behavior varies by browser and platform. The portable player was tested in Chrome Guest on Windows with public feeds that permit [cross-origin requests](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS). HTTP allows others on the network to read or change the stream. Avoid sending credentials over HTTP.

To rebuild, run `npm run build:portable` in `frontend`. It generates `public/ipgenz-player.html`, also included in `npm run build`. Local playback uses libmedia's built-in audio fallback because Chrome can reject AudioWorklet module loads on file origins. The portable build uses single-threaded WASM variants. High resolutions and software decoding can be demanding.

**Check HTTPS options** explicitly checks the same media host for secure playback inside ipGenz. For unsigned public IPTV-org HLS entries it also checks the standard TLS port. For private sources it preserves the original path, query and custom port. The probe omits cookies and rejects redirects. Failed public entries can be matched to the [public stream directory](https://github.com/iptv-org/api#streams) locally by channel and feed ID. The directory does not receive your selected URL or provider credentials.

**Try direct HTTP here** checks whether the browser permits the original HTTP request. **Try browser player** gives the source to the built-in video element, which may upgrade the request to HTTPS. An HTTPS website cannot override [mixed-content restrictions](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Mixed_content) or [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS). With playback stats enabled, the ordered HLS queue counts validated segments by the final response scheme. These counters reflect fetched video segments, including prefetched segments, and omit URLs.

**Save M3U for VLC** creates a one-channel playlist for eligible public directory entries and the two built-in public channels. Open it in VLC or another M3U player. The playlist contains the channel URL and no video data.

## Client-side conversion

The browser loads [FFmpeg WebAssembly](https://ffmpegwasm.netlify.app/docs/overview/) only on request. This adds a roughly 32 MB uncompressed core. Closing the player stops the worker. No chosen file or stream address is sent to a conversion service.

- **Transcode live** converts eligible clear, independently decodable HLS segments to H.264 and stereo AAC in a worker, then queues them in MediaSource. Auto can lower output resolution when the device struggles. Use Stats to check buffer and frame drops. Return to Original if the hardware cannot keep up. See the [complete decoder inventory](../README.md#format-inventory).
- **Convert audio to AAC** reopens eligible live MPEG-TS HLS at the live position. Each complete segment is converted in a worker. Video is copied and each audio track becomes stereo AAC. The queue delivers converted segments in sequence and carries transport continuity counters across segments. It stops on conversion failure. Use **Use original audio** to return to direct decoding. The extra work can increase startup time or cause stalls on slower processors.
- **Convert clip on device** prepares a complete MP4 for short recordings. It outputs H.264 up to 720p and stereo AAC. Local file reads use slices. A remote recording needs a readable direct response with a known size up to 96 MiB. Output is limited to approximately 128 MiB to bound memory. The original file is untouched. Streaming playback and original quality remain available through the original decoder.
- **Open subtitle file** reads a local file up to 5 MiB. It displays plain text over the advanced player. Adjust timing in 250 ms steps. External subtitles and embedded captions are separate selections.

See [playback coverage](playback-coverage.md) for specific formats and limitations.

## Desktop HTTP extension

The extension runs only when you choose it on the production HTTPS site. The HTTP website and HTML player work independently.

1. Download [the extension ZIP](https://ip-genz.vercel.app/ipgenz-local-player.zip) and extract it to a permanent folder. From a source checkout you can use the `extension` directory directly.
2. Open `chrome://extensions` or `edge://extensions`, enable Developer mode, click **Load unpacked**, and select the folder containing `manifest.json`.
3. Reload your ipGenz tab, select an HTTP source, then choose **Use installed extension** and **Allow this provider**. Check the hostname before granting browser access. You can revoke access in the extension's site permissions.
4. If the provider redirects playback, check the media host shown by the extension. Approve only hosts you trust. The player restarts the request after approval.
5. For movies or episodes, try **Advanced player** for formats the standard player cannot decode.

HTTP exposes the stream URL and any credentials it contains on the network. Use HTTPS when available. Don't post links or console logs containing credentials.

## How the extension works

Only the production ipGenz origin can embed the extension reader. The reader requests optional permission for one hostname and scheme at a time. Version 1.1 uses Chrome's read-only webRequest API during a media request to read its redirect header. It checks each destination before fetching, rejects HTTPS downgrades and limits redirect chains to five hops. Signed destinations stay in the extension. The extension worker reads media without cookies. A service worker on the ipGenz site supplies the player's requests from the open tab, using temporary paths and no persistent media cache. Keep the tab open during playback. No Render or Vercel media relay is used.

Direct MPEG-TS and same-origin HLS with standard media extensions are supported. File playback uses HTTP ranges where available. HLS playlists referencing segments on another origin, streams requiring custom headers, extensionless endpoints, encrypted manifests or DRM may fail. Codec coverage and performance depend on the browser, device and available WebAssembly decoders.

For playback diagnostics, append `?stats=1` to the device player, live channel, movie or series page. Use Advanced player for recordings. The overlay compares the session clock and elapsed time, reports renderer counters and counts one-second samples with no new video frames. User seeks count as clock changes. A progressing clock alone cannot rule out repeated source footage.

## Ordered live playback

The advanced player reads ordinary MPEG-TS HLS playlists in the tab. It tracks sequence numbers across updates, preloads up to two segments concurrently and delivers complete segments in order. The queue retains a small lead, so playback can trail the broadcast by a few segments. The reader retries an idle segment transfer after eight seconds and allows up to 35 seconds for a transfer that keeps receiving data. A missing sequence waits for a refreshed playlist. If recovery fails, the player reports a gap. Use **LIVE** to explicitly rejoin the current broadcast.

The player keeps the standard decoder path for VOD, separate audio renditions, encrypted or fragmented MP4 HLS, byte ranges, and other unsupported playlist features. On the statistics overlay, **Ordered HLS** identifies the sequential path. The buffer estimate combines downloaded segments and packets waiting for video decoding.

When changing the extension, update the version in the manifest and rebuild the downloadable ZIP from the contents of the extension folder. Keep the manifest key stable because the site verifies the reader's extension origin. For an unpacked installation, replace the files and click **Reload** on the extensions page.

Public HTTPS HLS channels selected from the HTTP directory start with native HLS or HLS.js. If a browser blocks autoplay, press Play. Select **Advanced player** to use software decoding. When the advanced player is reconnecting, **Try browser player** switches engines without waiting for every retry.

## Release checklist

1. Run the tests and both builds in the [README](../README.md#release-checks). Check that the extension ZIP matches the source and the HTML document contains its bundled decoder assets.
2. After signing in to the correct Surge account, publish the public build from `frontend` with `npx --yes surge@0.59.0 ./out/http ipgenz-live.surge.sh --force http`. Verify the account email if prompted. Never publish the repository root, environment files or the Vercel configuration directory.
3. Check that the HTTP homepage and decoder files return 200 over plain HTTP. Compare the public HTML with the build. Verify the Vercel production deployment is ready and both downloads are served from HTTPS.
4. In a fresh browser session, submit a public HTTP channel on Vercel. Test **Stay here**, then confirm the switch. Check that only the public feed ID crosses sites. Run the [HTTP continuity check](#checking-http-playback) after changes to live playback.
5. Use **Back to ipGenz** and check that the same tab restores the list or offers to reopen the public channel. Also select an HTTPS directory channel in the HTTP player. Verify it resolves on Vercel without another HTTP prompt. The receiving site resolves public IDs independently and never accepts a caller-supplied redirect target.
6. If the HTTP host becomes unavailable, remove `NEXT_PUBLIC_HTTP_PLAYER_ORIGIN` and rebuild Vercel. The HTML document, direct playback tests and extension remain available.
