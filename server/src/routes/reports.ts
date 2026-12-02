import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../config.js';
import { analyzeMedicalImage } from '../gemini.js';
import * as db from '../lib/db.js';
import { formatAnalysisMessage } from '../lib/format.js';
import { HttpError } from '../lib/http.js';
import { normalizeImage } from '../lib/imageNormalize.js';
import { imageStore } from '../lib/imageStore.js';
import { uploadLimiter } from '../middleware/limits.js';

export const reportsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
});

const bodySchema = z.object({
  note: z.string().trim().max(500).optional().default(''),
  conversationId: z.string().trim().max(100).optional(),
  language: z.string().trim().max(30).optional().default('English'),
});

// Upload + analyse a photo of a medical report or prescription.
reportsRouter.post('/', uploadLimiter, upload.single('image'), async (req, res) => {
  const uid = req.user!.uid;
  if (!req.file) throw new HttpError(400, 'Please attach a photo of your report or prescription.', 'no_file');
  const { note, conversationId, language } = bodySchema.parse(req.body);

  const user = await db.getOrCreateUser(req.user!);
  const image = await normalizeImage(req.file.buffer);

  const analysis = await analyzeMedicalImage({ image, profile: user.profile, last: user.lastDiagnosis, note, language });
  if (analysis.documentType === 'not_medical' || !analysis.readable) {
    throw new HttpError(
      422,
      analysis.summary || 'I could not read that clearly. Please retake the photo in good light with the whole page in frame.',
      'unreadable_document',
    );
  }

  // Reuse the open conversation if it is the user's, otherwise start a new one.
  let conv = conversationId ? await db.getConversation(uid, conversationId) : null;
  if (!conv) conv = await db.createConversation(uid, analysis.title.slice(0, 48) || undefined);

  const now = Date.now();
  const reportId = db.newId();
  const imagePath = await imageStore.save(uid, reportId, image);
  try {
    await db.insertReport(uid, { id: reportId, note, analysis, imagePath, mimeType: image.mimeType, conversationId: conv.id, createdAt: now });
  } catch (err) {
    await imageStore.remove([imagePath]); // don't leave an orphaned file behind
    throw err;
  }

  // Auto-fill "last diagnosis" from the document; the user can edit or clear it any time.
  if (analysis.diagnosis?.label) {
    await db.setLastDiagnosis(uid, {
      label: analysis.diagnosis.label,
      notes: analysis.diagnosis.rationale ?? '',
      source: 'gemini',
      basis: analysis.diagnosis.basis,
      reportId,
      updatedAt: now,
    });
  }

  // Record the upload in chat history.
  const messages = await db.addMessages(uid, [
    { conversationId: conv.id, role: 'user', text: note || 'Shared a photo of my medical document.', reportId, createdAt: now + 1 },
    { conversationId: conv.id, role: 'assistant', text: formatAnalysisMessage(analysis), reportId, createdAt: now + 2 },
  ]);
  await db.updateConversation(uid, conv.id, { preview: analysis.summary.slice(0, 120), touchedAt: now + 2 });

  res.status(201).json({
    report: { id: reportId, createdAt: now, note, analysis, conversationId: conv.id },
    conversationId: conv.id,
    messages,
    lastDiagnosisUpdated: Boolean(analysis.diagnosis?.label),
  });
});

reportsRouter.get('/', async (req, res) => {
  const reports = await db.listReports(req.user!.uid);
  res.json({
    reports: reports.map((r) => ({
      id: r.id,
      title: r.analysis?.title ?? 'Medical document',
      documentType: r.analysis?.documentType,
      urgency: r.analysis?.urgency,
      diagnosis: r.analysis?.diagnosis ?? null,
      createdAt: r.createdAt,
    })),
  });
});

async function mustOwnReport(uid: string, id: string) {
  const report = await db.getReport(uid, id);
  if (!report) throw new HttpError(404, 'Report not found', 'not_found');
  return report;
}

reportsRouter.get('/:id', async (req, res) => {
  const r = await mustOwnReport(req.user!.uid, String(req.params.id));
  res.json({ id: r.id, createdAt: r.createdAt, note: r.note, analysis: r.analysis, conversationId: r.conversationId });
});

// Image bytes (the browser fetches this with the auth header and shows it as a blob URL).
reportsRouter.get('/:id/image', async (req, res) => {
  const r = await mustOwnReport(req.user!.uid, String(req.params.id));
  const img = r.imagePath ? await imageStore.load(r.imagePath) : null;
  if (!img) throw new HttpError(404, 'Image not found', 'not_found');
  res.setHeader('Content-Type', img.mimeType);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.send(img.buffer);
});

reportsRouter.delete('/:id', async (req, res) => {
  const uid = req.user!.uid;
  const r = await mustOwnReport(uid, String(req.params.id));
  const path = await db.deleteReport(uid, r.id);
  if (path) await imageStore.remove([path]);
  // If this report supplied the current "last diagnosis", clear it.
  const user = await db.getOrCreateUser(req.user!);
  if (user.lastDiagnosis?.reportId === r.id) await db.setLastDiagnosis(uid, null);
  res.status(204).end();
});
