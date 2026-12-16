import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { IdempotencyInterceptor } from './common/idempotency/idempotency';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditModule } from './audit/audit.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { CsrfGuard } from './common/guards/csrf.guard';
import { OriginCheckMiddleware } from './common/guards/origin.middleware';
import { SessionAuthGuard } from './common/guards/session-auth.guard';
import { AppConfig } from './config/app-config.service';
import { AppConfigModule } from './config/config.module';
import { MailModule } from './mail/mail.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AssistantModule } from './modules/assistant/assistant.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SimulatorModule } from './modules/simulator/simulator.module';
import { AuthModule } from './modules/auth/auth.module';
import { BudgetModule } from './modules/budget/budget.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { CommitmentsModule } from './modules/commitments/commitments.module';
import { DemoModule } from './modules/demo/demo.module';
import { FeedbackModule } from './modules/feedback/feedback.module';
import { GeoModule } from './modules/geo/geo.module';
import { HealthController } from './modules/health/health.controller';
import { InvestmentsModule } from './modules/investments/investments.module';
import { NetWorthModule } from './modules/net-worth/net-worth.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PortfolioModule } from './modules/portfolio/portfolio.module';
import { TransactionsModule } from './modules/transactions/transactions.module';
import { ProfilesModule } from './modules/profiles/profiles.module';
import { SalaryModule } from './modules/salary/salary.module';
import { SavingsGoalsModule } from './modules/savings-goals/savings-goals.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './prisma/prisma.module';

/** Routes subject to the stricter brute-force limit. */
const AUTH_LIMITED_HANDLERS = new Set(['login', 'register', 'forgotPassword', 'resetPassword', 'verifyEmail', 'startDemo', 'googleStart', 'googleCallback']);

@Module({
  imports: [
    AppConfigModule,
    ThrottlerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        throttlers: [
          {
            name: 'default',
            ttl: config.get('RATE_LIMIT_TTL_SECONDS') * 1000,
            limit: config.get('RATE_LIMIT_MAX'),
          },
          {
            name: 'auth',
            ttl: 60_000,
            limit: config.get('AUTH_RATE_LIMIT_MAX'),
            skipIf: (ctx) =>
              ctx.getClass().name !== 'AuthController' || !AUTH_LIMITED_HANDLERS.has(ctx.getHandler().name),
          },
        ],
      }),
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuditModule,
    MailModule,
    AuthModule,
    UsersModule,
    ProfilesModule,
    GeoModule,
    CategoriesModule,
    SalaryModule,
    CommitmentsModule,
    SavingsGoalsModule,
    InvestmentsModule,
    NetWorthModule,
    BudgetModule,
    PortfolioModule,
    NotificationsModule,
    TransactionsModule,
    AnalyticsModule,
    SimulatorModule,
    AssistantModule,
    ReportsModule,
    DemoModule,
    FeedbackModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: SessionAuthGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(OriginCheckMiddleware).forRoutes('*path');
  }
}
