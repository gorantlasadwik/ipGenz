# ipGenz Local Player

Open [Device player](https://ip-genz.vercel.app/player) or choose **Open a file or stream on this device** under Providers. Pick a file to decode locally, paste a direct media URL, or play the 36-second HEVC test clip. The **Audio** menu switches between Dolby Digital Plus and Dolby Digital. The file stays in the tab. A link goes directly to the media host.

The advanced player uses libmedia, WebCodecs and on-demand WebAssembly decoders served by ipGenz. In **Playback settings**, switch **Video decoder** from **Auto** to **Software** to bypass hardware video decoding. This reopens the source. Recordings try to resume at the current position and live streams rejoin the broadcast. Software decoding can be CPU-intensive, particularly at 4K. It cannot bypass DRM or browser network restrictions.

Live HLS uses the native browser player on compatible WebKit devices. The advanced player is available there when the required browser features are present. A browser player fallback uses native playback or HLS.js on supported Media Source devices. Movie and episode playback offers both standard and advanced players for local playlists and synced providers.

## HTTP sources

The HTTPS site checks for HTTPS on the same media host before playback. For unsigned public IPTV-org HLS entries it also checks the standard TLS port. For a private source it keeps the original path, query and custom port. The probe omits cookies and rejects redirects. Some HTTPS providers allow native video but block JavaScript requests, so compatible devices also try the video element.

An HTTPS page cannot fetch arbitrary HTTP-only media. If a public IPTV-org channel has no usable HTTPS version, use **Download M3U for VLC** to open it outside the site. This option is limited to public links without query parameters or fragments. Private sources need a working HTTPS endpoint or a different source for extension-free browser playback.

## Optional desktop HTTP extension

1. Download [the extension ZIP](https://ip-genz.vercel.app/ipgenz-local-player.zip) and extract it to a permanent folder. From a source checkout you can use the `extension` directory directly.
2. Open `chrome://extensions` or `edge://extensions`, enable Developer mode, click **Load unpacked**, and select the folder containing `manifest.json`.
3. Reload your ipGenz tab, select an HTTP source, then choose **Use optional HTTP extension** and **Allow this provider**. Check the hostname before granting browser access. You can revoke access in the extension's site permissions.
4. If the provider redirects playback, check the media host shown by the extension. Approve only hosts you trust. The player restarts the request after approval.
5. For movies or episodes, try **Advanced player** for formats the standard player cannot decode.

HTTP exposes the stream URL and any credentials it contains on the network. Use HTTPS when available. Don't post links or console logs containing credentials.

## How the extension works

Only the production ipGenz origin can embed the extension reader. The reader requests optional permission for one hostname and scheme at a time. Version 1.1 uses Chrome's read-only webRequest API during a media request to read its redirect header. It checks each destination before fetching, rejects HTTPS downgrades and limits redirect chains to five hops. Signed destinations stay in the extension. The extension worker reads media without cookies. A service worker on the ipGenz site supplies the player's requests from the open tab, using temporary paths and no persistent media cache. Keep the tab open during playback. No Render or Vercel media relay is used.

Direct MPEG-TS and same-origin HLS with standard media extensions are supported. File playback uses HTTP ranges where available. HLS playlists referencing segments on another origin, streams requiring custom headers, extensionless endpoints, encrypted manifests or DRM may fail. Codec coverage and performance depend on the browser, device and available WebAssembly decoders.

For playback diagnostics, append `?stats=1` to the device player, live channel, movie or series page. Use Advanced player for recordings. The overlay compares the session clock and elapsed time, reports renderer counters and counts one-second samples with no new video frames. User seeks count as clock changes. A progressing clock alone cannot rule out repeated source footage.

## Ordered live playback

The live player reads ordinary MPEG-TS HLS playlists in the tab. It tracks sequence numbers across updates, preloads up to two segments concurrently and delivers complete segments in order. The queue retains a small lead, so playback can trail the broadcast by a few segments. A missing sequence waits for a refreshed playlist. If recovery fails, the player reports a gap. Use **LIVE** to explicitly rejoin the current broadcast.

The player keeps the standard decoder path for VOD, separate audio renditions, encrypted or fragmented MP4 HLS, byte ranges, and other unsupported playlist features. On the statistics overlay, **Ordered HLS** identifies the sequential path. The buffer estimate combines downloaded segments and packets waiting for video decoding.

When changing the extension, update the version in the manifest and rebuild the downloadable ZIP from the contents of the extension folder. Keep the manifest key stable because the site verifies the reader's extension origin. For an unpacked installation, replace the files and click **Reload** on the extensions page.
