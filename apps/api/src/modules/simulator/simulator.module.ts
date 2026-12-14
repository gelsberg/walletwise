import { Global, Module } from '@nestjs/common';
import { SimulatorController } from './simulator.controller';
import { SimulatorService } from './simulator.service';

@Global()
@Module({ controllers: [SimulatorController], providers: [SimulatorService], exports: [SimulatorService] })
export class SimulatorModule {}
