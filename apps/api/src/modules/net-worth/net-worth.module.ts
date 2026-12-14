import { Global, Module } from '@nestjs/common';
import { NetWorthController } from './net-worth.controller';
import { NetWorthService } from './net-worth.service';

@Global()
@Module({ controllers: [NetWorthController], providers: [NetWorthService], exports: [NetWorthService] })
export class NetWorthModule {}
