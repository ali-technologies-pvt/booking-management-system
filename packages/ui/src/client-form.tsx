import clsx from 'clsx';
import { Check, Eraser, MessageSquarePlus, PenLine } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  displayOnlyFieldTypes,
  type FormAnswer,
  type FormAnswers,
  type FormContent,
  type FormField,
} from '@platform/contracts';

/* -------------------------------------------------------------------------- */
/* Intro text                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Shows a form's disclaimer or instructions. Plain text written by the business: lines in
 * capitals become small headings and lines starting with "- " become bullets. Long text folds
 * behind "Read more", like a paper form handed over with the important part on top.
 */
export const FormIntro = ({
  text,
  foldAfter = 900,
  className,
}: {
  text: string;
  foldAfter?: number;
  className?: string;
}) => {
  const [open, setOpen] = useState(false);
  if (!text.trim()) return null;
  const long = text.length > foldAfter;
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = (key: string) => {
    if (bullets.length) {
      blocks.push(
        <ul key={key} className="my-2 flex flex-col gap-1.5 pl-1">
          {bullets.map((b, i) => (
            <li key={i} className="flex gap-2.5">
              <span aria-hidden className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-brand" />
              <span>{b}</span>
            </li>
          ))}
        </ul>,
      );
      bullets = [];
    }
  };
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (line.startsWith('- ') || line.startsWith('• ')) {
      bullets.push(line.slice(2));
      return;
    }
    flush(`b${i}`);
    if (!line) return;
    if (line.length <= 60 && line === line.toUpperCase() && /[A-Z]/.test(line)) {
      blocks.push(
        <p
          key={i}
          className="mt-4 mb-1 text-[11px] font-bold tracking-[0.14em] text-brand-ink first:mt-0"
        >
          {line}
        </p>,
      );
    } else {
      blocks.push(
        <p key={i} className="my-1.5">
          {line}
        </p>,
      );
    }
  });
  flush('end');
  return (
    <div className={clsx('relative', className)}>
      <div
        className={clsx(
          'text-[15px] leading-relaxed text-ink-muted',
          long && !open && 'max-h-64 overflow-hidden',
        )}
      >
        {blocks}
      </div>
      {long ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-2 text-sm font-semibold text-brand-ink underline-offset-4 hover:underline"
        >
          {open ? 'Read less' : 'Read more'}
        </button>
      ) : null}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Signature pad                                                              */
/* -------------------------------------------------------------------------- */

const INK = '#14131a';

/** Draw a signature with a finger, pen or mouse. Gives back a PNG data address, or null. */
export const SignaturePad = ({
  value,
  onChange,
  disabled,
  invalid,
}: {
  value: string | null;
  onChange: (png: string | null) => void;
  disabled?: boolean;
  invalid?: boolean;
}) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(value === null);

  /**
   * Sizes the drawing surface to how big the box is on screen, so lines stay sharp. The box can
   * be hidden when it first mounts (inside a sheet that is still opening), so this runs again
   * whenever its size changes, keeping what was drawn.
   */
  const fit = (el: HTMLCanvasElement, redraw: string | null) => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = el.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (el.width === w && el.height === h) return;
    el.width = w;
    el.height = h;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    if (redraw) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, width, height);
      img.src = redraw;
    }
  };
  // What is drawn so far, to put back after a resize.
  const latest = useRef(value);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    fit(el, latest.current);
    const observer = new ResizeObserver(() => fit(el, latest.current));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    fit(e.currentTarget, latest.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
    const ctx = e.currentTarget.getContext('2d');
    if (ctx && last.current) {
      ctx.beginPath();
      ctx.arc(last.current.x, last.current.y, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    if (empty) setEmpty(false);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || disabled) return;
    const ctx = e.currentTarget.getContext('2d');
    const next = point(e);
    if (ctx && last.current) {
      ctx.beginPath();
      ctx.moveTo(last.current.x, last.current.y);
      ctx.lineTo(next.x, next.y);
      ctx.stroke();
    }
    last.current = next;
    if (empty) setEmpty(false);
  };
  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    if (canvas.current) {
      const png = canvas.current.toDataURL('image/png');
      latest.current = png;
      onChange(png);
    }
  };
  const clear = () => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.restore();
    setEmpty(true);
    latest.current = null;
    onChange(null);
  };

  return (
    <div
      className={clsx(
        'relative overflow-hidden rounded-2xl border-2 border-dashed bg-white transition-colors select-none',
        invalid ? 'border-bad' : empty ? 'border-line' : 'border-brand',
      )}
    >
      <canvas
        ref={canvas}
        aria-label="Signature box. Draw your signature here."
        role="img"
        className={clsx(
          'block h-44 w-full touch-none',
          disabled ? 'cursor-default' : 'cursor-crosshair',
        )}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerLeave={end}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-6 bottom-10 h-px bg-[#d9d4cc]"
      />
      {empty ? (
        <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm font-medium text-[#8a857c]">
          <span className="flex flex-col items-center gap-1.5">
            <PenLine className="size-5" />
            Sign here
          </span>
        </span>
      ) : null}
      {!empty && !disabled ? (
        <button
          type="button"
          onClick={clear}
          className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg bg-[#f3f0ea] px-2.5 py-1.5 text-xs font-semibold text-[#3b3842] hover:bg-[#e9e4da]"
        >
          <Eraser className="size-3.5" /> Clear
        </button>
      ) : null}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Questions                                                                  */
/* -------------------------------------------------------------------------- */

const inputClasses =
  'w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-ink placeholder:text-ink-faint ' +
  'focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15';

const ChoicePill = ({
  checked,
  onClick,
  children,
  disabled,
  multi,
  name,
}: {
  checked: boolean;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  multi?: boolean;
  name: string;
}) => (
  <label
    className={clsx(
      'flex min-h-12 flex-1 cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-[15px] font-semibold transition',
      checked
        ? 'border-brand bg-brand-soft text-brand-ink'
        : 'border-line bg-surface text-ink hover:border-ink-faint/60',
      disabled && 'pointer-events-none',
    )}
  >
    <span>{children}</span>
    <input
      type={multi ? 'checkbox' : 'radio'}
      name={name}
      checked={checked}
      onChange={onClick}
      disabled={disabled}
      className="sr-only"
    />
    <span
      aria-hidden
      className={clsx(
        'grid size-5 shrink-0 place-items-center border-2 transition',
        multi ? 'rounded-md' : 'rounded-full',
        checked ? 'border-brand bg-brand text-on-brand' : 'border-line',
      )}
    >
      {checked ? <Check className="size-3" strokeWidth={3.5} /> : null}
    </span>
  </label>
);

const QuestionBlock = ({
  field,
  number,
  answer,
  onChange,
  problem,
  disabled,
}: {
  field: FormField;
  number: number;
  answer: FormAnswer | undefined;
  onChange: (next: FormAnswer) => void;
  problem?: string;
  disabled?: boolean;
}) => {
  const id = useId();
  const [commenting, setCommenting] = useState(Boolean(answer?.details));
  const value = answer?.value ?? null;
  const details = answer?.details ?? null;
  const set = (v: FormAnswer['value']) => onChange({ value: v, details });

  if (field.type === 'heading') {
    return (
      <h3 className="pt-3 font-display text-lg font-semibold text-ink first:pt-0">{field.label}</h3>
    );
  }
  if (field.type === 'paragraph') {
    return <FormIntro text={field.label} className="rounded-2xl bg-canvas p-4 ring-1 ring-line" />;
  }

  const askDetails =
    field.type === 'yes_no' && field.detailsWhen !== null && value === field.detailsWhen;
  const label = (
    <span className="text-[15px] leading-snug font-semibold text-ink">
      <span className="num mr-1.5 text-ink-faint">{number}.</span>
      {field.label}
      {field.required ? (
        <span className="ml-0.5 text-bad" aria-label="required">
          *
        </span>
      ) : null}
    </span>
  );

  let control: ReactNode;
  switch (field.type) {
    case 'yes_no':
      control = (
        <div className="flex gap-2" role="radiogroup" aria-labelledby={`${id}-q`}>
          {(['yes', 'no'] as const).map((v) => (
            <ChoicePill
              key={v}
              name={id}
              checked={value === v}
              onClick={() => set(v)}
              disabled={disabled}
            >
              {v === 'yes' ? 'Yes' : 'No'}
            </ChoicePill>
          ))}
        </div>
      );
      break;
    case 'single_choice':
      control = (
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-labelledby={`${id}-q`}>
          {field.options.map((o) => (
            <ChoicePill
              key={o}
              name={id}
              checked={value === o}
              onClick={() => set(o)}
              disabled={disabled}
            >
              {o}
            </ChoicePill>
          ))}
        </div>
      );
      break;
    case 'multi_choice': {
      const picked = Array.isArray(value) ? value : [];
      control = (
        <div className="grid gap-2 sm:grid-cols-2" aria-labelledby={`${id}-q`}>
          {field.options.map((o) => (
            <ChoicePill
              key={o}
              multi
              name={id}
              checked={picked.includes(o)}
              disabled={disabled}
              onClick={() =>
                set(picked.includes(o) ? picked.filter((p) => p !== o) : [...picked, o])
              }
            >
              {o}
            </ChoicePill>
          ))}
        </div>
      );
      break;
    }
    case 'checkbox':
      control = (
        <label
          className={clsx(
            'flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition sm:p-5',
            value === true
              ? 'border-brand bg-brand-soft'
              : problem
                ? 'border-bad/70 bg-surface'
                : 'border-line bg-surface',
          )}
        >
          <input
            type="checkbox"
            checked={value === true}
            disabled={disabled}
            onChange={(e) => set(e.target.checked)}
            className="mt-0.5 size-5 shrink-0 accent-[var(--color-brand)]"
          />
          <span className="text-[15px] leading-snug text-ink">
            {field.label}
            {field.required ? <span className="ml-0.5 text-bad">*</span> : null}
          </span>
        </label>
      );
      break;
    case 'long_text':
      control = (
        <textarea
          id={id}
          rows={3}
          disabled={disabled}
          className={clsx(inputClasses, 'min-h-24')}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => set(e.target.value)}
          aria-invalid={problem ? true : undefined}
        />
      );
      break;
    default:
      control = (
        <input
          id={id}
          disabled={disabled}
          type={field.type === 'date' ? 'date' : 'text'}
          inputMode={field.type === 'number' ? 'decimal' : undefined}
          className={inputClasses}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => set(e.target.value)}
          aria-invalid={problem ? true : undefined}
        />
      );
  }

  if (field.type === 'checkbox') {
    // The tick box is its own card; no second frame around it.
    return (
      <div className="flex flex-col gap-2">
        {control}
        {field.help ? <p className="text-sm text-ink-faint">{field.help}</p> : null}
        {problem ? (
          <p role="alert" className="text-sm font-medium text-bad">
            {problem}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={clsx(
        'flex flex-col gap-3 rounded-2xl border bg-surface p-4 transition-colors sm:p-5',
        problem ? 'border-bad/70' : 'border-line',
      )}
    >
      <label id={`${id}-q`} htmlFor={id}>
        {label}
      </label>
      {field.help ? <p className="-mt-1.5 text-sm text-ink-faint">{field.help}</p> : null}
      {control}
      {field.type === 'yes_no' ? (
        askDetails || commenting ? (
          <textarea
            rows={2}
            disabled={disabled}
            placeholder={askDetails ? 'Please give us the details' : 'Add a comment'}
            className={clsx(inputClasses, 'min-h-16 text-[15px]')}
            value={details ?? ''}
            onChange={(e) => onChange({ value, details: e.target.value })}
          />
        ) : disabled ? null : (
          <button
            type="button"
            onClick={() => setCommenting(true)}
            className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-brand-ink hover:underline"
          >
            <MessageSquarePlus className="size-4" /> Add comment
          </button>
        )
      ) : null}
      {problem ? (
        <p role="alert" className="text-sm font-medium text-bad">
          {problem}
        </p>
      ) : null}
    </div>
  );
};

/** Every question of a form, numbered, as the client fills it in. */
export const FormQuestions = ({
  fields,
  answers,
  onChange,
  problems = {},
  disabled,
}: {
  fields: readonly FormField[];
  answers: FormAnswers;
  onChange: (fieldId: string, answer: FormAnswer) => void;
  problems?: Record<string, string>;
  disabled?: boolean;
}) => {
  let n = 0;
  return (
    <div className="flex flex-col gap-3">
      {fields.map((f) => {
        if (!displayOnlyFieldTypes.includes(f.type)) n += 1;
        return (
          <QuestionBlock
            key={f.id}
            field={f}
            number={n}
            answer={answers[f.id]}
            onChange={(a) => onChange(f.id, a)}
            problem={problems[f.id]}
            disabled={disabled}
          />
        );
      })}
    </div>
  );
};

/** Starting answers: name, email and phone filled in from what the business knows. */
export const prefilledAnswers = (
  form: Pick<FormContent, 'fields'>,
  known: { name: string; email: string; phone: string },
): FormAnswers =>
  Object.fromEntries(
    form.fields
      .filter((f) => f.prefill)
      .map((f) => [f.id, { value: f.prefill ? known[f.prefill] : '', details: null }]),
  );

/** The whole form as the client sees it: intro, questions, name and signature. */
export const ClientFormView = ({
  form,
  answers,
  onAnswer,
  problems,
  signerName,
  onSignerName,
  signature,
  onSignature,
  disabled,
}: {
  form: FormContent;
  answers: FormAnswers;
  onAnswer: (fieldId: string, answer: FormAnswer) => void;
  problems?: Record<string, string>;
  signerName: string;
  onSignerName: (name: string) => void;
  signature: string | null;
  onSignature: (png: string | null) => void;
  disabled?: boolean;
}) => {
  const nameId = useId();
  const asks = form.fields.some((f) => !displayOnlyFieldTypes.includes(f.type));
  return (
    <div className="flex flex-col gap-6">
      <FormIntro text={form.intro} />
      {asks ? (
        <section className="flex flex-col gap-3">
          <h3 className="text-xs font-bold tracking-[0.14em] text-ink-faint">QUESTIONS</h3>
          <FormQuestions
            fields={form.fields}
            answers={answers}
            onChange={onAnswer}
            problems={problems}
            disabled={disabled}
          />
        </section>
      ) : null}
      {form.signature || asks ? (
        <section className="flex flex-col gap-3 rounded-2xl bg-canvas p-4 ring-1 ring-line sm:p-5">
          <h3 className="text-xs font-bold tracking-[0.14em] text-ink-faint">
            {form.signature ? 'YOUR SIGNATURE' : 'YOUR NAME'}
          </h3>
          <label htmlFor={nameId} className="text-sm font-semibold text-ink">
            Full name
          </label>
          <input
            id={nameId}
            autoComplete="name"
            disabled={disabled}
            className={inputClasses}
            value={signerName}
            onChange={(e) => onSignerName(e.target.value)}
            aria-invalid={problems?.signerName ? true : undefined}
          />
          {problems?.signerName ? (
            <p role="alert" className="text-sm font-medium text-bad">
              {problems.signerName}
            </p>
          ) : null}
          {form.signature ? (
            <SignaturePad
              value={signature}
              onChange={onSignature}
              disabled={disabled}
              invalid={Boolean(problems?.signature)}
            />
          ) : null}
          {problems?.signature ? (
            <p role="alert" className="text-sm font-medium text-bad">
              {problems.signature}
            </p>
          ) : (
            <p className="text-xs text-ink-faint">
              {form.signature
                ? 'By signing you confirm the answers above are true. We record the time you sign.'
                : 'We record your name and the time you send this.'}
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
};
