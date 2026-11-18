/**
 * Storage abstraction so the rest of the app never cares whether files
 * live in AWS S3, Supabase Storage, or an S3-compatible endpoint
 * (Cloudflare R2, MinIO, etc). Configure via STORAGE_PROVIDER.
 *
 * Secrets never leave this file / the server process — the React
 * frontend only ever receives a document's public/download URL,
 * never STORAGE_ACCESS_KEY / STORAGE_SECRET_KEY.
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { v4: uuidv4 } = require('uuid');

const provider = process.env.STORAGE_PROVIDER || 's3';
const bucket = process.env.STORAGE_BUCKET;

// Both AWS S3 and Supabase Storage speak the S3 API, so one client
// handles both — Supabase just needs STORAGE_ENDPOINT set to its
// S3-compatible endpoint (https://<project>.supabase.co/storage/v1/s3).
const s3 = new S3Client({
  region: process.env.STORAGE_REGION || 'us-east-1',
  endpoint: process.env.STORAGE_ENDPOINT || undefined,
  forcePathStyle: provider === 'supabase',
  credentials: {
    accessKeyId: process.env.STORAGE_ACCESS_KEY,
    secretAccessKey: process.env.STORAGE_SECRET_KEY,
  },
});

/**
 * Upload a buffer to object storage under a per-user, per-document key.
 * Returns { storageKey, fileUrl }.
 */
async function uploadFile({ userId, originalName, buffer, mimeType }) {
  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageKey = `users/${userId}/documents/${uuidv4()}-${safeName}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: storageKey,
      Body: buffer,
      ContentType: mimeType,
    })
  );

  return {
    storageKey,
    // Store the key; generate short-lived signed URLs on demand rather
    // than a permanent public URL, so documents stay private.
    fileUrl: storageKey,
  };
}

/** Download a file's bytes for text extraction. */
async function downloadFile(storageKey) {
  const result = await s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: storageKey })
  );
  const chunks = [];
  for await (const chunk of result.Body) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/** Generate a short-lived signed download URL for the frontend. */
async function getSignedDownloadUrl(storageKey, expiresInSeconds = 300) {
  const command = new GetObjectCommand({ Bucket: bucket, Key: storageKey });
  return getSignedUrl(s3, command, { expiresIn: expiresInSeconds });
}

async function deleteFile(storageKey) {
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: storageKey }));
}

module.exports = { uploadFile, downloadFile, getSignedDownloadUrl, deleteFile };
