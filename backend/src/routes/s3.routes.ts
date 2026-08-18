import { Router, Request, Response } from 'express';
import multer from 'multer';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { config } from '../config';

export const s3Router = Router();

// Credentials resolved automatically via SDK chain:
// local dev → ~/.aws/credentials  |  production → IAM Role on the instance
const s3 = new S3Client({ region: config.AWS_REGION ?? 'eu-north-1' });

// Multer holds the uploaded file entirely in memory (Buffer) so it can be
// piped straight into PutObjectCommand without ever touching disk. 10 MB cap
// guards against accidental large uploads filling RAM.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
});

/**
 * Accepts a multipart/form-data upload (field name 'file') and PUTs it into
 * the configured S3 bucket under `uploads/<timestamp>-<safeName>`. Filename
 * is sanitized to ASCII-safe characters to avoid odd S3 key encoding issues.
 */
s3Router.post('/upload', upload.single('file'), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'No file attached. Use field name "file".' });
    return;
  }

  if (!config.S3_BUCKET_NAME) {
    res.status(500).json({ error: 'S3_BUCKET_NAME not configured on the server.' });
    return;
  }

  const timestamp = Date.now();
  const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
  const key = `uploads/${timestamp}-${safeName}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: config.S3_BUCKET_NAME,
      Key: key,
      Body: req.file.buffer,
      ContentType: req.file.mimetype ?? undefined,
      Metadata: {
        uploadedBy: String(req.user?.['email'] ?? req.user?.['sub'] ?? 'unknown'),
        method: 'backend-api',
      },
    })
  );

  res.status(201).json({
    success: true,
    bucket: config.S3_BUCKET_NAME,
    key,
    region: config.AWS_REGION,
    size: req.file.size,
    contentType: req.file.mimetype,
    url: `https://${config.S3_BUCKET_NAME}.s3.${config.AWS_REGION}.amazonaws.com/${key}`,
  });
});
