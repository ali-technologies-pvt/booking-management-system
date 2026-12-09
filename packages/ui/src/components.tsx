import clsx from 'clsx';
import { Eye, EyeOff } from 'lucide-react';
import {
  forwardRef,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

/* -------------------------------------------------------------------------- */
/* Button                                                                     */
/* -------------------------------------------------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'inverse';
type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and blocks clicks while an action runs. */
  loading?: boolean;
  icon?: ReactNode;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-on-brand hover:bg-brand-strong',
  secondary: 'bg-surface text-ink ring-1 ring-inset ring-line hover:ring-ink-faint',
  ghost: 'text-ink-muted hover:bg-surface-muted hover:text-ink',
  danger: 'bg-bad text-white hover:brightness-95',
  /** For buttons that sit on a navy or blue panel. */
  inverse: 'bg-white text-navy hover:bg-sky',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-6 text-[15px] gap-2 rounded-xl',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    icon,
    className,
    children,
    disabled,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      className={clsx(
        'inline-flex items-center justify-center font-semibold whitespace-nowrap select-none',
        'transition-[background-color,box-shadow,color,transform] duration-150 active:scale-[0.97]',
        'disabled:pointer-events-none disabled:opacity-50',
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
});

/** Three bars that fill like booking slots. Used inside buttons and small waits. */
export const Spinner = ({ className }: { className?: string }) => (
  <span aria-hidden className={clsx('inline-flex h-3.5 items-end gap-[2px]', className)}>
    {[0, 1, 2].map((i) => (
      <span
        key={i}
        className="block h-full w-[3px] origin-bottom rounded-full bg-current"
        style={{ animation: `grow-y 700ms ${i * 120}ms ease-in-out infinite alternate` }}
      />
    ))}
  </span>
);

/* -------------------------------------------------------------------------- */
/* Surfaces                                                                   */
/* -------------------------------------------------------------------------- */

export const Card = ({ className, ...rest }: HTMLAttributes<HTMLDivElement>) => (
  <div
    className={clsx('rounded-[var(--radius-card)] border border-line bg-surface', className)}
    {...rest}
  />
);

/** A titled block inside a page: heading on the left, optional action on the right. */
export const Panel = ({
  title,
  subtitle,
  action,
  className,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) => (
  <Card className={clsx('flex flex-col p-5 sm:p-6', className)}>
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[17px] font-semibold text-ink">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-sm text-ink-faint">{subtitle}</p> : null}
      </div>
      {action}
    </div>
    {children}
  </Card>
);

export const PageHeader = ({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) => (
  <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      <h1 className="text-[2rem] leading-[1.05] font-bold text-ink sm:text-[2.5rem]">{title}</h1>
      {subtitle ? <p className="mt-2 max-w-2xl text-[15px] text-ink-muted">{subtitle}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
  </header>
);

export const EmptyState = ({
  icon,
  art,
  title,
  body,
  action,
}: {
  icon?: ReactNode;
  /** A larger illustration; shown instead of the icon. */
  art?: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) => (
  <div className="flex flex-col items-center gap-3 px-6 py-12 text-center animate-fade">
    {art ? (
      <div className="mb-2">{art}</div>
    ) : icon ? (
      <div className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
        {icon}
      </div>
    ) : null}
    <h3 className="text-xl font-semibold text-ink">{title}</h3>
    <p className="max-w-sm text-ink-muted">{body}</p>
    {action}
  </div>
);

export const Skeleton = ({ className }: { className?: string }) => (
  <div aria-hidden className={clsx('sheen rounded-xl bg-surface-muted', className)} />
);

type Tone = 'neutral' | 'brand' | 'good' | 'warn' | 'bad';
const toneClasses: Record<Tone, string> = {
  neutral: 'bg-surface-muted text-ink-muted',
  brand: 'bg-brand-soft text-brand-ink',
  good: 'bg-good-soft text-good',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
};
const dotClasses: Record<Tone, string> = {
  neutral: 'bg-ink-faint',
  brand: 'bg-brand',
  good: 'bg-good',
  warn: 'bg-warn',
  bad: 'bg-bad',
};

export const Badge = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span
    className={clsx(
      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs leading-none font-semibold whitespace-nowrap',
      toneClasses[tone],
    )}
  >
    <span aria-hidden className={clsx('size-1.5 rounded-full', dotClasses[tone])} />
    {children}
  </span>
);

/** Solid palette pairs, picked from the name so a person keeps the same colour everywhere. */
const avatarColours = [
  'bg-brand text-on-brand',
  'bg-accent-soft text-ink',
  'bg-brand-accent text-on-accent',
  'bg-brand-soft text-brand-ink',
];

export const Avatar = ({
  name,
  size = 'md',
  src,
  className,
}: {
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** A full photo URL; initials are shown when there is none. */
  src?: string | null;
  className?: string;
}) => {
  const box = clsx(
    size === 'xs' && 'size-6 text-[10px]',
    size === 'sm' && 'size-8 text-xs',
    size === 'md' && 'size-10 text-sm',
    size === 'lg' && 'size-14 text-lg',
    size === 'xl' && 'size-24 text-3xl',
  );
  if (src) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden
        loading="lazy"
        className={clsx('shrink-0 rounded-full bg-surface-muted object-cover', box, className)}
      />
    );
  }
  const initials = name
    .split(/\s+/)
    .filter((part) => /^[A-Za-z]/.test(part))
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden
      className={clsx(
        'grid shrink-0 place-items-center rounded-full font-display font-semibold',
        avatarColours[hash % avatarColours.length],
        box,
        className,
      )}
    >
      {initials || '•'}
    </span>
  );
};

/** A row of small buttons where one is chosen, like a range picker. */
export const Segmented = <T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) => (
  <div
    role="radiogroup"
    aria-label={label}
    className="inline-flex rounded-xl bg-surface-muted p-1 text-[13px] font-semibold"
  >
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        role="radio"
        aria-checked={option.value === value}
        onClick={() => onChange(option.value)}
        className={clsx(
          'rounded-lg px-3 py-1.5 transition-colors',
          option.value === value
            ? 'bg-surface text-ink shadow-[0_1px_2px_rgb(33_39_123/0.12)]'
            : 'text-ink-faint hover:text-ink',
        )}
      >
        {option.label}
      </button>
    ))}
  </div>
);

/* -------------------------------------------------------------------------- */
/* Forms                                                                      */
/* -------------------------------------------------------------------------- */

const controlClasses =
  'w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-ink placeholder:text-ink-faint ' +
  'transition-[border-color,box-shadow] hover:border-ink-faint/60 focus:border-brand focus:outline-none ' +
  'focus:ring-4 focus:ring-brand/15 aria-[invalid=true]:border-bad';

/** Label, control, hint and error in one accessible block. */
export const Field = ({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: {
    id: string;
    'aria-invalid'?: boolean;
    'aria-describedby'?: string;
  }) => ReactNode;
}) => {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-bad animate-fade">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-sm text-ink-faint">
          {hint}
        </p>
      ) : null}
    </div>
  );
};

/**
 * A text field. Password fields (type="password") get an eye button that shows or hides what
 * was typed, so people can check a password before sending it. The button is a real, labelled
 * toggle (aria-pressed) and keeps focus in the form.
 */
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    if (rest.type === 'password')
      return <PasswordInput ref={ref} className={className} {...rest} />;
    return <input ref={ref} className={clsx(controlClasses, className)} {...rest} />;
  },
);

/** A password or secret field with a show/hide toggle. */
export const PasswordInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { type?: string }
>(function PasswordInput({ className, type: _type, ...rest }, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative w-full">
      <input
        ref={ref}
        type={visible ? 'text' : 'password'}
        className={clsx(controlClasses, 'pr-12', className)}
        autoCapitalize="off"
        spellCheck={false}
        {...rest}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        title={visible ? 'Hide password' : 'Show password'}
        disabled={rest.disabled}
        className="absolute inset-y-0 right-1 my-auto grid size-9 place-items-center rounded-lg text-ink-faint transition hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
      >
        {visible ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
      </button>
    </div>
  );
});

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={clsx(controlClasses, 'min-h-24', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...rest }, ref) {
    return (
      <select
        ref={ref}
        className={clsx(
          controlClasses,
          'appearance-none bg-[length:16px] bg-[right_0.75rem_center] bg-no-repeat pr-10',
          "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%235f83b1' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")]",
          className,
        )}
        {...rest}
      />
    );
  },
);

/** A friendly message box for errors that are not tied to one field. */
export const Notice = ({
  tone = 'bad',
  children,
}: {
  tone?: 'bad' | 'good' | 'warn';
  children: ReactNode;
}) => (
  <div
    role={tone === 'bad' ? 'alert' : 'status'}
    className={clsx(
      'rounded-xl border-l-4 px-4 py-3 text-sm font-medium animate-fade',
      toneClasses[tone],
      tone === 'bad' && 'border-bad',
      tone === 'good' && 'border-good',
      tone === 'warn' && 'border-warn',
    )}
  >
    {children}
  </div>
);
