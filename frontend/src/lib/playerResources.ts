export interface PlayerResources {
  decoderUrl(): string
  getWasm?: (type: string, codec?: number) => ArrayBuffer | null
  conversionWorker(): Worker
}

// The website serves assets on demand. The single-file build supplies
// implementations backed by resources packaged in the HTML instead.
export const resources: PlayerResources = {
  decoderUrl: () => '/libmedia/avplayer.js',
  conversionWorker: () => new Worker('/ffmpeg/player-worker.js?v=2'),
}
