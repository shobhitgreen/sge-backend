import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

/**
 * Where image files live. Keys look like `images/<id>/medium.webp`; files never change once saved.
 * @typedef {{
 *   save(key: string, body: Buffer, contentType: string): Promise<void>,
 *   remove(key: string): Promise<void>,
 *   publicUrl(key: string): string,
 * }} ImageStorage
 */

/** @param {string} base @param {string} key */
const joinUrl = (base, key) => `${base.replace(/\/+$/, '')}/${key}`;

/**
 * Files in a folder on this server, served by the app under `/uploads`. For development, tests and single-server hosting.
 * @param {Extract<import('../config.js').ImageConfig, { storage: 'local' }>} options
 * @returns {ImageStorage}
 */
export function localFolderStorage({ directory, publicUrl }) {
  return {
    async save(key, body) {
      const path = join(directory, key);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, body);
    },
    async remove(key) {
      await rm(join(directory, key), { force: true });
    },
    publicUrl: (key) => joinUrl(publicUrl, key),
  };
}

/**
 * Any S3-compatible bucket: AWS S3, Cloudflare R2, Backblaze B2, MinIO and similar.
 * @param {Extract<import('../config.js').ImageConfig, { storage: 's3' }>} options
 * @returns {ImageStorage}
 */
export function s3Storage({ bucket, region, endpoint, accessKeyId, secretAccessKey, publicUrl }) {
  const client = new S3Client({ region, endpoint, credentials: { accessKeyId, secretAccessKey }, forcePathStyle: Boolean(endpoint) });
  return {
    async save(key, body, contentType) {
      await client.send(new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }));
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    publicUrl: (key) => joinUrl(publicUrl, key),
  };
}

/**
 * @param {import('../config.js').ImageConfig} config
 * @returns {ImageStorage}
 */
export function storageFromConfig(config) {
  return config.storage === 's3' ? s3Storage(config) : localFolderStorage(config);
}
