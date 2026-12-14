import { NotFoundException } from '@nestjs/common';

/**
 * Throw a 404 (not 403) when a record is missing OR belongs to someone else, so that
 * the existence of other users' records is never revealed.
 */
export function assertFound<T>(record: T | null | undefined, entity = 'Record'): T {
  if (!record) throw new NotFoundException(`${entity} not found`);
  return record;
}
