// Accept media endpoints only. Never use this as a general page or API reader.
export function mediaURL(value) {
  const u = new URL(value)
  const host = u.hostname
  if (u.protocol !== 'http:' || u.username || u.password || u.hash ||
      !host.includes('.') || /(?:\.local|\.localhost|\.internal|\.home|\.lan)\.?$/i.test(host) ||
      /^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[78]\d|9\d|1[01]\d|12[0-7])|22[4-9]|2[3-5]\d)\./.test(host) ||
      !/\.(?:ts|mts|m2ts|mpegts|m3u8|m4s|mp4|m4v|m4a|mpg|mpeg|vob|mov|avi|mkv|webm|flv|asf|wmv|ogg|ogv|oga|mp3|aac|ac3|eac3|dts|flac|wav|opus|wma|vtt|srt)$/i.test(u.pathname)) {
    throw new Error('Unsupported media address')
  }
  return u
}

export const permission = url => ({ origins: ['http://' + url.hostname + '/*'] })
