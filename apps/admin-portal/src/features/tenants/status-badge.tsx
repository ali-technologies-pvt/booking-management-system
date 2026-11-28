import type { TenantStatus } from '@platform/contracts';
import { Badge } from '@platform/ui';

export const StatusBadge = ({ status }: { status: TenantStatus }) =>
  status === 'active' ? <Badge tone="good">Active</Badge> : <Badge tone="bad">Suspended</Badge>;
