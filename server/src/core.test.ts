import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

process.env.GEMINI_API_KEY ??= 'test-key';
process.env.SUPABASE_URL ??= 'http://127.0.0.1:54321';
process.env.SUPABASE_SECRET_KEY ??= 'sb_secret_test_key_for_unit_tests_only';

const { detectRedFlag } = await import('./safety.js');
const { analysisSchema, parseJsonLoose, profileSchema } = await import('./schemas.js');
const { profileContext, ageFromDob, chatSystemPrompt } = await import('./prompts.js');
const { formatAnalysisMessage } = await import('./lib/format.js');

describe('red-flag detection', () => {
  const emergencies = [
    'I have chest pain and my left arm feels numb',
    "I can't breathe properly since morning",
    'my dad has slurred speech and face drooping',
    'she is unresponsive after the fall',
    'I am vomiting blood',
    'throat is closing after eating peanuts',
    'mujhe seene me dard ho raha hai',
    'सीने में दर्द है और सांस लेने में तकलीफ',
  ];
  for (const t of emergencies) {
    it(`flags emergency: ${t}`, () => assert.equal(detectRedFlag(t)?.level, 'emergency'));
  }

  it('flags self-harm as crisis (not generic emergency)', () => {
    assert.equal(detectRedFlag('I want to die')?.level, 'crisis');
    assert.equal(detectRedFlag('मुझे आत्महत्या के विचार आ रहे हैं')?.level, 'crisis');
  });

  it('does not flag ordinary symptoms', () => {
    for (const t of ['I have a mild sore throat for two days', 'runny nose and sneezing', 'what is paracetamol used for?']) {
      assert.equal(detectRedFlag(t), null, t);
    }
  });

  it('includes the configured emergency number', () => {
    assert.match(detectRedFlag('chest pain')!.message, /112/);
  });
});

describe('model output parsing', () => {
  it('parses JSON wrapped in fences and chatter', () => {
    const raw = 'Sure! ```json\n{"title":"CBC","summary":"ok"}\n``` hope that helps';
    assert.deepEqual(parseJsonLoose(raw), { title: 'CBC', summary: 'ok' });
  });
  it('throws when there is no JSON', () => assert.throws(() => parseJsonLoose('no json here')));

  it('tolerates missing/odd fields with safe defaults', () => {
    const a = analysisSchema.parse({
      documentType: 'something_new',
      title: 'Blood test',
      summary: 'Looks fine',
      findings: [{ name: 'Hb', value: '9.1', unit: 'g/dL', status: 'LOW??' }],
      diagnosis: { label: 'Possible anemia' },
    });
    assert.equal(a.documentType, 'other_medical');
    assert.equal(a.findings[0]!.status, 'unknown');
    assert.equal(a.findings[0]!.referenceRange, null);
    assert.equal(a.diagnosis?.basis, 'ai_suggestion');
    assert.equal(a.urgency, 'routine');
    assert.deepEqual(a.medicines, []);
  });

  it('null diagnosis stays null', () => assert.equal(analysisSchema.parse({ diagnosis: null }).diagnosis, null));
});

describe('profile validation', () => {
  it('accepts valid and rejects bad values', () => {
    assert.ok(profileSchema.parse({ dateOfBirth: '2000-04-07', sex: 'male', heightCm: 175, allergies: ['Penicillin'] }));
    assert.throws(() => profileSchema.parse({ dateOfBirth: '2999-01-01' }));
    assert.throws(() => profileSchema.parse({ heightCm: 5 }));
    assert.throws(() => profileSchema.parse({ bloodGroup: 'Z+' }));
  });
});

describe('prompt context', () => {
  it('computes age and only lists filled fields', () => {
    const year = new Date().getFullYear() - 30;
    assert.equal(ageFromDob(`${year}-01-01`) === 30 || ageFromDob(`${year}-01-01`) === 29, true);
    const ctx = profileContext({ allergies: ['Penicillin'], conditions: [], sex: 'prefer_not_to_say' }, null);
    assert.match(ctx, /Allergies: Penicillin/);
    assert.doesNotMatch(ctx, /Sex/);
    assert.equal(profileContext({}, null), 'No profile details provided.');
  });
  it('adds the safety notice only for flagged messages', () => {
    assert.match(chatSystemPrompt({}, null, true), /SAFETY NOTICE/);
    assert.doesNotMatch(chatSystemPrompt({}, null, false), /SAFETY NOTICE/);
  });
  it('includes last diagnosis with its origin', () => {
    const ctx = profileContext({}, { label: 'Type 2 diabetes', source: 'user' });
    assert.match(ctx, /entered by the user/);
  });
});

describe('chat formatting of a report analysis', () => {
  it('labels AI-suggested diagnoses and surfaces abnormal results first', () => {
    const msg = formatAnalysisMessage(
      analysisSchema.parse({
        documentType: 'lab_report',
        title: 'Complete blood count',
        summary: 'Hemoglobin is below range.',
        urgency: 'soon',
        findings: [
          { name: 'WBC', value: '7', unit: 'x10^9/L', status: 'normal' },
          { name: 'Hemoglobin', value: '9.1', unit: 'g/dL', referenceRange: '12-15', status: 'low' },
        ],
        diagnosis: { label: 'Possible iron-deficiency anemia', basis: 'ai_suggestion' },
        warnings: ['Ferrous sulfate is fine with your listed allergies'],
      }),
    );
    assert.match(msg, /Results worth a look/);
    assert.match(msg, /Hemoglobin 9\.1 g\/dL \(ref 12-15\): low/);
    assert.doesNotMatch(msg, /WBC/);
    assert.match(msg, /AI-suggested, please confirm with your doctor/);
    assert.match(msg, /not a medical diagnosis/);
  });
  it('adds an urgent banner when needed', () => {
    const msg = formatAnalysisMessage(analysisSchema.parse({ title: 'x', summary: 'y', urgency: 'urgent' }));
    assert.match(msg, /^\*\*Some details/);
  });
});
