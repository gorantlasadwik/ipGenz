// Only stop startup on a definitive response to the initial media GET.
// Leave HEAD probes, missing HLS segments and transient errors to the decoder.
export function providerFailure(reason: unknown, awaitingMedia: boolean) {
  if (!awaitingMedia) return ''
  switch (reason) {
    case 'http-404':
    case 'http-410':
      return 'The provider returned HTTP ' + reason.slice(5) + ' before sending video. Try another source or check this title with your provider.'
    case 'http-401':
    case 'http-403':
      return 'The provider refused playback (HTTP ' + reason.slice(5) + '). Check your subscription and stream permissions.'
    case 'http-429':
      return 'The provider is limiting requests (HTTP 429). Close other streams and wait before trying again.'
    default:
      return ''
  }
}
