import { Global, Module } from '@nestjs/common';
import { SavingsGoalsController } from './savings-goals.controller';
import { SavingsGoalsService } from './savings-goals.service';

@Global()
@Module({ controllers: [SavingsGoalsController], providers: [SavingsGoalsService], exports: [SavingsGoalsService] })
export class SavingsGoalsModule {}
