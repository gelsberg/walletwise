import type { Request } from 'express';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  sessionId: string;
  csrfToken: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function paginated<T>(items: T[], total: number, page: number, pageSize: number): Paginated<T> {
  return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}
