import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiRequestError } from '@platform/sdk';
import { applyBrand, Button, Card, Field, Input, Notice } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';

/** Colours, logo and tagline used on the booking page and here in the Business Portal. */
export const BrandingCard = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    primaryColor: business.branding.primaryColor,
    accentColor: business.branding.accentColor,
    logoUrl: business.branding.logoUrl ?? '',
    tagline: business.branding.tagline ?? '',
  });
  const save = useMutation({
    mutationFn: () =>
      api.updateBranding({
        primaryColor: form.primaryColor,
        accentColor: form.accentColor,
        logoUrl: form.logoUrl.trim() || null,
        tagline: form.tagline.trim() || null,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['business'] }),
  });
  const error = save.error instanceof ApiRequestError ? save.error : null;

  const preview = (next: typeof form) => {
    setForm(next);
    applyBrand({
      ...business.branding,
      primaryColor: next.primaryColor,
      accentColor: next.accentColor,
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <Card className="p-6">
      <h2 className="font-semibold text-ink">Branding</h2>
      <p className="mb-5 text-sm text-ink-muted">
        Your colours show on your booking page. Changes preview here right away.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {save.isSuccess ? <Notice tone="good">Branding saved.</Notice> : null}
        {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
        <div className="grid grid-cols-2 gap-3">
          {(['primaryColor', 'accentColor'] as const).map((key) => (
            <Field
              key={key}
              label={key === 'primaryColor' ? 'Main colour' : 'Accent colour'}
              error={error?.fieldError(key)}
            >
              {(p) => (
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={`${key === 'primaryColor' ? 'Main' : 'Accent'} colour picker`}
                    value={form[key]}
                    onChange={(e) => preview({ ...form, [key]: e.target.value.toUpperCase() })}
                    className="size-10 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent"
                  />
                  <Input
                    {...p}
                    value={form[key]}
                    onChange={(e) => preview({ ...form, [key]: e.target.value })}
                  />
                </div>
              )}
            </Field>
          ))}
        </div>
        <Field
          label="Logo link"
          hint="A square image works best (https://...)"
          error={error?.fieldError('logoUrl')}
        >
          {(p) => (
            <Input
              {...p}
              type="url"
              value={form.logoUrl}
              onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Tagline"
          hint="One line under your name, e.g. Skin care by doctors"
          error={error?.fieldError('tagline')}
        >
          {(p) => (
            <Input
              {...p}
              maxLength={140}
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
            />
          )}
        </Field>
        <div>
          <Button type="submit" loading={save.isPending}>
            Save branding
          </Button>
        </div>
      </form>
    </Card>
  );
};
