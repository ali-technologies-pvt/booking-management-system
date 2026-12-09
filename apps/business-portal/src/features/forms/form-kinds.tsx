import clsx from 'clsx';
import { ClipboardList, FileSignature, HeartPulse, Sparkles, type LucideIcon } from 'lucide-react';
import type { FormKind } from '@platform/contracts';

/** Each kind of form has its own solid colour and icon, used the same way everywhere. */
export const kindStyle: Record<
  FormKind,
  { icon: LucideIcon; chip: string; label: string; hint: string }
> = {
  consent: {
    icon: FileSignature,
    chip: 'bg-brand text-on-brand',
    label: 'Consent',
    hint: 'Risks, agreement and signature before treatment',
  },
  medical: {
    icon: HeartPulse,
    chip: 'bg-brand-accent text-on-accent',
    label: 'Medical',
    hint: 'Health history, medicines, allergies, GP',
  },
  preparation: {
    icon: ClipboardList,
    chip: 'bg-accent-soft text-ink',
    label: 'Preparation',
    hint: 'What to do before the visit',
  },
  aftercare: {
    icon: Sparkles,
    chip: 'bg-brand-soft text-brand-ink',
    label: 'Aftercare',
    hint: 'Advice to read after the visit',
  },
};

export const KindChip = ({ kind, size = 'md' }: { kind: FormKind; size?: 'sm' | 'md' | 'lg' }) => {
  const { icon: Icon, chip } = kindStyle[kind];
  return (
    <span
      aria-hidden
      className={clsx(
        'grid shrink-0 place-items-center',
        chip,
        size === 'sm' && 'size-8 rounded-lg',
        size === 'md' && 'size-11 rounded-xl',
        size === 'lg' && 'size-14 rounded-2xl',
      )}
    >
      <Icon className={size === 'sm' ? 'size-4' : size === 'md' ? 'size-5' : 'size-6'} />
    </span>
  );
};
