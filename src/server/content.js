import { createAlbums } from './albums/albums.js';
import { createBlog } from './blog/posts.js';
import { createFaqs } from './faqs/faqs.js';
import { createProducts } from './products/products.js';
import { createProjects } from './projects/projects.js';
import { createTeamMembers } from './team/team-members.js';

/**
 * Every publishable content type, wired together: Products and Projects are FAQ places, and removing one removes
 * its FAQs.
 * @param {{
 *   database: import('./db/client.js').Database,
 *   images: import('./images/images.js').Images,
 *   website: import('./publishing/website.js').WebsiteNotifier,
 * }} dependencies
 */
export function createContent({ database, images, website }) {
  /** @param {string} place */
  const removeFaqs = (place) => faqs.removePlace(place);
  const products = createProducts({ database, images, website, removeFaqs });
  const projects = createProjects({ database, images, website, removeFaqs });
  const faqs = createFaqs({ database, website, itemPlaces: { product: products.faqPlaces, project: projects.faqPlaces } });
  const albums = createAlbums({ database, images, website });
  const blog = createBlog({ database, images, website });
  return { teamMembers: createTeamMembers({ database, images, website }), faqs, products, projects, albums, blog };
}

/** @typedef {ReturnType<typeof createContent>} Content */
