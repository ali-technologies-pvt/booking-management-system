import { z } from 'zod';
import { idSchema, instantSchema } from './common';

/*
 * Client forms: consent forms, medical history, preparation instructions and aftercare.
 *
 * Each business writes its own forms in the Business Portal (or starts from one of our
 * templates), chooses which treatments and branches each form is for, and the client fills it in
 * and signs from their private booking link. Every change to a form is a new version, and each
 * signed form keeps the exact wording the client saw, their answers, signature, time, address and
 * a fingerprint of all of it. Answers and signatures are encrypted at rest.
 */

export const formKindSchema = z.enum(['consent', 'medical', 'preparation', 'aftercare']);
export type FormKind = z.infer<typeof formKindSchema>;

export const formKindLabel: Record<FormKind, string> = {
  consent: 'Consent form',
  medical: 'Medical form',
  preparation: 'Before your visit',
  aftercare: 'Aftercare',
};

export const formFieldTypeSchema = z.enum([
  'heading',
  'paragraph',
  'short_text',
  'long_text',
  'yes_no',
  'single_choice',
  'multi_choice',
  'checkbox',
  'date',
  'number',
]);
export type FormFieldType = z.infer<typeof formFieldTypeSchema>;

/** Field types that only show text and take no answer. */
export const displayOnlyFieldTypes: readonly FormFieldType[] = ['heading', 'paragraph'];

export const formFieldTypeLabel: Record<FormFieldType, string> = {
  heading: 'Heading',
  paragraph: 'Text block',
  short_text: 'Short answer',
  long_text: 'Long answer',
  yes_no: 'Yes or no',
  single_choice: 'Pick one',
  multi_choice: 'Pick any',
  checkbox: 'Tick to agree',
  date: 'Date',
  number: 'Number',
};

/** Fields that fill themselves from what the business already knows about the client. */
export const formPrefillSchema = z.enum(['name', 'email', 'phone']);
export type FormPrefill = z.infer<typeof formPrefillSchema>;

export const formFieldSchema = z
  .object({
    id: z
      .string()
      .regex(/^[a-z0-9_-]{1,40}$/i, 'Field ids use letters, numbers, - and _')
      .max(40),
    type: formFieldTypeSchema,
    /** The question, or the text itself for a heading or text block. */
    label: z.string().trim().min(1, 'Write the question').max(4000),
    help: z.string().trim().max(300).nullable().default(null),
    required: z.boolean().default(false),
    /** Choices for "Pick one" and "Pick any". */
    options: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
    /** For yes or no: ask for more detail when the client answers this. */
    detailsWhen: z.enum(['yes', 'no']).nullable().default(null),
    prefill: formPrefillSchema.nullable().default(null),
  })
  .refine(
    (f) => !(f.type === 'single_choice' || f.type === 'multi_choice') || f.options.length >= 2,
    { message: 'Give at least two choices', path: ['options'] },
  );
export type FormField = z.infer<typeof formFieldSchema>;

/** Which visits a form is for. Null means every service, or every branch. */
export const formAudienceSchema = z.object({
  serviceIds: z.array(idSchema).max(500).nullable().default(null),
  branchIds: z.array(idSchema).max(100).nullable().default(null),
});
export type FormAudience = z.infer<typeof formAudienceSchema>;

/** What the business writes. Saving a change publishes a new version. */
export const formContentSchema = z.object({
  kind: formKindSchema,
  title: z.string().trim().min(2, 'Give the form a name').max(120),
  /** The disclaimer, consent statement or instructions shown above the questions. */
  intro: z.string().trim().max(20_000).default(''),
  fields: z.array(formFieldSchema).max(80).default([]),
  /** Ask the client to sign with their finger or mouse. */
  signature: z.boolean().default(true),
});
export type FormContent = z.infer<typeof formContentSchema>;

export const saveFormInputSchema = formContentSchema
  .extend({
    audience: formAudienceSchema.default({ serviceIds: null, branchIds: null }),
    /**
     * Null: fill it in for every visit. A number: one signed copy lasts this many days, e.g. a
     * medical history that is renewed every year.
     */
    validForDays: z.number().int().min(1).max(3650).nullable().default(null),
    active: z.boolean().default(true),
    /** After a change, ask clients who signed an older version to sign again. */
    resignOlderVersions: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    const ids = new Set<string>();
    v.fields.forEach((f, i) => {
      if (ids.has(f.id)) {
        ctx.addIssue({ code: 'custom', message: 'Two fields share an id', path: ['fields', i] });
      }
      ids.add(f.id);
    });
    if (v.audience.serviceIds?.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Pick at least one treatment, or choose all treatments',
        path: ['audience', 'serviceIds'],
      });
    }
    if (v.audience.branchIds?.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Pick at least one branch, or choose all branches',
        path: ['audience', 'branchIds'],
      });
    }
  });
export type SaveFormInput = z.input<typeof saveFormInputSchema>;
export type SaveFormValues = z.infer<typeof saveFormInputSchema>;

export const formTemplateSchema = formContentSchema.extend({
  id: idSchema,
  audience: formAudienceSchema,
  validForDays: z.number().int().nullable(),
  active: z.boolean(),
  version: z.number().int(),
  versionId: idSchema,
  /** Signed copies of older versions than this do not count any more. */
  minVersion: z.number().int(),
  /** The starter template it came from, if any. */
  starter: z.string().nullable(),
  submissions: z.number().int(),
  updatedAt: instantSchema,
});
export type FormTemplate = z.infer<typeof formTemplateSchema>;

/** Starting a form from one of our templates, or from a blank page. */
export const createFormInputSchema = z.union([
  z.object({ starter: z.string().min(1).max(40) }),
  saveFormInputSchema,
]);
export type CreateFormInput = z.input<typeof createFormInputSchema>;

/* -------------------------------------------------------------------------- */
/* Answers                                                                    */
/* -------------------------------------------------------------------------- */

export const formAnswerSchema = z.object({
  value: z
    .union([z.string().max(5000), z.array(z.string().max(120)).max(20), z.boolean()])
    .nullable(),
  /** More detail, for yes or no questions that ask for it, or a comment. */
  details: z.string().trim().max(2000).nullable().default(null),
});
export type FormAnswer = z.infer<typeof formAnswerSchema>;
export const formAnswersSchema = z.record(z.string().max(40), formAnswerSchema);
export type FormAnswers = z.infer<typeof formAnswersSchema>;

/** A finger or mouse signature as a PNG data address, kept small. */
export const signatureSchema = z
  .string()
  .max(300_000, 'The signature is too large')
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, 'Sign in the box');

const isBlank = (a: FormAnswer | undefined) =>
  !a ||
  a.value === null ||
  a.value === false ||
  (typeof a.value === 'string' && a.value.trim() === '') ||
  (Array.isArray(a.value) && a.value.length === 0);

/**
 * Checks answers against the form. Returns a message per field id; empty means all good. The
 * Client Portal shows these next to each question and the API refuses the same mistakes.
 */
export const checkFormAnswers = (
  fields: readonly FormField[],
  answers: FormAnswers,
): Record<string, string> => {
  const problems: Record<string, string> = {};
  for (const field of fields) {
    if (displayOnlyFieldTypes.includes(field.type)) continue;
    const answer = answers[field.id];
    const value = answer?.value;
    if (field.required && isBlank(answer)) {
      problems[field.id] =
        field.type === 'checkbox' ? 'Please tick to continue' : 'Please answer this question';
      continue;
    }
    if (isBlank(answer)) continue;
    switch (field.type) {
      case 'yes_no':
        if (value !== 'yes' && value !== 'no') problems[field.id] = 'Choose yes or no';
        else if (field.detailsWhen === value && !answer?.details?.trim())
          problems[field.id] = 'Please give us a few details';
        break;
      case 'single_choice':
        if (typeof value !== 'string' || !field.options.includes(value))
          problems[field.id] = 'Choose one of the options';
        break;
      case 'multi_choice':
        if (!Array.isArray(value) || value.some((v) => !field.options.includes(v)))
          problems[field.id] = 'Choose from the options';
        break;
      case 'checkbox':
        if (value !== true) problems[field.id] = 'Please tick to continue';
        break;
      case 'date':
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
          problems[field.id] = 'Enter a date';
        break;
      case 'number':
        if (typeof value !== 'string' || !Number.isFinite(Number(value)))
          problems[field.id] = 'Enter a number';
        break;
      default:
        if (typeof value !== 'string') problems[field.id] = 'Please answer this question';
    }
  }
  return problems;
};

/** How an answer reads on screen and on the PDF. */
export const answerText = (field: FormField, answer: FormAnswer | undefined): string => {
  if (!answer || answer.value === null) return 'Not answered';
  const { value } = answer;
  if (field.type === 'checkbox') return value === true ? 'Agreed' : 'Not ticked';
  if (field.type === 'yes_no') return value === 'yes' ? 'Yes' : value === 'no' ? 'No' : '';
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'None';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return value.trim() || 'Not answered';
};

/* -------------------------------------------------------------------------- */
/* What the client sees                                                       */
/* -------------------------------------------------------------------------- */

export const clientFormStatusSchema = z.enum(['todo', 'done', 'read']);
export type ClientFormStatus = z.infer<typeof clientFormStatusSchema>;

/** One form on a client's booking. */
export const clientFormSchema = formContentSchema.extend({
  templateId: idSchema,
  versionId: idSchema,
  version: z.number().int(),
  /** Forms with questions or a signature need doing; the rest are there to read. */
  needsAnswer: z.boolean(),
  status: clientFormStatusSchema,
  submittedAt: instantSchema.nullable(),
  /** Set when an earlier signed copy still counts, e.g. a medical form signed this year. */
  validUntil: instantSchema.nullable(),
});
export type ClientForm = z.infer<typeof clientFormSchema>;

export const bookingFormsSchema = z.object({
  forms: z.array(clientFormSchema),
  /** What the business knows already, used to fill in name, email and phone fields. */
  prefill: z.object({ name: z.string(), email: z.string(), phone: z.string() }),
  /** Forms can be filled in until the visit is over. */
  open: z.boolean(),
});
export type BookingForms = z.infer<typeof bookingFormsSchema>;

/** Counts shown on a booking: forms that need doing and how many are done. */
export const formsSummarySchema = z.object({ required: z.number().int(), done: z.number().int() });
export type FormsSummary = z.infer<typeof formsSummarySchema>;

export const submitFormInputSchema = z.object({
  key: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'This link is not valid'),
  /** The version the client read; a newer one means they must read it again. */
  versionId: idSchema,
  answers: formAnswersSchema,
  signerName: z.string().trim().min(2, 'Type your full name').max(120),
  signature: signatureSchema.nullable().default(null),
});
export type SubmitFormInput = z.input<typeof submitFormInputSchema>;

/* -------------------------------------------------------------------------- */
/* Signed forms, as the clinic sees them                                      */
/* -------------------------------------------------------------------------- */

export const formSubmissionSummarySchema = z.object({
  id: idSchema,
  templateId: idSchema,
  kind: formKindSchema,
  title: z.string(),
  version: z.number().int(),
  appointmentId: idSchema.nullable(),
  branchId: idSchema.nullable(),
  signerName: z.string(),
  signed: z.boolean(),
  submittedAt: instantSchema,
  /** Filled in by the client from their link, or by the team in the clinic. */
  via: z.enum(['client', 'staff']),
  voided: z.object({ at: instantSchema, by: z.string(), reason: z.string() }).nullable(),
  /** False when a newer version asks clients to sign again. */
  current: z.boolean(),
});
export type FormSubmissionSummary = z.infer<typeof formSubmissionSummarySchema>;

export const formSubmissionSchema = formSubmissionSummarySchema.extend({
  content: formContentSchema,
  answers: formAnswersSchema,
  signature: z.string().nullable(),
  client: z.object({ id: idSchema, name: z.string(), phone: z.string(), email: z.string() }),
  visit: z
    .object({ startsAt: instantSchema, serviceName: z.string(), staffName: z.string() })
    .nullable(),
  /** Proof of signing, printed on the PDF. */
  evidence: z.object({
    ip: z.string().nullable(),
    userAgent: z.string().nullable(),
    /** SHA-256 of the wording, answers and signature at the moment of signing. */
    fingerprint: z.string(),
  }),
});
export type FormSubmission = z.infer<typeof formSubmissionSchema>;

export const voidFormInputSchema = z.object({
  reason: z.string().trim().min(3, 'Say why').max(300),
});
export type VoidFormInput = z.infer<typeof voidFormInputSchema>;

/** Forms status for a set of bookings, for the Today page and calendar. */
export const formsStatusQuerySchema = z.object({
  ids: z
    .string()
    .transform((s) => s.split(',').filter(Boolean))
    .pipe(z.array(idSchema).max(200)),
});

/** A link the team can open on a clinic tablet, or send, so the client fills in their forms. */
export const formLinkSchema = z.object({ url: z.string() });
export type FormLink = z.infer<typeof formLinkSchema>;

/* -------------------------------------------------------------------------- */
/* Which forms a visit needs                                                  */
/* -------------------------------------------------------------------------- */

export interface FormRule {
  id: string;
  kind: FormKind;
  fields: readonly FormField[];
  signature: boolean;
  audience: FormAudience;
  active: boolean;
  validForDays: number | null;
  minVersion: number;
}

export const formAppliesTo = (
  form: Pick<FormRule, 'active' | 'audience'>,
  visit: { serviceId: string; branchId: string | null },
): boolean =>
  form.active &&
  (form.audience.serviceIds === null || form.audience.serviceIds.includes(visit.serviceId)) &&
  (form.audience.branchIds === null ||
    visit.branchId === null ||
    form.audience.branchIds.includes(visit.branchId));

/**
 * A form needs the client to do something when it wants a signature or has a required question.
 * Forms with only optional questions are there to read; the client may still answer and send.
 */
export const formNeedsAnswer = (form: Pick<FormRule, 'fields' | 'signature'>): boolean =>
  form.signature || form.fields.some((f) => f.required && !displayOnlyFieldTypes.includes(f.type));

export interface PastSubmission {
  templateId: string;
  version: number;
  submittedAt: number;
  appointmentId: string | null;
  /** When the visit it was signed for starts, if it was for a visit. */
  visitStartsAt: number | null;
  voided: boolean;
}

const DAY_MS = 86_400_000;
/** Treatments booked back to back are one visit: one signed consent covers them all. */
const SAME_VISIT_MS = 12 * 3_600_000;

/**
 * Whether an earlier signed copy covers this visit. Forms for every visit count when signed for
 * this booking or another treatment in the same visit; forms that last a number of days count
 * while they are still in date on the day of the visit.
 */
export const coveringSubmission = <S extends PastSubmission>(
  form: Pick<FormRule, 'id' | 'validForDays' | 'minVersion'>,
  visit: { id: string; startsAt: number },
  past: readonly S[],
): { submission: S; validUntil: number | null } | null => {
  let best: { submission: S; validUntil: number | null } | null = null;
  for (const s of past) {
    if (s.templateId !== form.id || s.voided || s.version < form.minVersion) continue;
    if (form.validForDays !== null) {
      const validUntil = s.submittedAt + form.validForDays * DAY_MS;
      if (validUntil >= visit.startsAt && (!best || s.submittedAt > best.submission.submittedAt))
        best = { submission: s, validUntil };
      continue;
    }
    const sameVisit =
      s.appointmentId === visit.id ||
      (s.visitStartsAt !== null && Math.abs(s.visitStartsAt - visit.startsAt) <= SAME_VISIT_MS);
    if (sameVisit && (!best || s.submittedAt > best.submission.submittedAt))
      best = { submission: s, validUntil: null };
  }
  return best;
};

/* -------------------------------------------------------------------------- */
/* Starter templates                                                          */
/* -------------------------------------------------------------------------- */

export interface FormStarter {
  key: string;
  description: string;
  validForDays: number | null;
  content: FormContent;
}

const field = (
  id: string,
  type: FormFieldType,
  label: string,
  extra: Partial<Omit<FormField, 'id' | 'type' | 'label'>> = {},
): FormField => ({
  id,
  type,
  label,
  help: null,
  required: !displayOnlyFieldTypes.includes(type),
  options: [],
  detailsWhen: null,
  prefill: null,
  ...extra,
});

const yesNo = (id: string, label: string, detailsWhen: 'yes' | 'no' | null = 'yes') =>
  field(id, 'yes_no', label, { detailsWhen });

/**
 * Our ready-made forms. A business copies one and changes anything; nothing here is shared
 * after the copy. Wording is general and the business is told to have it checked for their
 * treatments and country.
 */
export const formStarters: readonly FormStarter[] = [
  {
    key: 'treatment-consent',
    description: 'General consent for any treatment: risks, benefits, questions and signature.',
    validForDays: null,
    content: {
      kind: 'consent',
      title: 'Treatment consent',
      signature: true,
      intro: [
        'This form confirms that you understand the treatment you have booked, its benefits, its risks and the alternatives, and that you agree to go ahead.',
        '',
        'ABOUT THE TREATMENT',
        'Your practitioner will explain what the treatment involves, how many sessions may be needed and what results you can reasonably expect. Results vary from person to person and cannot be guaranteed.',
        '',
        'RISKS',
        'Every treatment carries some risk. Common effects include redness, swelling, tenderness and bruising, which usually settle within a few days. Less common effects include infection, allergic reaction, changes in skin colour and, rarely, scarring. Your practitioner will talk you through the risks that apply to you.',
        '',
        'YOUR RIGHTS',
        'You can ask questions at any time, and you can change your mind before the treatment starts. Your information is kept private and only used for your care.',
      ].join('\n'),
      fields: [
        yesNo('understand', 'Do you understand the information you have been given?', 'no'),
        yesNo('enough_info', 'Have you had enough information to decide?', 'no'),
        yesNo('freely', 'Is your consent freely given?', 'no'),
        yesNo('conditions', 'Do you have any medical conditions?'),
        yesNo('pregnant', 'Are you pregnant or breastfeeding?', null),
        yesNo('allergies', 'Do you have any known allergies?'),
        yesNo(
          'medication',
          'Are you taking any medicines, including antibiotics or blood thinners?',
        ),
        yesNo('infection', 'Do you have any active infection where you are being treated?'),
        yesNo('before', 'Have you had this or a similar treatment before?'),
        field(
          'photos_records',
          'yes_no',
          'Do you agree to photos being taken for your clinical record?',
        ),
        field(
          'photos_marketing',
          'yes_no',
          'Do you agree to your photos being used, without your name, for promotion?',
        ),
        field('notes', 'long_text', 'Anything else we should know?', { required: false }),
        field(
          'agree',
          'checkbox',
          'I have read and understood this form, my questions have been answered, and I agree to the treatment.',
        ),
      ],
    },
  },
  {
    key: 'medical-history',
    description: 'Medical history and GP details. One signed copy lasts a year.',
    validForDays: 365,
    content: {
      kind: 'medical',
      title: 'Medical history',
      signature: true,
      intro:
        'Please tell us about your health so we can treat you safely. Your answers are private and only seen by the clinical team.',
      fields: [
        field('h_you', 'heading', 'About you'),
        field('name', 'short_text', 'Full name', { prefill: 'name' }),
        field('dob', 'date', 'Date of birth'),
        field('gender', 'single_choice', 'Gender', { options: ['Female', 'Male', 'Other'] }),
        field('phone', 'short_text', 'Phone number', { prefill: 'phone' }),
        field('email', 'short_text', 'Email', { prefill: 'email', required: false }),
        field('address', 'long_text', 'Home address'),
        field('height', 'number', 'Height (cm)', { required: false }),
        field('weight', 'number', 'Weight (kg)', { required: false }),
        field('h_gp', 'heading', 'Your doctor (GP)'),
        field('gp_name', 'short_text', 'GP name and practice', { required: false }),
        field('gp_phone', 'short_text', 'GP phone number', { required: false }),
        field('h_health', 'heading', 'Your health'),
        yesNo(
          'conditions',
          'Do you have any health conditions or medical history we should know about?',
        ),
        yesNo('medication', 'Do you take any medicines or supplements?'),
        yesNo('allergies', 'Do you have any allergies, or have you ever had anaphylaxis?'),
        yesNo('autoimmune', 'Do you have an autoimmune or neuromuscular disease?'),
        yesNo('bleeding', 'Do you bruise or bleed easily, or take blood thinners?'),
        yesNo('pregnant', 'Are you pregnant, trying to get pregnant or breastfeeding?', null),
        field('smoke', 'single_choice', 'Do you smoke?', {
          options: ['No', 'Yes', 'I used to'],
        }),
        field(
          'accurate',
          'checkbox',
          'I confirm this information is accurate to the best of my knowledge, and I will tell the clinic if anything changes.',
        ),
      ],
    },
  },
  {
    key: 'injectables-consent',
    description: 'Consent for anti-wrinkle injections and dermal fillers.',
    validForDays: null,
    content: {
      kind: 'consent',
      title: 'Injectables consent',
      signature: true,
      intro: [
        'This consent covers anti-wrinkle injections and dermal fillers.',
        '',
        'WHAT TO EXPECT',
        'Anti-wrinkle injections relax the muscles that cause lines; results show after 3 to 14 days and last around 3 to 4 months. Fillers add volume straight away and can last from 6 to 18 months.',
        '',
        'RISKS',
        'Bruising, swelling, redness and tenderness at the injection points are common. Less common: headache, drooping of the eyelid or brow, uneven results, lumps, infection and allergic reaction. Rarely, filler can block a blood vessel, which needs urgent treatment; contact the clinic straight away if you notice pain, pale or dusky skin, or changes in your sight.',
        '',
        'AFTER YOUR TREATMENT',
        'Do not rub the area, exercise hard, lie flat or drink alcohol for 24 hours.',
      ].join('\n'),
      fields: [
        yesNo('understand', 'Do you understand the risks explained above?', 'no'),
        yesNo('pregnant', 'Are you pregnant or breastfeeding?', null),
        yesNo('neuro', 'Do you have a neuromuscular disease (for example myasthenia gravis)?'),
        yesNo('event', 'Do you have an important event in the next two weeks?'),
        yesNo('previous', 'Have you had injections or fillers before? Any problems?'),
        field(
          'photos_records',
          'yes_no',
          'Do you agree to before and after photos for your record?',
        ),
        field(
          'agree',
          'checkbox',
          'I agree to the treatment and understand that results vary and a follow-up may be needed.',
        ),
      ],
    },
  },
  {
    key: 'photo-consent',
    description: 'Permission for clinical and marketing photos, on its own.',
    validForDays: 365,
    content: {
      kind: 'consent',
      title: 'Photo consent',
      signature: true,
      intro:
        'We take photos to track your results. They are stored privately with your record. You can change your mind at any time by telling the clinic.',
      fields: [
        field('records', 'yes_no', 'I agree to photos being taken for my clinical record.'),
        field(
          'marketing',
          'yes_no',
          'I agree to my photos being used, without my name, on the clinic’s website and social media.',
        ),
      ],
    },
  },
  {
    key: 'preparation',
    description: 'How to get ready for the visit. Clients read it; no signature.',
    validForDays: null,
    content: {
      kind: 'preparation',
      title: 'Before your visit',
      signature: false,
      intro: [
        'To get the best results and keep you safe, please:',
        '',
        '- Arrive 10 minutes early, without make-up on the treatment area if you can.',
        '- Avoid alcohol, aspirin and ibuprofen for 24 hours before, unless your doctor prescribed them.',
        '- Stop retinol, acids and exfoliating products 3 days before skin treatments.',
        '- Avoid sunbeds and strong sun for 2 weeks before.',
        '- Tell us if you feel unwell, have a cold sore or an infection, so we can move your visit.',
      ].join('\n'),
      fields: [field('read', 'checkbox', 'I have read these instructions.', { required: false })],
    },
  },
  {
    key: 'aftercare',
    description: 'Aftercare advice the client can read again at home.',
    validForDays: null,
    content: {
      kind: 'aftercare',
      title: 'Aftercare advice',
      signature: false,
      intro: [
        'For the next 24 to 48 hours:',
        '',
        '- Keep the area clean and do not touch or rub it.',
        '- Avoid make-up, hard exercise, saunas, steam rooms and alcohol.',
        '- Use a gentle cleanser and a high-SPF sunscreen every day.',
        '- A cold compress helps with swelling; do not press hard.',
        '',
        'Contact the clinic straight away if you notice severe pain, spreading redness, fever, or pale or dusky skin.',
      ].join('\n'),
      fields: [],
    },
  },
];

export const findFormStarter = (key: string) => formStarters.find((s) => s.key === key) ?? null;
