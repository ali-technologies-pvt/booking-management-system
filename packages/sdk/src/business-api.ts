import type {
  CreateFormInput,
  FormLink,
  FormStarter,
  FormsSummary,
  FormSubmission,
  FormSubmissionSummary,
  FormTemplate,
  SaveFormInput,
  Branch,
  BranchInput,
  ServiceBranch,
  AddClinicalNoteInput,
  AddPrescriptionInput,
  ClinicalNote,
  PatientRecord,
  Prescription,
  PrescriptionDesign,
  RecordPhoto,
  UpdatePrescriptionDesignInput,
  Campaign,
  CampaignAudienceCounts,
  CampaignInput,
  CampaignTestInput,
  Insights,
  NotificationOverview,
  NotificationSetupRequestInput,
  MyPlan,
  NewTicketInput,
  Ticket,
  TicketSummary,
  Appointment,
  AppointmentStatus,
  Branding,
  BusinessProfile,
  CustomerAccountsOverview,
  Media,
  Client,
  ClientListItem,
  CreateAppointmentInput,
  IntegrationKind,
  IntegrationStatus,
  LoginInput,
  PublicTenant,
  Role,
  TeamLogin,
  TeamLoginCreated,
  Service,
  ServiceInput,
  Session,
  SignupInput,
  Promotion,
  Report,
  PushConfig,
  PushSubscriptionInput,
  PromotionInput,
  SmsConfig,
  PayfastConfig,
  StripeConfig,
  Staff,
  StaffInput,
  TenantSettings,
  UpdateBrandingInput,
  WhatsappConfig,
  WorkingHours,
} from '@platform/contracts';
import { HttpClient, type ClientOptions } from './client';

export type ServiceDraft = Partial<ServiceInput> &
  Pick<ServiceInput, 'name' | 'durationMin' | 'priceMinor'>;
export type StaffDraft = Partial<StaffInput> & Pick<StaffInput, 'displayName'>;

/** Calls used by the Business Portal. Needs a signed-in staff member. */
/** The signed-in team member's own profile. */
export interface MyProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  photo: string | null;
  role: Role;
  staffId: string | null;
}

export const createBusinessApi = (options: ClientOptions) => {
  const http = new HttpClient(options);
  return {
    signup: (input: SignupInput) => http.post<Session>('/v1/signup', input),
    login: (input: LoginInput) => http.post<Session>('/v1/auth/login', input),
    me: () =>
      http.get<{
        user: MyProfile;
        tenant: { id: string; slug: string; name: string };
      }>('/v1/auth/me'),
    /** Your own name and phone, and your photo (also shown to clients if you see clients). */
    updateMyProfile: (input: { name: string; phone: string | null }) =>
      http.put<MyProfile>('/v1/me/profile', input),
    uploadMyPhoto: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return http.upload<MyProfile>('/v1/me/photo', form);
    },
    removeMyPhoto: () => http.delete<MyProfile>('/v1/me/photo'),
    uploadStaffPhoto: (staffId: string, file: File) => {
      const form = new FormData();
      form.append('file', file);
      return http.upload<{ photo: string }>(`/v1/staff/${staffId}/photo`, form);
    },
    removeStaffPhoto: (staffId: string) =>
      http.delete<{ photo: null }>(`/v1/staff/${staffId}/photo`),

    // Patient records
    searchPatients: (search: string) =>
      http.get<ClientListItem[]>('/v1/records/patients', { search }),
    patientRecord: (clientId: string) =>
      http.get<PatientRecord>(`/v1/records/patients/${clientId}`),
    addClinicalNote: (clientId: string, input: AddClinicalNoteInput) =>
      http.post<ClinicalNote>(`/v1/records/patients/${clientId}/notes`, input),
    addPrescription: (clientId: string, input: AddPrescriptionInput) =>
      http.post<Prescription>(`/v1/records/patients/${clientId}/prescriptions`, input),
    uploadRecordPhoto: (
      clientId: string,
      file: Blob,
      details: { caption: string | null; appointmentId: string | null },
    ) => {
      const form = new FormData();
      form.append('file', file, 'photo.jpg');
      form.append('consent', 'yes');
      if (details.caption) form.append('caption', details.caption);
      if (details.appointmentId) form.append('appointmentId', details.appointmentId);
      return http.upload<RecordPhoto>(`/v1/records/patients/${clientId}/photos`, form);
    },
    recordPhoto: (photoId: string) => http.blob(`/v1/records/photos/${photoId}`),
    removeRecordPhoto: (photoId: string) => http.delete<null>(`/v1/records/photos/${photoId}`),
    prescriptionDesign: () => http.get<PrescriptionDesign>('/v1/records/design'),
    savePrescriptionDesign: (input: UpdatePrescriptionDesignInput) =>
      http.put<PrescriptionDesign>('/v1/records/design', input),
    uploadLetterhead: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return http.upload<PrescriptionDesign>('/v1/records/design/letterhead', form);
    },
    removeLetterhead: () => http.delete<PrescriptionDesign>('/v1/records/design/letterhead'),
    letterhead: () => http.blob('/v1/records/design/letterhead'),

    // Client forms: consent, medical, preparation, aftercare
    forms: () => http.get<FormTemplate[]>('/v1/forms'),
    formStarters: () => http.get<FormStarter[]>('/v1/forms/starters'),
    createForm: (input: CreateFormInput) => http.post<FormTemplate>('/v1/forms', input),
    saveForm: (id: string, input: SaveFormInput) =>
      http.put<FormTemplate>(`/v1/forms/${id}`, input),
    removeForm: (id: string) => http.delete<{ removed: boolean }>(`/v1/forms/${id}`),
    formsStatus: (appointmentIds: string[]) =>
      http.get<Record<string, FormsSummary>>('/v1/forms/status', {
        ids: appointmentIds.join(','),
      }),
    formLink: (appointmentId: string) => http.post<FormLink>(`/v1/forms/link/${appointmentId}`, {}),
    patientForms: (clientId: string) =>
      http.get<FormSubmissionSummary[]>(`/v1/records/patients/${clientId}/forms`),
    formSubmission: (id: string) => http.get<FormSubmission>(`/v1/records/forms/${id}`),
    formExported: (id: string) => http.post<null>(`/v1/records/forms/${id}/exported`, {}),
    voidFormSubmission: (id: string, reason: string) =>
      http.post<FormSubmission>(`/v1/records/forms/${id}/void`, { reason }),

    settings: () =>
      http.get<{
        profile: PublicTenant;
        branding: Branding;
        booking: TenantSettings;
        business: BusinessProfile;
      }>('/v1/settings'),
    updateProfile: (input: BusinessProfile) =>
      http.put<BusinessProfile>('/v1/settings/profile', input),
    /** Photos for a service, or the business gallery when serviceId is null (first = cover). */
    media: (serviceId: string | null) =>
      http.get<Media[]>('/v1/settings/media', { serviceId: serviceId ?? undefined }),
    uploadMedia: (file: File, serviceId: string | null, alt?: string) => {
      const form = new FormData();
      form.append('file', file);
      if (serviceId) form.append('serviceId', serviceId);
      if (alt) form.append('alt', alt);
      return http.upload<Media[]>('/v1/settings/media', form);
    },
    orderMedia: (serviceId: string | null, ids: string[]) =>
      http.put<Media[]>('/v1/settings/media/order', { serviceId, ids }),
    deleteMedia: (id: string) => http.delete<undefined>(`/v1/settings/media/${id}`),
    updateBranding: (input: UpdateBrandingInput) =>
      http.patch<Branding>('/v1/settings/branding', input),
    updateBookingRules: (input: Partial<TenantSettings>) =>
      http.put<TenantSettings>('/v1/settings/booking', input),
    insights: () => http.get<Insights>('/v1/insights'),
    campaigns: () => http.get<Campaign[]>('/v1/campaigns'),
    campaignAudience: () => http.get<CampaignAudienceCounts>('/v1/campaigns/audience'),
    sendCampaign: (input: CampaignInput) => http.post<Campaign>('/v1/campaigns', input),
    testCampaign: (input: CampaignTestInput) =>
      http.post<{ ok: true }>('/v1/campaigns/test', input),
    notificationSetup: () => http.get<NotificationOverview>('/v1/settings/notification-setup'),
    requestNotificationSetup: (input: NotificationSetupRequestInput) =>
      http.post<NotificationOverview>('/v1/settings/notification-setup/request', input),
    integrations: () => http.get<IntegrationStatus[]>('/v1/settings/integrations'),
    connectWhatsapp: (config: Partial<WhatsappConfig>) =>
      http.put<IntegrationStatus>('/v1/settings/integrations/whatsapp', config),
    connectSms: (config: SmsConfig) =>
      http.put<IntegrationStatus>('/v1/settings/integrations/sms', config),
    connectStripe: (config: StripeConfig) =>
      http.put<IntegrationStatus>('/v1/settings/integrations/stripe', config),
    connectPayfast: (config: PayfastConfig) =>
      http.put<IntegrationStatus>('/v1/settings/integrations/payfast', config),
    disconnect: (kind: IntegrationKind) =>
      http.delete<undefined>(`/v1/settings/integrations/${kind}`),

    pushConfig: () => http.get<PushConfig>('/v1/push/config'),
    pushSubscribe: (input: PushSubscriptionInput) =>
      http.post<undefined>('/v1/push/subscribe', input),
    pushUnsubscribe: (endpoint: string) =>
      http.post<undefined>('/v1/push/unsubscribe', { endpoint }),

    report: (from: string, to: string) => http.get<Report>('/v1/reports', { from, to }),

    promotions: () => http.get<Promotion[]>('/v1/promotions'),
    createPromotion: (input: PromotionInput) => http.post<Promotion>('/v1/promotions', input),
    updatePromotion: (id: string, input: PromotionInput) =>
      http.put<Promotion>(`/v1/promotions/${id}`, input),
    deletePromotion: (id: string) => http.delete<undefined>(`/v1/promotions/${id}`),

    branches: () => http.get<Branch[]>('/v1/branches'),
    createBranch: (input: BranchInput) => http.post<Branch>('/v1/branches', input),
    updateBranch: (id: string, input: BranchInput) => http.put<Branch>(`/v1/branches/${id}`, input),
    makeMainBranch: (id: string) => http.post<Branch[]>(`/v1/branches/${id}/default`, {}),
    deleteBranch: (id: string) => http.delete<undefined>(`/v1/branches/${id}`),
    serviceBranches: (serviceId: string) =>
      http.get<ServiceBranch[]>(`/v1/services/${serviceId}/branches`),
    setServiceBranches: (serviceId: string, branches: ServiceBranch[]) =>
      http.put<ServiceBranch[]>(`/v1/services/${serviceId}/branches`, { branches }),

    services: () => http.get<Service[]>('/v1/services'),
    createService: (input: ServiceDraft) => http.post<Service>('/v1/services', input),
    updateService: (id: string, input: ServiceDraft) =>
      http.put<Service>(`/v1/services/${id}`, input),

    /** The team at the picked branch, or with `everyBranch` the whole team this person may see. */
    staff: (everyBranch = false) =>
      http.get<Staff[]>('/v1/staff', everyBranch ? { scope: 'all' } : undefined),
    createStaff: (input: StaffDraft) => http.post<Staff>('/v1/staff', input),
    updateStaff: (id: string, input: StaffDraft) => http.put<Staff>(`/v1/staff/${id}`, input),
    setHours: (id: string, hours: WorkingHours[]) =>
      http.put<Staff>(`/v1/staff/${id}/hours`, { hours }),
    addTimeOff: (id: string, input: { startsAt: string; endsAt: string; reason: string | null }) =>
      http.post<{ id: string }>(`/v1/staff/${id}/time-off`, input),

    appointments: (from: string, to: string, staffId?: string) =>
      http.get<Appointment[]>('/v1/appointments', { from, to, staffId }),
    createAppointment: (
      input: Omit<CreateAppointmentInput, 'notes' | 'allowOutsideHours'> &
        Partial<CreateAppointmentInput>,
    ) => http.post<Appointment>('/v1/appointments', input),
    setStatus: (id: string, status: AppointmentStatus) =>
      http.patch<Appointment>(`/v1/appointments/${id}/status`, { status }),

    teamLogins: () => http.get<TeamLogin[]>('/v1/team'),
    addTeamLogin: (input: {
      name: string;
      email: string;
      role: Role;
      staffId: string | null;
      branchIds?: string[] | null;
    }) => http.post<TeamLoginCreated>('/v1/team', input),
    updateTeamLogin: (
      userId: string,
      input: { role?: Role; staffId?: string | null; branchIds?: string[] | null },
    ) => http.patch<TeamLogin>(`/v1/team/${userId}`, input),
    removeTeamLogin: (userId: string) => http.delete<undefined>(`/v1/team/${userId}`),
    resetTeamPassword: (userId: string) =>
      http.post<{ temporaryPassword: string }>(`/v1/team/${userId}/reset-password`, {}),
    changePassword: (currentPassword: string, newPassword: string) =>
      http.put<undefined>('/v1/me/password', { currentPassword, newPassword }),
    customerAccounts: () => http.get<CustomerAccountsOverview>('/v1/customer-accounts'),
    clients: (search?: string) => http.get<ClientListItem[]>('/v1/clients', { search }),
    client: (id: string) => http.get<Client & { appointments: Appointment[] }>(`/v1/clients/${id}`),

    myPlan: () => http.get<MyPlan>('/v1/account/plan'),
    tickets: () => http.get<TicketSummary[]>('/v1/support/tickets'),
    ticket: (id: string) => http.get<Ticket>(`/v1/support/tickets/${id}`),
    openTicket: (input: Omit<NewTicketInput, 'priority'> & Partial<NewTicketInput>) =>
      http.post<Ticket>('/v1/support/tickets', input),
    replyToTicket: (id: string, body: string) =>
      http.post<Ticket>(`/v1/support/tickets/${id}/reply`, { body }),

    liveUrl: (token: string) => http.socketUrl('/v1/realtime/dashboard', { token }),
  };
};
export type BusinessApi = ReturnType<typeof createBusinessApi>;
