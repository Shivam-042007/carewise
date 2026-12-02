import { Router } from 'express';
import * as db from '../lib/db.js';
import { imageStore } from '../lib/imageStore.js';
import { diagnosisSchema, displayNameSchema, profileSchema } from '../schemas.js';

export const meRouter = Router();

// Current user (profile row is created on the first call after sign-in).
meRouter.get('/', async (req, res) => {
  const user = await db.getOrCreateUser(req.user!);
  res.json({ uid: req.user!.uid, ...user });
});

meRouter.put('/name', async (req, res) => {
  const { displayName } = displayNameSchema.parse(req.body);
  await db.getOrCreateUser(req.user!);
  await db.updateName(req.user!.uid, displayName);
  res.json({ displayName });
});

// Health profile: basics + allergies + chronic conditions.
meRouter.put('/profile', async (req, res) => {
  const profile = profileSchema.parse(req.body);
  await db.getOrCreateUser(req.user!);
  await db.updateProfile(req.user!.uid, profile);
  res.json({ profile });
});

// User-edited "last diagnosis" (Gemini fills it from reports; the user can correct or clear it).
meRouter.put('/diagnosis', async (req, res) => {
  const { label, notes } = diagnosisSchema.parse(req.body);
  await db.getOrCreateUser(req.user!);
  const lastDiagnosis = { label, notes, source: 'user' as const, updatedAt: Date.now() };
  await db.setLastDiagnosis(req.user!.uid, lastDiagnosis);
  res.json({ lastDiagnosis });
});

meRouter.delete('/diagnosis', async (req, res) => {
  await db.setLastDiagnosis(req.user!.uid, null);
  res.status(204).end();
});

// Permanently deletes the account and every piece of health data we hold.
meRouter.delete('/', async (req, res) => {
  const uid = req.user!.uid;
  await imageStore.remove(await db.allImagePaths(uid));
  await db.deleteAuthUser(uid); // cascades to profile, conversations, messages, reports
  res.status(204).end();
});
