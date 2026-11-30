import type {
  NotificationOverview,
  NotificationSetupStatus,
  NotificationTestInput,
  NotificationTestResult,
  SmsConfig,
  WhatsappConfig,
  AddPlatformAdminInput,
  AddTenantUserInput,
  AuditEntry,
  AuditQuery,
  BillingOverview,
  CreateTenantInput,
  ImpersonateInput,
  Plan,
  PlanInput,
  PlatformAdmin,
  EmailSuppression,
  PlatformEmailStatus,
  PlatformLoginInput,
  PlatformSession,
  PlatformSettings,
  PlatformStats,
  RecordPaymentInput,
  Role,
  Session,
  SetTenantStatusInput,
  Subscription,
  SubscriptionInput,
  SubscriptionPayment,
  TemporaryPassword,
  TenantDetail,
  TenantListQuery,
  TenantSummary,
  TenantUser,
  Ticket,
  TicketReplyInput,
  TicketStatus,
  TicketSummary,
  UpdateTenantInput,
} from '@platform/contracts';
import { HttpClient, type ClientOptions } from './client';

/** Calls used by the Super Admin Portal. Needs a platform admin session. */
export const createPlatformApi = (options: ClientOptions) => {
  const http = new HttpClient(options);
  const tenant = (id: string) => `/v1/platform/tenants/${id}`;
  return {
    login: (input: PlatformLoginInput) =>
      http.post<PlatformSession>('/v1/platform/auth/login', input),
    stats: () => http.get<PlatformStats>('/v1/platform/stats'),
    growth: () => http.get<{ month: string; n: number }[]>('/v1/platform/growth'),

    tenants: (query: TenantListQuery = {}) =>
      http.get<TenantSummary[]>('/v1/platform/tenants', query),
    tenant: (id: string) => http.get<TenantDetail>(tenant(id)),
    createTenant: (input: CreateTenantInput) =>
      http.post<{ tenant: TenantDetail; temporaryPassword: string | null }>(
        '/v1/platform/tenants',
        input,
      ),
    updateTenant: (id: string, input: UpdateTenantInput) =>
      http.put<TenantDetail>(tenant(id), input),
    deleteTenant: (id: string, confirmSlug: string) =>
      http.delete<null>(tenant(id), { confirm: confirmSlug }),
    setTenantStatus: (id: string, input: SetTenantStatusInput) =>
      http.patch<TenantDetail>(`${tenant(id)}/status`, input),

    subscription: (id: string) => http.get<Subscription | null>(`${tenant(id)}/subscription`),
    setSubscription: (id: string, input: SubscriptionInput) =>
      http.put<Subscription>(`${tenant(id)}/subscription`, input),
    tenantPayments: (id: string) => http.get<SubscriptionPayment[]>(`${tenant(id)}/payments`),
    recordPayment: (
      id: string,
      input: Omit<RecordPaymentInput, 'reference' | 'note'> & Partial<RecordPaymentInput>,
    ) => http.post<Subscription>(`${tenant(id)}/payments`, input),

    /** Messaging the platform team sets up for a business. */
    messagingQueue: () =>
      http.get<
        {
          tenantId: string;
          tenantName: string;
          tenantSlug: string;
          status: NotificationSetupStatus;
          requestedAt: string;
        }[]
      >('/v1/platform/notification-setups'),
    messaging: (id: string) => http.get<NotificationOverview>(`${tenant(id)}/notifications`),
    setMessagingStatus: (id: string, status: NotificationSetupStatus, adminNote: string | null) =>
      http.put<NotificationOverview>(`${tenant(id)}/notifications/status`, { status, adminNote }),
    saveWhatsapp: (id: string, config: Partial<WhatsappConfig>) =>
      http.put<NotificationOverview>(`${tenant(id)}/notifications/whatsapp`, config),
    saveSms: (id: string, config: Partial<SmsConfig>) =>
      http.put<NotificationOverview>(`${tenant(id)}/notifications/sms`, config),
    removeMessaging: (id: string, kind: 'whatsapp' | 'sms') =>
      http.delete<NotificationOverview>(`${tenant(id)}/notifications/${kind}`),
    testMessaging: (id: string, input: NotificationTestInput) =>
      http.post<NotificationTestResult>(`${tenant(id)}/notifications/test`, input),

    tenantUsers: (id: string) => http.get<TenantUser[]>(`${tenant(id)}/users`),
    addTenantUser: (id: string, input: AddTenantUserInput) =>
      http.post<{ temporaryPassword: string | null }>(`${tenant(id)}/users`, input),
    changeRole: (id: string, userId: string, role: Role) =>
      http.patch<TenantUser[]>(`${tenant(id)}/users/${userId}`, { role }),
    removeTenantUser: (id: string, userId: string) =>
      http.delete<null>(`${tenant(id)}/users/${userId}`),
    resetPassword: (id: string, userId: string) =>
      http.post<TemporaryPassword>(`${tenant(id)}/users/${userId}/reset-password`, {}),
    impersonate: (id: string, input: ImpersonateInput) =>
      http.post<Session>(`${tenant(id)}/impersonate`, input),

    plans: () => http.get<Plan[]>('/v1/platform/plans'),
    createPlan: (input: PlanInput) => http.post<Plan>('/v1/platform/plans', input),
    updatePlan: (id: string, input: PlanInput) => http.put<Plan>(`/v1/platform/plans/${id}`, input),
    deletePlan: (id: string) => http.delete<null>(`/v1/platform/plans/${id}`),

    billing: () => http.get<BillingOverview>('/v1/platform/billing'),
    payments: () => http.get<SubscriptionPayment[]>('/v1/platform/billing/payments'),

    settings: () => http.get<PlatformSettings>('/v1/platform/settings'),
    saveSettings: (input: PlatformSettings) =>
      http.put<PlatformSettings>('/v1/platform/settings', input),
    emailStatus: () => http.get<PlatformEmailStatus>('/v1/platform/email'),
    sendTestEmail: (to: string) =>
      http.post<{ ok: boolean; error: string | null }>('/v1/platform/email/test', { to }),
    emailSuppressions: () => http.get<EmailSuppression[]>('/v1/platform/email/suppressions'),
    unblockEmail: (email: string) =>
      http.delete<null>(`/v1/platform/email/suppressions/${encodeURIComponent(email)}`),
    audit: (query: AuditQuery = {}) => http.get<AuditEntry[]>('/v1/platform/audit', query),
    admins: () => http.get<PlatformAdmin[]>('/v1/platform/admins'),
    addAdmin: (input: AddPlatformAdminInput) =>
      http.post<TemporaryPassword>('/v1/platform/admins', input),
    removeAdmin: (id: string) => http.delete<null>(`/v1/platform/admins/${id}`),

    tickets: (query: { status?: TicketStatus; tenantId?: string } = {}) =>
      http.get<TicketSummary[]>('/v1/platform/support', query),
    ticket: (id: string) => http.get<Ticket>(`/v1/platform/support/${id}`),
    replyToTicket: (id: string, input: TicketReplyInput) =>
      http.post<Ticket>(`/v1/platform/support/${id}/reply`, input),
    setTicketStatus: (id: string, status: TicketStatus) =>
      http.patch<Ticket>(`/v1/platform/support/${id}`, { status }),
  };
};
export type PlatformApi = ReturnType<typeof createPlatformApi>;
