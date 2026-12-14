import { Global, Module } from '@nestjs/common';
import { InvestmentsController } from './investments.controller';
import { InvestmentsService } from './investments.service';

@Global()
@Module({ controllers: [InvestmentsController], providers: [InvestmentsService], exports: [InvestmentsService] })
export class InvestmentsModule {}
