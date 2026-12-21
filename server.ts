import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const WPF_ROOT = path.resolve(__dirname, 'windows-wpf');
const DIST_DIR = path.resolve(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 3000;

interface CollectedFile {
  relativePath: string;
  absolutePath: string;
  size: number;
}

function collectFiles(dir: string, baseDir: string, acc: CollectedFile[] = []): CollectedFile[] {
  if (!fs.existsSync(dir)) return acc;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'bin' || entry.name === 'obj' || entry.name === 'publish' || entry.name === 'dist') {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(fullPath, baseDir, acc);
    } else if (entry.isFile()) {
      const stat = fs.statSync(fullPath);
      const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
      acc.push({ relativePath: rel, absolutePath: fullPath, size: stat.size });
    }
  }
  return acc.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/wpf-files', (_req, res) => {
    try {
      const files = collectFiles(WPF_ROOT, WPF_ROOT)
        .filter((f) => !/\.(ico|png|jpg|jpeg|wav|exe)$/i.test(f.relativePath))
        .map((f) => ({
          path: f.relativePath,
          size: f.size,
          content: fs.readFileSync(f.absolutePath, 'utf-8'),
        }));
      res.json({
        projectName: 'FolioReader (.NET 8 WPF, Windows 11 x64)',
        installerOutputName: 'PDFReader_Setup.exe',
        workflowPath: '.github/workflows/build-windows-exe.yml',
        fileCount: files.length,
        files,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list project files.' });
    }
  });

  app.get('/api/download-wpf-project', async (_req, res) => {
    try {
      const zip = new JSZip();
      const files = collectFiles(WPF_ROOT, WPF_ROOT);
      if (files.length === 0) {
        res.status(404).json({ error: 'WPF project directory not found.' });
        return;
      }
      for (const f of files) {
        const data = fs.readFileSync(f.absolutePath);
        zip.file(`FolioReader-WPF/${f.relativePath}`, data);
      }
      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="FolioReader-WPF-Net8-Project.zip"');
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to build ZIP archive.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR);

  if (isProd) {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FolioReader server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
