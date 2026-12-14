import { Module } from '@nestjs/common';
import { AssistantToolsService } from './assistant-tools.service';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';

@Module({ controllers: [AssistantController], providers: [AssistantService, AssistantToolsService] })
export class AssistantModule {}
