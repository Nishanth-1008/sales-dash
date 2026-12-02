import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const WORKBOOKS_BUCKET = process.env.NEON_WORKBOOKS_BUCKET || 'south-mt-workbooks';
export const EXPORTS_BUCKET = process.env.NEON_EXPORTS_BUCKET || 'south-mt-exports';

let s3Client;

export function isStorageConfigured() {
  return !!(process.env.AWS_ENDPOINT_URL_S3 && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
}

export function getS3Client() {
  if (!isStorageConfigured()) {
    throw new Error('Neon Object Storage credentials are not configured.');
  }
  if (!s3Client) {
    s3Client = new S3Client({
      region: process.env.AWS_REGION || 'us-east-1',
      endpoint: process.env.AWS_ENDPOINT_URL_S3,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      },
      forcePathStyle: true,
    });
  }
  return s3Client;
}

export async function uploadObject(bucket, key, body, contentType = 'application/octet-stream') {
  const s3 = getS3Client();
  await s3.send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: body,
    ContentType: contentType,
  }));
  return { bucket, key, size: body.length };
}

export async function downloadObject(bucket, key) {
  const s3 = getS3Client();
  const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const bytes = await res.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export async function headObject(bucket, key) {
  const s3 = getS3Client();
  return s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
}

export async function getSignedDownloadUrl(bucket, key, expiresIn = 300) {
  const s3 = getS3Client();
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn });
}
