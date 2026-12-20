import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { config } from '../config';
import { utf8FileName } from '../lib/file-name';

// Ensure upload directory exists
if (!fs.existsSync(config.UPLOAD_DIR)) {
  fs.mkdirSync(config.UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, config.UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    // Generate a unique filename: timestamp + random hex + original extension
    const ext = path.extname(file.originalname);
    const uniqueSuffix = Date.now() + '-' + crypto.randomBytes(6).toString('hex');
    cb(null, `${uniqueSuffix}${ext}`);
  },
});

/** Raised by the upload filter; the error handler maps it to HTTP 415. */
export class UnsupportedFileTypeError extends Error {
  constructor() {
    super('Only CSV files are allowed');
    this.name = 'UnsupportedFileTypeError';
  }
}

/**
 * Multer middleware configured for CSV uploads
 */
export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: config.MAX_FILE_SIZE,
    files: 1,
    fields: 10,
  },
  fileFilter: (_req, file, cb) => {
    file.originalname = utf8FileName(file.originalname);
    // Only accept CSV files. The extension is required: the MIME type is
    // whatever the client claims, so on its own it proves nothing (and
    // browsers send different types for .csv — text/csv, application/
    // vnd.ms-excel, sometimes octet-stream). Content is validated by the parser.
    if (file.originalname.toLowerCase().endsWith('.csv')) {
      cb(null, true);
    } else {
      cb(new UnsupportedFileTypeError());
    }
  },
});

/**
 * Calculates SHA-256 checksum of a file
 */
export function calculateChecksum(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    
    stream.on('error', err => reject(err));
    stream.on('data', chunk => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}
