import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
  SetMetadata,
  UnprocessableEntityException,
  BadRequestException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { Request, Response } from 'express';
import { from, Observable, of } from 'rxjs';
import { catchError, mergeMap, switchMap } from 'rxjs/operators';
import { PrismaService } from '../../prisma/prisma.service';

const IDEMPOTENT_KEY = 'idempotent';
export const IDEMPOTENCY_HEADER = 'idempotency-key';
const KEY_FORMAT = /^[A-Za-z0-9_-]{8,80}$/;
const TTL_HOURS = 24;

/**
 * Marks a create endpoint as safe to retry: when the client sends an `Idempotency-Key` header, the
 * same key with the same body returns the first response instead of creating a second record.
 * Requests without the header behave exactly as before.
 */
export const Idempotent = () => SetMetadata(IDEMPOTENT_KEY, true);

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!this.reflector.getAllAndOverride<boolean>(IDEMPOTENT_KEY, [context.getHandler(), context.getClass()])) return next.handle();
    const req = context.switchToHttp().getRequest<Request & { user?: { id: string } }>();
    const res = context.switchToHttp().getResponse<Response>();
    const key = req.header(IDEMPOTENCY_HEADER);
    if (!key || !req.user) return next.handle();
    if (!KEY_FORMAT.test(key)) throw new BadRequestException('Idempotency-Key must be 8–80 letters, digits, "-" or "_"');

    const userId = req.user.id;
    const requestHash = createHash('sha256').update(`${req.method} ${req.path} ${JSON.stringify(req.body ?? {})}`).digest('hex');

    return from(this.claim(userId, key, req.method, req.path, requestHash)).pipe(
      switchMap((existing) => {
        if (existing) {
          res.status(existing.statusCode);
          res.setHeader('Idempotent-Replayed', 'true');
          return of(existing.response);
        }
        return next.handle().pipe(
          mergeMap((body) =>
            from(
              this.prisma.idempotencyRecord.update({
                where: { userId_key: { userId, key } },
                data: { statusCode: res.statusCode, response: (body ?? null) as Prisma.InputJsonValue },
              }),
            ).pipe(mergeMap(() => of(body))),
          ),
          catchError((error) =>
            // A failed request releases its key so the user can try again.
            from(this.prisma.idempotencyRecord.deleteMany({ where: { userId, key } })).pipe(
              mergeMap(() => {
                throw error;
              }),
            ),
          ),
        );
      }),
    );
  }

  /** Reserves the key, or returns the stored result of an earlier identical request. */
  private async claim(userId: string, key: string, method: string, path: string, requestHash: string) {
    try {
      await this.prisma.idempotencyRecord.create({ data: { userId, key, method, path, requestHash } });
      return null;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
    }
    const existing = await this.prisma.idempotencyRecord.findUnique({ where: { userId_key: { userId, key } } });
    if (!existing) throw new ConflictException('Please try again');
    if (existing.requestHash !== requestHash || existing.method !== method || existing.path !== path) {
      throw new UnprocessableEntityException('This request key was already used for different details. Refresh the form and try again.');
    }
    if (existing.statusCode === null) throw new ConflictException('This is already being saved. Please wait a moment.');
    return { statusCode: existing.statusCode, response: existing.response };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async purgeExpired(): Promise<void> {
    const cutoff = new Date(Date.now() - TTL_HOURS * 3600 * 1000);
    const { count } = await this.prisma.idempotencyRecord.deleteMany({ where: { createdAt: { lt: cutoff } } });
    if (count) this.logger.log(`Removed ${count} expired idempotency records`);
  }
}
