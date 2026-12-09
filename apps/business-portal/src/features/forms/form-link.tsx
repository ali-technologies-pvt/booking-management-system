import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, ClipboardCheck, Copy, Tablet } from 'lucide-react';
import type { FormsSummary } from '@platform/contracts';
import { Button } from '@platform/ui';
import { useSignedIn } from '../../app/session';

/** Forms status for a set of bookings, refreshed now and then. */
export const useFormsStatus = (appointmentIds: string[]) => {
  const { api } = useSignedIn();
  const ids = [...new Set(appointmentIds)].sort();
  return useQuery({
    queryKey: ['forms-status', ids.join(',')],
    queryFn: () => api.formsStatus(ids),
    enabled: ids.length > 0,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
};

/** "Forms 1/2" on a booking: solid green when done, solid red while something is missing. */
export const FormsPill = ({ status }: { status: FormsSummary | undefined }) => {
  if (!status || status.required === 0) return null;
  const done = status.done >= status.required;
  return (
    <span
      title={done ? 'All forms done' : `${status.required - status.done} forms still to fill in`}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
        done ? 'bg-good text-white' : 'bg-bad text-white'
      }`}
    >
      <ClipboardCheck className="size-3" />
      <span className="num">
        {status.done}/{status.required}
      </span>
    </span>
  );
};

/**
 * The client's own forms page for a booking: open it on a clinic tablet for them to fill in, or
 * copy it to send. Every use is in the audit log.
 */
export const FormLinkButtons = ({ appointmentId }: { appointmentId: string }) => {
  const { api } = useSignedIn();
  const [copied, setCopied] = useState(false);
  const link = useMutation({ mutationFn: () => api.formLink(appointmentId) });

  const openOnTablet = async () => {
    const popup = window.open('', '_blank');
    try {
      const { url } = await link.mutateAsync();
      if (popup) popup.location.href = url;
      else window.location.href = url;
    } catch {
      popup?.close();
    }
  };
  const copy = async () => {
    const { url } = await link.mutateAsync();
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <span className="inline-flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="secondary"
        icon={<Tablet className="size-4" />}
        onClick={() => void openOnTablet()}
      >
        Fill in here
      </Button>
      <Button
        size="sm"
        variant="ghost"
        icon={copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        onClick={() => void copy()}
      >
        {copied ? 'Copied' : 'Copy form link'}
      </Button>
    </span>
  );
};
