// Accept media endpoints only. Never use this as a general page or API reader.
function publicURL(value) {
  const u = new URL(value)
  const host = u.hostname
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.hash ||
      !/^[a-z0-9.-]+$/i.test(host) || !host.includes('.') || host.endsWith('.') || host.includes('..') || /(?:\.local|\.localhost|\.internal|\.home|\.lan)\.?$/i.test(host) ||
      /^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[78]\d|9\d|1[01]\d|12[0-7])|192\.0\.(?:0|2)|198\.(?:18|19)|198\.51\.100|203\.0\.113|22[4-9]|2[3-5]\d)\./.test(host)) {
    throw new Error('Unsupported host')
  }
  return u
}

// Only the worker may resolve a Location from a provider response. Signed
// destinations often have no media suffix, so validate the final MIME there.
export function redirectURL(location, from) {
  const u = publicURL(new URL(location, from))
  if (from.protocol === 'https:' && u.protocol !== 'https:') throw new Error('Insecure redirect')
  return u
}

export function mediaURL(value) {
  const u = publicURL(value)
  if (u.protocol !== 'http:' ||
      !/\.(?:ts|mts|m2ts|mpegts|m3u8|m4s|mp4|m4v|m4a|mpg|mpeg|vob|mov|avi|mkv|webm|flv|asf|wmv|ogg|ogv|oga|mp3|aac|ac3|eac3|dts|flac|wav|opus|wma|vtt|srt)$/i.test(u.pathname)) {
    throw new Error('Unsupported media address')
  }
  return u
}

export const permission = url => ({ origins: [url.protocol + '//' + url.hostname + '/*'] })
