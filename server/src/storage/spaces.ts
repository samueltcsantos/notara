import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  type PutObjectCommandInput,
} from '@aws-sdk/client-s3';
import { requireEnv } from '../config/env.ts';

// Adapter do DigitalOcean Spaces (API S3-compatível). Todos os objetos são privados.
// O banco guarda apenas `key` e `url` (link); o conteúdo nunca vai para o Postgres.
export const NOTARA_PREFIX = 'notara/';

let client: S3Client | undefined;
function s3(): S3Client {
  client ??= new S3Client({
    endpoint: requireEnv('DO_SPACES_ENDPOINT'),
    region: requireEnv('DO_SPACES_REGION'),
    credentials: {
      accessKeyId: requireEnv('DO_SPACES_KEY'),
      secretAccessKey: requireEnv('DO_SPACES_SECRET'),
    },
    maxAttempts: 1, // retry com backoff é feito por withRetry
  });
  return client;
}

export const bucket = (): string => requireEnv('DO_SPACES_NAME');

/** Link canônico do objeto (não é público: o bucket é privado). */
export function objectUrl(key: string): string {
  const base = (process.env.AWS_CLOUDFRONT_URL ?? `https://${bucket()}.${requireEnv('DO_SPACES_REGION')}.digitaloceanspaces.com`).replace(/\/$/, '');
  return `${base}/${key}`;
}

function assertKey(key: string, prefix: string): void {
  if (!key.startsWith(prefix) || key.includes('..') || key.startsWith('/')) {
    throw new Error(`Chave fora do prefixo permitido: ${prefix}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retry exponencial com jitter para SlowDown/503/erros de rede. */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 5): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      const retriable = status === undefined || status === 429 || status >= 500;
      if (!retriable || i === attempts - 1) break;
      await sleep(2 ** i * 300 + Math.random() * 200);
    }
  }
  throw last;
}

export interface PutResult { key: string; url: string; size: number; etag?: string }

export async function putObject(
  key: string,
  body: Buffer,
  opts: { contentType: string; contentEncoding?: string; metadata?: Record<string, string>; prefix?: string },
): Promise<PutResult> {
  assertKey(key, opts.prefix ?? NOTARA_PREFIX);
  const input: PutObjectCommandInput = {
    Bucket: bucket(),
    Key: key,
    Body: body,
    ContentType: opts.contentType,
    ContentLength: body.length,
    ACL: 'private',
    Metadata: opts.metadata,
    ...(opts.contentEncoding ? { ContentEncoding: opts.contentEncoding } : {}),
  };
  const out = await withRetry(() => s3().send(new PutObjectCommand(input)));
  return { key, url: objectUrl(key), size: body.length, etag: out.ETag };
}

export async function headObject(key: string): Promise<{ size: number; metadata: Record<string, string> } | null> {
  try {
    const out = await withRetry(() => s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key })));
    return { size: Number(out.ContentLength ?? 0), metadata: out.Metadata ?? {} };
  } catch (e) {
    if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}

export async function getObjectBuffer(key: string): Promise<Buffer> {
  const out = await withRetry(() => s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key })));
  const bytes = await out.Body!.transformToByteArray();
  return Buffer.from(bytes);
}

export async function deleteObject(key: string, prefix = NOTARA_PREFIX): Promise<void> {
  assertKey(key, prefix);
  await withRetry(() => s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key })));
}
