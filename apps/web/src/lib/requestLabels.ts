import { t, type MessageKey } from '@/lib/i18n';

/** What the server stores and compares for a request's kind. These values never change; only the label shown on screen is translated. */
export const REQUEST_KINDS = ['Help with this topic', 'A short topic test'];

const KIND_LABEL: Record<string, MessageKey> = { 'Help with this topic': 'request.kind.help', 'A short topic test': 'request.kind.test' };
const STATUS_LABEL: Record<string, MessageKey> = { pending: 'status.pending', approved: 'status.approved', declined: 'status.declined' };

export const kindLabel = (kind: string) => (kind in KIND_LABEL ? t(KIND_LABEL[kind]) : kind);
export const statusLabel = (status: string) => (status in STATUS_LABEL ? t(STATUS_LABEL[status]) : status);
