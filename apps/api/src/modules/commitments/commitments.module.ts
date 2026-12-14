import { Global, Module } from '@nestjs/common';
import { CommitmentsController } from './commitments.controller';
import { CommitmentsService } from './commitments.service';

@Global()
@Module({ controllers: [CommitmentsController], providers: [CommitmentsService], exports: [CommitmentsService] })
export class CommitmentsModule {}
