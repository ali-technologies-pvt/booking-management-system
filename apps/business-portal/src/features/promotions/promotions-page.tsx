import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { promotionProblem, type Promotion } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { Badge, Button, Card, Dialog, EmptyState, PageHeader, Skeleton } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { PromotionForm } from './promotion-form';

type Editing = { mode: 'new' } | { mode: 'edit'; promotion: Promotion } | null;

/** Promo codes clients can type when they book online. */
export const PromotionsPage = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing>(null);
  const [nowMs] = useState(() => Date.now());
  const promotions = useQuery({ queryKey: ['promotions'], queryFn: () => api.promotions() });
  const remove = useMutation({
    mutationFn: (id: string) => api.deletePromotion(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['promotions'] }),
  });

  const statusOf = (promo: Promotion) => {
    const problem = promotionProblem(promo, nowMs);
    if (!problem) return <Badge tone="good">Live</Badge>;
    if (problem === 'inactive') return <Badge>Off</Badge>;
    if (problem === 'not started') return <Badge tone="brand">Scheduled</Badge>;
    return <Badge tone="warn">{problem === 'expired' ? 'Ended' : 'Used up'}</Badge>;
  };

  return (
    <>
      <PageHeader
        title="Promo codes"
        subtitle="Give clients a discount when they book online."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => setEditing({ mode: 'new' })}>
            Add code
          </Button>
        }
      />
      {promotions.isPending ? (
        <Skeleton className="h-40" />
      ) : (promotions.data ?? []).length === 0 ? (
        <Card>
          <EmptyState
            icon={<Tag />}
            title="No promo codes yet"
            body="Create a code like WELCOME10 and share it with your clients."
            action={
              <Button onClick={() => setEditing({ mode: 'new' })}>Add your first code</Button>
            }
          />
        </Card>
      ) : (
        <Card className="divide-y divide-line overflow-hidden">
          {(promotions.data ?? []).map((promo) => (
            <div key={promo.id} className="flex items-center gap-3 px-5 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold tracking-wide text-ink">{promo.code}</span>
                  {statusOf(promo)}
                </div>
                <p className="text-sm text-ink-muted">
                  {promo.discountType === 'percent'
                    ? `${promo.value}% off`
                    : `${formatMoney(promo.value, business.currency)} off`}
                  {' · '}used {promo.usedCount}
                  {promo.maxUses ? ` of ${promo.maxUses}` : ''}
                  {promo.endsAt ? ` · until ${promo.endsAt.slice(0, 10)}` : ''}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Edit ${promo.code}`}
                icon={<Pencil className="size-3.5" />}
                onClick={() => setEditing({ mode: 'edit', promotion: promo })}
              />
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Delete ${promo.code}`}
                icon={<Trash2 className="size-3.5" />}
                loading={remove.isPending && remove.variables === promo.id}
                onClick={() => remove.mutate(promo.id)}
              />
            </div>
          ))}
        </Card>
      )}
      <Dialog
        open={editing !== null}
        title={editing?.mode === 'edit' ? 'Edit promo code' : 'New promo code'}
        onClose={() => setEditing(null)}
      >
        {editing ? (
          <PromotionForm
            key={editing.mode === 'edit' ? editing.promotion.id : 'new'}
            promotion={editing.mode === 'edit' ? editing.promotion : undefined}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Dialog>
    </>
  );
};
