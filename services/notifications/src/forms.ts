import { and, eq, inArray } from 'drizzle-orm';
import {
  coveringSubmission,
  formAppliesTo,
  formContentSchema,
  formNeedsAnswer,
} from '@platform/contracts';
import {
  appointments,
  formSubmissions,
  formTemplates,
  formVersions,
  type Database,
} from '@platform/db';

/**
 * How many forms (consent, medical history...) the client still has to fill in for a visit, so
 * the confirmation and reminder can carry the link. Same rules as the API; reads no answers.
 */
export const formsDue = async (
  db: Database,
  tenantId: string,
  appointmentId: string,
): Promise<number> => {
  const visit = await db
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      serviceId: appointments.serviceId,
      branchId: appointments.branchId,
      clientId: appointments.clientId,
    })
    .from(appointments)
    .where(and(eq(appointments.tenantId, tenantId), eq(appointments.id, appointmentId)))
    .get();
  if (!visit) return 0;
  const forms = (
    await db
      .select({ template: formTemplates, content: formVersions.content })
      .from(formTemplates)
      .innerJoin(formVersions, eq(formVersions.id, formTemplates.currentVersionId))
      .where(and(eq(formTemplates.tenantId, tenantId), eq(formTemplates.active, true)))
      .all()
  ).flatMap(({ template, content }) => {
    const parsed = formContentSchema.safeParse(content);
    if (!parsed.success) return [];
    return [
      {
        id: template.id,
        kind: parsed.data.kind,
        fields: parsed.data.fields,
        signature: parsed.data.signature,
        active: template.active,
        audience: {
          serviceIds: template.serviceIds ?? null,
          branchIds: template.branchIds ?? null,
        },
        validForDays: template.validForDays,
        minVersion: template.minVersion,
      },
    ];
  });
  const needed = forms.filter((f) => formAppliesTo(f, visit) && formNeedsAnswer(f));
  if (needed.length === 0) return 0;
  const past = (
    await db
      .select({
        templateId: formSubmissions.templateId,
        version: formSubmissions.version,
        submittedAt: formSubmissions.submittedAt,
        appointmentId: formSubmissions.appointmentId,
        visitStartsAt: appointments.startsAt,
        voidedAt: formSubmissions.voidedAt,
      })
      .from(formSubmissions)
      .leftJoin(appointments, eq(appointments.id, formSubmissions.appointmentId))
      .where(
        and(
          eq(formSubmissions.tenantId, tenantId),
          eq(formSubmissions.clientId, visit.clientId),
          inArray(
            formSubmissions.templateId,
            needed.map((f) => f.id),
          ),
        ),
      )
      .all()
  ).map((r) => ({ ...r, visitStartsAt: r.visitStartsAt ?? null, voided: r.voidedAt !== null }));
  return needed.filter((f) => !coveringSubmission(f, visit, past)).length;
};
