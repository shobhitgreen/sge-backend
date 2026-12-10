import { readFile } from 'node:fs/promises';
import { blogPosts as seedBlogPosts } from '../../content/seed/blog.js';
import { faqs as seedFaqs } from '../../content/seed/faqs.js';
import { galleryAlbums as seedGalleryAlbums } from '../../content/seed/gallery.js';
import { products as seedProducts } from '../../content/seed/products.js';
import { projects as seedProjects } from '../../content/seed/projects.js';
import { teamMembers as seedTeamMembers } from '../../content/seed/team.js';
import { loadConfig } from '../server/config.js';
import { pagesShowingBlogPosts } from '../server/blog/posts.js';
import { createContent } from '../server/content.js';
import { connect } from '../server/db/client.js';
import { faqPlaces } from '../server/faqs/limits.js';
import { createImages } from '../server/images/images.js';
import { storageFromConfig } from '../server/images/storage.js';
import { pagesShowingProjects } from '../server/projects/projects.js';
import { createWebsiteNotifier } from '../server/publishing/website.js';
import { createSeo } from '../server/seo/seo.js';

/**
 * Loads the content the website showed before the backend existed, as Published. Safe to run again: anything
 * imported before is left alone.
 */
const config = loadConfig(process.env);
const database = connect(config.databaseUrl);
try {
  const images = createImages({ database, storage: storageFromConfig(config.images) });
  const website = createWebsiteNotifier(config.website);
  const seo = createSeo(database, images, website);
  const { teamMembers, faqs, products, projects, albums, blog } = createContent({ database, images, website });
  /** Website pages showing something this run added. */
  const changedPages = new Set();

  /**
   * @param {string} label
   * @param {string[]} pages
   * @param {{ key: string }[]} items
   * @param {(item: any) => Promise<{ result: 'added' | 'kept' } | { result: 'invalid', problems: Record<string, string> }>} importOne
   */
  async function importAll(label, pages, items, importOne) {
    let added = 0;
    for (const item of items) {
      const outcome = await importOne(item);
      if (outcome.result === 'invalid') throw new Error(`${label} ${item.key} is not valid: ${JSON.stringify(outcome.problems)}`);
      if (outcome.result === 'added') added++;
    }
    console.log(`${label}: ${added} added, ${items.length - added} already imported.`);
    if (added) for (const page of pages) changedPages.add(page);
  }

  /** @param {{ file: string, alt: string }} image a file in `content/seed/projects/`, which several Projects may share */
  const projectImageId = async ({ file, alt }) => (await importImage(images, `projects/images/${file}`, `projects/${file}`, alt)).id;
  /** @param {string} place */
  const faqList = async (place) => /** @type {NonNullable<Awaited<ReturnType<typeof faqs.find>>>} */ (await faqs.find(place));

  await importAll('Team Members', ['/about'], seedTeamMembers, async ({ key, name, role, photo }) => {
    const imageId = photo ? (await importImage(images, `${key}/photo`, `team/${photo}`, `Portrait of ${name}`)).id : null;
    return teamMembers.importPublished(key, { name, role, imageId });
  });
  await importAll('Products', ['/products'], seedProducts, async ({ key, image, content }) => {
    const { id } = await importImage(images, `${key}/image`, `products/${image.file}`, image.alt);
    return products.importPublished(key, { ...content, imageIds: [id] });
  });
  await importAll('Projects', pagesShowingProjects(seedProjects.map(({ content }) => content.slug)), seedProjects,
    async ({ key, heroImage, coverImage, detailImages, content }) => projects.importPublished(key, {
      ...content,
      heroImageId: await projectImageId(heroImage),
      coverImageId: await projectImageId(coverImage),
      detailImages: await Promise.all(detailImages.map(async ({ file, alt, caption }) => ({ imageId: await projectImageId({ file, alt }), caption }))),
    }));
  await importAll('Gallery Albums', ['/gallery'], seedGalleryAlbums, async ({ key, title, photos }) => (
    albums.importPublished(key, {
      title,
      photos: await Promise.all(photos.map(async ({ file, alt, caption, projectImage }) => ({
        imageId: projectImage
          ? await projectImageId({ file, alt })
          : (await importImage(images, `gallery/images/${file}`, `gallery/${file}`, alt)).id,
        caption,
      }))),
    })
  ));
  await importAll('Blog Posts', pagesShowingBlogPosts(seedBlogPosts.map(({ content }) => content.slug)), seedBlogPosts,
    async ({ key, category: categoryName, cover, content }) => {
      if (await blog.posts.wasImported(key)) return { result: 'kept' };
      const category = await blog.categories.importCategory(categoryName);
      const coverImage = cover ? await importImage(images, `blog/images/${cover.file}`, `blog/${cover.file}`, cover.alt) : null;
      const body = [];
      for (const block of content.body) {
        if (block.type === 'image') {
          const image = await importImage(images, `blog/images/${block.file}`, `blog/${block.file}`, block.alt ?? (cover?.file === block.file ? cover.alt : block.caption));
          body.push({ type: 'image', imageId: image.id, caption: block.caption });
        } else body.push(block);
      }
      return blog.posts.importPublished(key, { ...content, categoryId: category.id, coverImageId: coverImage?.id ?? null, body });
    });
  for (const [place, { label, page }] of Object.entries(faqPlaces)) {
    const list = await faqList(place);
    await importAll(`${label} FAQs`, [page], seedFaqs[place], ({ key, question, answer }) => list.importPublished(key, { question, answer }));
  }
  for (const { key, content, faqs: projectFaqs } of seedProjects) {
    const id = await projects.importedId(key);
    if (!id) continue;
    const list = await faqList(`project:${id}`);
    await importAll(`Project: ${content.title} FAQs`, [`/projects/${content.slug}`], projectFaqs, ({ key: faqKey, question, answer }) => (
      list.importPublished(faqKey, { question, answer })));
  }

  const seoPages = await seo.importFixed();
  for (const { key, content } of seedProjects) {
    seoPages.push(await seo.importItem('projects', key, { title: `${content.title} project`, description: content.summary }));
  }
  for (const { key, content } of seedBlogPosts) {
    seoPages.push(await seo.importItem('learn', key, { title: content.title, description: content.excerpt }));
  }
  for (const path of seoPages.filter(Boolean)) changedPages.add(path);
  if (changedPages.size) console.log(`Asking the website to refresh: ${await website.refresh([...changedPages])}.`);
} finally {
  await database.close();
}

/**
 * @param {import('../server/images/images.js').Images} images
 * @param {string} importKey
 * @param {string} file below `content/seed/`
 * @param {string} alt
 */
async function importImage(images, importKey, file, alt) {
  const existing = await images.findImported(importKey);
  if (existing) return existing;
  const data = await readFile(new URL(`../../content/seed/${file}`, import.meta.url));
  const outcome = await images.upload({ data, alt, uploadedBy: null, importKey });
  if (outcome.result !== 'done') throw new Error(`The image ${file} could not be imported: ${JSON.stringify(outcome)}`);
  return outcome.image;
}
