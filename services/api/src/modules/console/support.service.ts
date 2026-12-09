import { and, asc, desc, eq, inArray, type SQL } from 'drizzle-orm';
import type { NewTicketInput, Ticket, TicketStatus, TicketSummary } from '@platform/contracts';
import { supportMessages, supportTickets, tenants, type Database } from '@platform/db';
import { notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';

/**
 * Support tickets between a business and the platform team. Status follows the conversation:
 * a business message opens the ticket, a platform reply sets it to "waiting" on the business.
 */

const iso = (ms: number) => new Date(ms).toISOString();

export const listTickets = async (
  db: Database,
  filter: { tenantId?: string; status?: TicketStatus },
): Promise<TicketSummary[]> => {
  const filters: SQL[] = [];
  if (filter.tenantId) filters.push(eq(supportTickets.tenantId, filter.tenantId));
  if (filter.status) filters.push(eq(supportTickets.status, filter.status));
  const rows = await db
    .select({ ticket: supportTickets, tenantName: tenants.name })
    .from(supportTickets)
    .innerJoin(tenants, eq(tenants.id, supportTickets.tenantId))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(supportTickets.updatedAt))
    .limit(200)
    .all();
  if (rows.length === 0) return [];

  const messages = await db
    .select({
      ticketId: supportMessages.ticketId,
      author: supportMessages.author,
      body: supportMessages.body,
      createdAt: supportMessages.createdAt,
    })
    .from(supportMessages)
    .where(
      inArray(
        supportMessages.ticketId,
        rows.map((r) => r.ticket.id),
      ),
    )
    .orderBy(desc(supportMessages.createdAt), desc(supportMessages.id))
    .all();

  return rows.map(({ ticket, tenantName }) => {
    const last = messages.find((m) => m.ticketId === ticket.id);
    return {
      id: ticket.id,
      tenantId: ticket.tenantId,
      tenantName,
      subject: ticket.subject,
      status: ticket.status,
      priority: ticket.priority,
      createdByName: ticket.createdByName,
      createdAt: iso(ticket.createdAt),
      updatedAt: iso(ticket.updatedAt),
      lastMessage: last?.body.slice(0, 160) ?? '',
      lastAuthor: last?.author ?? 'business',
    };
  });
};

export const loadTicket = async (db: Database, id: string, tenantId?: string): Promise<Ticket> => {
  const [summary] = (await listTickets(db, { tenantId })).filter((t) => t.id === id);
  if (!summary) throw notFound('Ticket');
  const messages = await db
    .select()
    .from(supportMessages)
    .where(eq(supportMessages.ticketId, id))
    .orderBy(asc(supportMessages.createdAt), asc(supportMessages.id))
    .all();
  return {
    ...summary,
    messages: messages.map((m) => ({
      id: m.id,
      author: m.author,
      authorName: m.authorName,
      body: m.body,
      createdAt: iso(m.createdAt),
    })),
  };
};

export const openTicket = async (
  db: Database,
  tenantId: string,
  authorName: string,
  input: NewTicketInput,
) => {
  const id = newId();
  const now = Date.now();
  await db.batch([
    db.insert(supportTickets).values({
      id,
      tenantId,
      subject: input.subject,
      priority: input.priority,
      createdByName: authorName,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(supportMessages).values({
      id: newId(),
      ticketId: id,
      author: 'business',
      authorName,
      body: input.body,
      createdAt: now,
    }),
  ]);
  return loadTicket(db, id, tenantId);
};

export const replyToTicket = async (
  db: Database,
  ticketId: string,
  from: { author: 'business' | 'platform'; name: string; tenantId?: string },
  body: string,
  status?: TicketStatus,
) => {
  const ticket = await db
    .select({ id: supportTickets.id, tenantId: supportTickets.tenantId })
    .from(supportTickets)
    .where(eq(supportTickets.id, ticketId))
    .get();
  if (!ticket || (from.tenantId && ticket.tenantId !== from.tenantId)) throw notFound('Ticket');
  const now = Date.now();
  const nextStatus: TicketStatus = from.author === 'platform' ? (status ?? 'waiting') : 'open';
  await db.batch([
    db.insert(supportMessages).values({
      id: newId(),
      ticketId,
      author: from.author,
      authorName: from.name,
      body,
      createdAt: now,
    }),
    db
      .update(supportTickets)
      .set({ status: nextStatus, updatedAt: now })
      .where(eq(supportTickets.id, ticketId)),
  ]);
  return loadTicket(db, ticketId, from.tenantId);
};

export const setTicketStatus = async (db: Database, ticketId: string, status: TicketStatus) => {
  await db
    .update(supportTickets)
    .set({ status, updatedAt: Date.now() })
    .where(eq(supportTickets.id, ticketId));
  return loadTicket(db, ticketId);
};
