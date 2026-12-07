/**
 * Instagram discovery adapter.
 *
 * The official Instagram APIs do not provide a general-purpose endpoint for
 * searching every public Reel and ranking global viral Reels. Do not scrape
 * Instagram pages or download third-party media to bypass access controls.
 *
 * This adapter intentionally reports "not_configured" until an approved
 * Instagram discovery provider with documented API access is selected.
 * The normalized candidate shape should match the YouTube adapter output.
 */
export async function discoverInstagramReels() {
  return {
    status: 'not_configured',
    candidates: [],
    message: 'Instagram Reels discovery belum dihubungkan ke provider yang memiliki akses dan izin yang sesuai. YouTube discovery tetap dapat berjalan.'
  };
}
