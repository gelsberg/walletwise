import { Global, Module } from '@nestjs/common';
import { PortfolioController } from './portfolio.controller';
import { PortfolioService } from './portfolio.service';

@Global()
@Module({ controllers: [PortfolioController], providers: [PortfolioService], exports: [PortfolioService] })
export class PortfolioModule {}
