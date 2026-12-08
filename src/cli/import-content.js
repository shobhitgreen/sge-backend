import { readFile } from 'node:fs/promises';
import { faqs as seedFaqs } from '../../content/seed/faqs.js';
import { teamMembers as seedTeamMembers } from '../../content/seed/team.js';
import { loadConfig } from '../server/config.js';
import { connect } from '../server/db/client.js';
import { createFaqs } from '../server/faqs/faqs.js';
import { faqPlaces } from '../server/faqs/limits.js';
import { createImages } from '../server/images/images.js';
import { storageFromConfig } from '../server/images/storage.js';
import { createWebsiteNotifier } from '../server/publishing/website.js';
import { createTeamMembers } from '../server/team/team-members.js';

/**
 * Loads the content the website showed before the backend existed, as Published. Safe to run again: anything
 * imported before is left alone.
 */
const config = loadConfig(process.env);
const database = connect(config.databaseUrl);
try {
  const images = createImages({ database, storage: storageFromConfig(config.images) });
  const website = createWebsiteNotifier(config.website);
  const teamMembers = createTeamMembers({ database, images, website });
  const faqs = createFaqs({ database, website });
  /** Website pages showing something this run added. */
  const changedPages = new Set();

  /**
   * @param {string} label
   * @param {string} page
   * @param {{ key: string }[]} items
   * @param {(item: any) => Promise<{ result: 'added' | 'kept' } | { result: 'invalid', problems: Record<string, string> }>} importOne
   */
  async function importAll(label, page, items, importOne) {
    let added = 0;
    for (const item of items) {
      const outcome = await importOne(item);
      if (outcome.result === 'invalid') throw new Error(`${label} ${item.key} is not valid: ${JSON.stringify(outcome.problems)}`);
      if (outcome.result === 'added') added++;
    }
    console.log(`${label}: ${added} added, ${items.length - added} already imported.`);
    if (added) changedPages.add(page);
  }

  await importAll('Team Members', '/about', seedTeamMembers, async ({ key, name, role, photo }) => {
    const imageId = photo ? (await importPhoto(images, key, name, photo)).id : null;
    return teamMembers.importPublished(key, { name, role, imageId });
  });
  for (const [place, { label, page }] of Object.entries(faqPlaces)) {
    await importAll(`${label} FAQs`, page, seedFaqs[place], ({ key, question, answer }) => (
      faqs.in(/** @type {import('../server/faqs/faqs.js').FaqPlace} */ (place)).importPublished(key, { question, answer })));
  }

  if (changedPages.size) console.log(`Asking the website to refresh: ${await website.refresh([...changedPages])}.`);
} finally {
  await database.close();
}

/**
 * @param {import('../server/images/images.js').Images} images
 * @param {string} key
 * @param {string} name
 * @param {string} file
 */
async function importPhoto(images, key, name, file) {
  const importKey = `${key}/photo`;
  const existing = await images.findImported(importKey);
  if (existing) return existing;
  const data = await readFile(new URL(`../../content/seed/team/${file}`, import.meta.url));
  const outcome = await images.upload({ data, alt: `Portrait of ${name}`, uploadedBy: null, importKey });
  if (outcome.result !== 'done') throw new Error(`The photo ${file} could not be imported: ${JSON.stringify(outcome)}`);
  return outcome.image;
}
