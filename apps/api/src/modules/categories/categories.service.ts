import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Category, CategoryKind } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';
import { SYSTEM_CATEGORIES } from './system-categories';

@Injectable()
export class CategoriesService implements OnModuleInit {
  private readonly logger = new Logger(CategoriesService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Idempotently provision the built-in categories so every environment has them. */
  async onModuleInit(): Promise<void> {
    await this.ensureSystemCategories();
  }

  async ensureSystemCategories(): Promise<void> {
    for (const c of SYSTEM_CATEGORIES) {
      await this.prisma.category.upsert({
        where: { id: c.id },
        create: { ...c, userId: null },
        update: { name: c.name, kind: c.kind, icon: c.icon, color: c.color, isEssential: c.isEssential, sortOrder: c.sortOrder },
      });
    }
    this.logger.log(`System categories ready (${SYSTEM_CATEGORIES.length})`);
  }

  list(userId: string, kind?: CategoryKind): Promise<Category[]> {
    return this.prisma.category.findMany({
      where: { OR: [{ userId: null }, { userId }], archivedAt: null, ...(kind ? { kind } : {}) },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  /** A category the user may use: a system category or one of their own. */
  async getUsable(userId: string, categoryId: string, expectedKind?: CategoryKind): Promise<Category> {
    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, OR: [{ userId: null }, { userId }] },
    });
    if (!category) throw new NotFoundException('Category not found');
    if (expectedKind && category.kind !== expectedKind) {
      throw new BadRequestException(`Category "${category.name}" cannot be used here`);
    }
    return category;
  }

  async create(userId: string, dto: CreateCategoryDto): Promise<Category> {
    const base = dto.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 30) || 'custom';
    let slug = `custom_${base}`;
    for (let i = 2; await this.prisma.category.findFirst({ where: { userId, slug } }); i++) {
      slug = `custom_${base}_${i}`;
    }
    return this.prisma.category.create({
      data: {
        userId,
        slug,
        name: dto.name,
        kind: dto.kind,
        icon: dto.icon ?? 'tag',
        color: dto.color ?? '#64748b',
        isEssential: dto.isEssential ?? false,
        sortOrder: 500,
      },
    });
  }

  async update(userId: string, id: string, dto: UpdateCategoryDto): Promise<Category> {
    await this.getOwned(userId, id);
    return this.prisma.category.update({ where: { id }, data: dto });
  }

  /** Custom categories are archived (not deleted) so historical records keep their labels. */
  async archive(userId: string, id: string): Promise<void> {
    await this.getOwned(userId, id);
    await this.prisma.category.update({ where: { id }, data: { archivedAt: new Date() } });
  }

  private async getOwned(userId: string, id: string): Promise<Category> {
    const category = await this.prisma.category.findFirst({ where: { id, userId } });
    if (!category) throw new NotFoundException('Category not found (built-in categories cannot be changed)');
    return category;
  }
}
