import { ulid } from 'ulid';

/** New sortable unique id. Ids created later sort after earlier ones. */
export const newId = (): string => ulid();
