import { Injectable } from '@nestjs/common';
import { UserPreference, UserProfile } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CommitmentsService } from '../commitments/commitments.service';
import { SalaryService } from '../salary/salary.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { OnboardingDto, UpdatePreferencesDto, UpdateProfileDto } from './dto/profile.dto';

@Injectable()
export class ProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly salary: SalaryService,
    private readonly commitments: CommitmentsService,
    private readonly goals: SavingsGoalsService,
    private readonly audit: AuditService,
  ) {}

  async getProfile(userId: string) {
    const profile = await this.prisma.userProfile.upsert({ where: { userId }, create: { userId }, update: {} });
    return this.profileView(profile);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      create: { userId, ...dto },
      update: dto,
    });
    return this.profileView(profile);
  }

  async getPreferences(userId: string): Promise<UserPreference> {
    return this.prisma.userPreference.upsert({ where: { userId }, create: { userId }, update: {} });
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto): Promise<UserPreference> {
    return this.prisma.userPreference.upsert({ where: { userId }, create: { userId, ...dto }, update: dto });
  }

  async onboardingStatus(userId: string) {
    const [user, salaryCount, commitmentCount, goalCount] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { onboardingCompletedAt: true } }),
      this.prisma.salaryRecord.count({ where: { userId } }),
      this.prisma.commitment.count({ where: { userId, archivedAt: null } }),
      this.prisma.savingsGoal.count({ where: { userId } }),
    ]);
    return {
      completed: Boolean(user.onboardingCompletedAt),
      completedAt: user.onboardingCompletedAt,
      hasSalary: salaryCount > 0,
      commitmentCount,
      goalCount,
    };
  }

  /** Saves the whole wizard atomically: either every answer is stored, or none is. */
  async completeOnboarding(userId: string, dto: OnboardingDto) {
    let createdSalary: { year: number; month: number } | null = null;
    await this.prisma.$transaction(
      async (tx) => {
        if (dto.name) await tx.user.update({ where: { id: userId }, data: { name: dto.name } });
        if (dto.profile) {
          await tx.userProfile.upsert({ where: { userId }, create: { userId, ...dto.profile }, update: dto.profile });
        }
        if (dto.currency) {
          await tx.userPreference.upsert({
            where: { userId },
            create: { userId, currency: dto.currency },
            update: { currency: dto.currency },
          });
        }
        if (dto.salary) {
          const exists = await tx.salaryRecord.findUnique({
            where: { userId_year_month: { userId, year: dto.salary.year, month: dto.salary.month } },
          });
          if (!exists) {
            await this.salary.create(userId, dto.salary, tx);
            createdSalary = { year: dto.salary.year, month: dto.salary.month };
          }
        }
        for (const commitment of dto.commitments ?? []) await this.commitments.create(userId, commitment, tx);
        for (const goal of dto.goals ?? []) await this.goals.create(userId, goal, tx);
        await tx.user.update({ where: { id: userId }, data: { onboardingCompletedAt: new Date() } });
        await this.audit.log('onboarding.completed', userId, undefined, undefined, tx);
      },
      { timeout: 20000 },
    );
    return { ...(await this.onboardingStatus(userId)), salaryCreatedFor: createdSalary };
  }

  private profileView(p: UserProfile) {
    const { id: _id, userId: _userId, ...rest } = p;
    return rest;
  }
}
