import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { BudgetSimulationDto, SavingsSimulationDto } from './simulator.dto';
import { SimulatorService } from './simulator.service';

@Controller('simulator')
export class SimulatorController {
  constructor(private readonly simulator: SimulatorService) {}

  @Post('budget')
  @HttpCode(200)
  budget(@CurrentUser() user: AuthUser, @Body() dto: BudgetSimulationDto) {
    return this.simulator.budget(user.id, dto);
  }

  @Post('savings')
  @HttpCode(200)
  savings(@CurrentUser() user: AuthUser, @Body() dto: SavingsSimulationDto) {
    return this.simulator.savings(user.id, dto);
  }
}
