import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Plus, X } from 'lucide-react';
import type { BusinessProfile } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import { Button, Card, Field, Input, Notice, PageHeader, Skeleton, Textarea } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { PhotoManager } from '../../components/photo-manager';
import { bookingLink } from '../../lib/config';

type TextKey = Exclude<keyof BusinessProfile, 'highlights'>;

const contactFields: { key: TextKey; label: string; placeholder: string; hint?: string }[] = [
  { key: 'phone', label: 'Phone', placeholder: '+92 300 1234567' },
  { key: 'whatsapp', label: 'WhatsApp', placeholder: '+92 300 1234567' },
  { key: 'email', label: 'Email', placeholder: 'hello@yourclinic.com' },
  { key: 'instagram', label: 'Instagram', placeholder: '@yourclinic' },
  { key: 'website', label: 'Website', placeholder: 'https://yourclinic.com' },
  {
    key: 'mapUrl',
    label: 'Google Maps link',
    placeholder: 'https://maps.app.goo.gl/...',
    hint: 'Open your business on Google Maps, tap Share and paste the link.',
  },
];

/** The public face of the business: story, contact details, highlights and gallery. */
export const ProfilePage = () => {
  const { api } = useSignedIn();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.settings() });
  const business = useBusiness();

  return (
    <>
      <PageHeader
        title="Business profile"
        subtitle="What clients see on your booking page before they choose a service."
        actions={
          <a href={bookingLink(business.slug)} target="_blank" rel="noreferrer">
            <Button variant="secondary" icon={<ExternalLink className="size-4" />}>
              View my page
            </Button>
          </a>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        {settings.data ? (
          <ProfileForm initial={settings.data.business} />
        ) : (
          <Skeleton className="h-[520px]" />
        )}
        <div className="flex flex-col gap-4">
          <Card className="p-6">
            <h2 className="font-semibold text-ink">Gallery</h2>
            <p className="mb-4 text-sm text-ink-muted">
              Your space, results and team. The first photo is the large cover at the top.
            </p>
            <PhotoManager serviceId={null} max={16} />
          </Card>
        </div>
      </div>
    </>
  );
};

const ProfileForm = ({ initial }: { initial: BusinessProfile }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(
    () =>
      ({
        ...Object.fromEntries(
          Object.entries(initial)
            .filter(([k]) => k !== 'highlights')
            .map(([k, v]) => [k, (v as string | null) ?? '']),
        ),
      }) as Record<TextKey, string>,
  );
  const [highlights, setHighlights] = useState(initial.highlights);
  const [draft, setDraft] = useState('');

  const save = useMutation({
    mutationFn: () => {
      const clean = Object.fromEntries(
        Object.entries(form).map(([k, v]) => [k, v.trim() || null]),
      ) as Record<TextKey, string | null>;
      return api.updateProfile({ ...clean, highlights });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings'] }),
  });
  const error = save.error instanceof ApiRequestError ? save.error : null;

  const addHighlight = () => {
    const text = draft.trim();
    if (!text || highlights.length >= 6 || highlights.includes(text)) return;
    setHighlights([...highlights, text.slice(0, 40)]);
    setDraft('');
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  const text = (key: TextKey) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });

  return (
    <Card className="p-6">
      <form onSubmit={submit} className="flex flex-col gap-4">
        {save.isSuccess ? (
          <Notice tone="good">Profile saved. It is live on your page.</Notice>
        ) : null}
        {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
        <Field
          label="Headline"
          hint="One line that says what you do best"
          error={error?.fieldError('headline')}
        >
          {(p) => (
            <Input
              {...p}
              maxLength={120}
              placeholder="Doctor-led skin and aesthetics clinic"
              {...text('headline')}
            />
          )}
        </Field>
        <Field
          label="About"
          hint="Your story, approach and qualifications"
          error={error?.fieldError('about')}
        >
          {(p) => <Textarea {...p} rows={6} maxLength={2000} {...text('about')} />}
        </Field>
        <Field label="Address" error={error?.fieldError('address')}>
          {(p) => <Input {...p} placeholder="Street, area, city" {...text('address')} />}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          {contactFields.map((f) => (
            <Field key={f.key} label={f.label} hint={f.hint} error={error?.fieldError(f.key)}>
              {(p) => <Input {...p} placeholder={f.placeholder} {...text(f.key)} />}
            </Field>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-ink">Highlights</p>
          <p className="-mt-1 text-xs text-ink-muted">
            Up to 6 short trust points, e.g. Doctor-led, 10 years experience, Free consultation.
          </p>
          <div className="flex flex-wrap gap-2">
            {highlights.map((h) => (
              <span
                key={h}
                className="flex items-center gap-1 rounded-full bg-brand-soft py-1 pl-3 pr-1 text-sm font-medium text-brand-ink"
              >
                {h}
                <button
                  type="button"
                  aria-label={`Remove ${h}`}
                  onClick={() => setHighlights(highlights.filter((x) => x !== h))}
                  className="grid size-6 place-items-center rounded-full hover:bg-brand/15"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
          </div>
          {highlights.length < 6 ? (
            <div className="flex gap-2">
              <Input
                aria-label="New highlight"
                placeholder="Add a highlight"
                maxLength={40}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addHighlight();
                  }
                }}
              />
              <Button
                type="button"
                variant="secondary"
                icon={<Plus className="size-4" />}
                onClick={addHighlight}
              >
                Add
              </Button>
            </div>
          ) : null}
        </div>
        <Button type="submit" size="lg" loading={save.isPending}>
          Save profile
        </Button>
      </form>
    </Card>
  );
};
