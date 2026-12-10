/**
 * The seam for the provider's embedded identity check (brief 7.3, step 2:
 * "identity: the Sumsub WebSDK").
 *
 * Sumsub's WebSDK is embedded with its npm package (`npm i @sumsub/websdk`)
 * or a script from https://static.sumsub.com/idensic/static/sns-websdk-builder.js,
 * into a container (`<div id="sumsub-websdk-container">`), started with an
 * access token made on the server and a "token update callback, must return
 * Promise" for when it runs out (https://docs.sumsub.com/docs/get-started-with-web-sdk,
 * read 10 December 2026).
 *
 * Neither is in the app: the package is not installed, and loading a third
 * party script into the link page is a decision for the owner (the page's
 * content security policy, what the script may read). Open question 148. So
 * `loadEmbeddedIdentityCheck` answers null and the link page opens Sumsub's
 * hosted check instead (an external WebSDK link that sends the person back
 * to their link, `redirect.successUrl`). The server half is built: the
 * access token comes from `identitySdkTokenAction` in
 * src/app/l/[token]/actions.ts (identitySdkToken), which the SDK's update
 * callback would call again.
 */

/** A started embedded check. */
export interface EmbeddedIdentityCheckHandle {
  close(): void
}

/** What the link page needs from an embedded provider check, whichever package provides it. */
export interface EmbeddedIdentityCheck {
  /**
   * Start the check inside `container` with a token from the server.
   * `renewToken` is called when the token runs out and resolves to a new one.
   */
  launch(container: HTMLElement, input: { accessToken: string; renewToken: () => Promise<string>; lang: 'en' }): EmbeddedIdentityCheckHandle
}

/** The embedded check, or null when none is installed (today: always null, open question 148). */
export async function loadEmbeddedIdentityCheck(): Promise<EmbeddedIdentityCheck | null> {
  return null
}
