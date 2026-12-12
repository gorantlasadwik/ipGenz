# ipGenz Local Player

HTTP media on the production site needs a desktop Chrome or Edge extension.
HTTPS media keeps using the normal player.

1. Download [the extension ZIP](https://ip-genz.vercel.app/ipgenz-local-player.zip) and extract it to a permanent folder. From a source checkout you can use the `extension` directory directly.
2. Open `chrome://extensions` or `edge://extensions`, enable Developer mode, click **Load unpacked**, and select the folder containing `manifest.json`.
3. Reload your ipGenz tab, select an HTTP source, and choose **Allow this provider**. Check the hostname before granting browser access. You can revoke access in the extension's site permissions.
4. If the provider redirects playback, check the media host shown by the extension. Approve only hosts you trust. The player restarts the request after approval.
5. For movies or episodes, try **Advanced player** for formats the standard player cannot decode.

HTTP exposes the stream URL and any credentials it contains on the network. Use HTTPS when available. Don't post links or console logs containing credentials.

## How it works

Only the production ipGenz origin can embed the extension reader. The reader requests optional permission for one hostname and scheme at a time. Version 1.1 uses Chrome's read-only webRequest API during a media request to read its redirect header. It checks each destination before fetching, rejects HTTPS downgrades and limits redirect chains to five hops. Signed destinations stay in the extension. The extension worker reads media without cookies. A service worker on the ipGenz site supplies the player's requests from the open tab, using temporary paths and no persistent media cache. Keep the tab open during playback. No Render or Vercel media relay is used.

Direct MPEG-TS and same-origin HLS with standard media extensions are supported. File playback uses HTTP ranges where available. HLS playlists referencing segments on another origin, streams requiring custom headers, extensionless endpoints, encrypted manifests or DRM may fail. Codec coverage and performance depend on the browser, device and available WebAssembly decoders.

For playback diagnostics, append `?stats=1` to a live channel, movie or series page. Use Advanced player for recordings. The overlay compares the session clock and elapsed time, reports renderer counters and counts one-second samples with no new video frames. User seeks count as clock changes. A progressing clock alone cannot rule out repeated source footage.

## Ordered live playback

The live player reads ordinary MPEG-TS HLS playlists in the tab. It tracks sequence numbers across updates, preloads up to two segments concurrently and delivers complete segments in order. The queue retains a small lead, so playback can trail the broadcast by a few segments. A missing sequence waits for a refreshed playlist. If recovery fails, the player reports a gap. Use **LIVE** to explicitly rejoin the current broadcast.

The player keeps the standard decoder path for VOD, separate audio renditions, encrypted or fragmented MP4 HLS, byte ranges, and other unsupported playlist features. On the statistics overlay, **Ordered HLS** identifies the sequential path. Queued seconds exclude the decoder's internal buffer.

When changing the extension, update the version in the manifest and rebuild the downloadable ZIP from the contents of the extension folder. Keep the manifest key stable because the site verifies the reader's extension origin. For an unpacked installation, replace the files and click **Reload** on the extensions page.
