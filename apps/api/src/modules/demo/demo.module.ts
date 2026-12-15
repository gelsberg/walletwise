import { Global, Module } from '@nestjs/common';
import { ProfilesModule } from '../profiles/profiles.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { DemoService } from './demo.service';

@Global()
@Module({ imports: [ProfilesModule, TransactionsModule], providers: [DemoService], exports: [DemoService] })
export class DemoModule {}
