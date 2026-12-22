/**
 * Background music is switched off for now but kept in the code. To bring it back, set NEXT_PUBLIC_BACKGROUND_MUSIC=1 for the
 * website (it is read when the site is built) and BACKGROUND_MUSIC=1 for the video maker. Both are needed.
 */
export const musicEnabled = () => process.env.NEXT_PUBLIC_BACKGROUND_MUSIC === "1";
