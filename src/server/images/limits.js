// Shared with the admin panel, so this file must not import anything server-only.

export const maxUploadMegabytes = 10;
export const maxAltLength = 300;
/** Decoding needs memory for every pixel, so a small file can still be too big to process. */
export const maxMegapixels = 50;
