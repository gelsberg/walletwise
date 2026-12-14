import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CategoryKind } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

class ListCategoriesQuery {
  @IsOptional()
  @IsEnum(CategoryKind)
  kind?: CategoryKind;
}

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListCategoriesQuery) {
    return this.categories.list(user.id, query.kind);
  }

  @Get('suggest')
  async suggest(@CurrentUser() user: AuthUser, @Query('q') q?: string) {
    return { suggestion: typeof q === 'string' ? await this.categories.suggest(user.id, q) : null };
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCategoryDto) {
    return this.categories.create(user.id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCategoryDto) {
    return this.categories.update(user.id, id, dto);
  }

  @Delete(':id')
  async archive(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.categories.archive(user.id, id);
    return { success: true };
  }
}
