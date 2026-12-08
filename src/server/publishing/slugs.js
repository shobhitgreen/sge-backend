// Browser-safe: the admin panel imports this to suggest slugs as Staff members type.

export const maxSlugLength = 80;

/** Lowercase words joined by single hyphens, as used in website addresses. */
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The slug a name or title suggests, such as `dry-organic-fertilizer`. @param {string} text */
export function slugFromText(text) {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxSlugLength)
    .replace(/-+$/, '');
}

/** @param {string} slug @returns {string | null} what is wrong with the slug's form, if anything */
export function slugFormProblem(slug) {
  if (slug.length > maxSlugLength) return `Use at most ${maxSlugLength} characters.`;
  if (!slugPattern.test(slug)) return 'Use lowercase letters, numbers and single hyphens, such as dry-organic-fertilizer.';
  return null;
}
