import express, { Router } from 'express';
import { z } from 'zod';
import { AttachmentLimit, pageRepository } from './page.repository';
import { extname } from 'node:path';

export const pageRouter = Router();
const id = z.uuid();
const note = z.object({ body: z.string().trim().min(1).max(5000), progress: z.number().int().min(0).max(100) }).strict();
const name = z.string().trim().min(1).max(180).refine(v => !/[\\/\x00-\x1f\x7f]/.test(v), 'Invalid filename');
const allowed = new Set(['.pdf','.docx','.xlsx','.pptx','.txt','.csv','.png','.jpg','.jpeg']);
pageRouter.get('/:id/page', async (req,res) => {
  res.json(await pageRepository.get(id.parse(req.params.id), z.coerce.number().int().min(1).max(100000).default(1).parse(req.query.page)));
});
pageRouter.post('/:id/notes', async (req,res) => {
  const input = note.parse(req.body);
  res.status(201).json(await pageRepository.note(id.parse(req.params.id),input.body,input.progress));
});
// One bounded raw binary file per request. No third-party upload dependency.
pageRouter.post('/:id/files', express.raw({ type: 'application/octet-stream', limit: '5mb' }), async (req,res) => {
  const taskId = id.parse(req.params.id), filename = name.parse(req.query.filename);
  if (!allowed.has(extname(filename).toLowerCase()) || !Buffer.isBuffer(req.body) || !req.body.length) {
    res.status(400).json({ message: 'Choose a supported, nonempty document or image' }); return;
  }
  try { res.status(201).json(await pageRepository.attach(taskId,filename,req.body)); }
  catch (err) { if (err instanceof AttachmentLimit) { res.status(409).json({ message: err.message }); return; } throw err; }
});
pageRouter.get('/:id/files/:fileId', async (req,res) => {
  const file = await pageRepository.download(id.parse(req.params.id),id.parse(req.params.fileId));
  // Never serve untrusted content inline. Extension allow-list is not malware scanning.
  res.set('X-Content-Type-Options','nosniff').set('Cache-Control','no-store');
  res.attachment(file.filename).type('application/octet-stream').send(Buffer.from(file.content));
});
pageRouter.delete('/:id/files/:fileId', async (req,res) => {
  await pageRepository.remove(id.parse(req.params.id),id.parse(req.params.fileId)); res.status(204).end();
});
