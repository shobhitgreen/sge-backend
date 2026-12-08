import { readFile } from 'node:fs/promises';
import { teamMembers as seedTeamMembers } from '../../content/seed/team.js';
import { loadConfig } from '../server/config.js';
import { connect } from '../server/db/client.js';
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

  let added = 0;
  for (const { key, name, role, photo } of seedTeamMembers) {
    const imageId = photo ? (await importPhoto(images, key, name, photo)).id : null;
    const outcome = await teamMembers.importPublished(key, { name, role, imageId });
    if (outcome.result === 'invalid') throw new Error(`Team Member ${key} is not valid: ${JSON.stringify(outcome.problems)}`);
    if (outcome.result === 'added') added++;
  }
  console.log(`Team Members: ${added} added, ${seedTeamMembers.length - added} already imported.`);
  if (added) console.log(`Asking the website to refresh: ${await website.refresh(['/about'])}.`);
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
