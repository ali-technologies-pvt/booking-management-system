import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Prescription, PrescriptionDesign } from '@platform/contracts';
import { formatDay, formatShortDate } from '@platform/sdk';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { buildPrescriptionPdf, openPdf } from './prescription-pdf';

export const useDesign = () => {
  const { api } = useSignedIn();
  return useQuery({ queryKey: ['rx-design'], queryFn: api.prescriptionDesign, staleTime: 60_000 });
};

/**
 * Prints a prescription on the clinic's design. The new tab opens straight away (inside the
 * click, so pop-up blockers allow it) and the PDF loads into it a moment later.
 */
export const usePrintPrescription = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();

  return async (
    patient: { name: string; phone: string },
    prescription: Prescription,
    options: { design?: PrescriptionDesign; popup?: Window | null } = {},
  ) => {
    const popup = options.popup === undefined ? window.open('', '_blank') : options.popup;
    popup?.document.write(
      '<title>Preparing prescription</title><p style="font:16px system-ui;padding:24px">Preparing the prescription...</p>',
    );
    try {
      const [design, settings] = await Promise.all([
        options.design ??
          queryClient.fetchQuery({ queryKey: ['rx-design'], queryFn: api.prescriptionDesign }),
        queryClient.fetchQuery({
          queryKey: ['settings'],
          queryFn: api.settings,
          staleTime: 60_000,
        }),
      ]);
      const letterhead = design.letterhead
        ? { bytes: await (await api.letterhead()).arrayBuffer(), type: design.letterhead.type }
        : null;
      const bytes = await buildPrescriptionPdf({
        clinic: {
          name: business.name,
          address: settings.business.address,
          phone: settings.business.phone,
          email: settings.business.email,
        },
        brandColor: business.branding.primaryColor,
        patient,
        prescription,
        dateLabel: formatDay(prescription.createdAt, business.timezone, business.country),
        followUpLabel: prescription.followUpOn
          ? formatShortDate(prescription.followUpOn, business.country)
          : null,
        design,
        letterhead,
      });
      openPdf(bytes, popup);
    } catch (error) {
      popup?.close();
      throw error;
    }
  };
};
