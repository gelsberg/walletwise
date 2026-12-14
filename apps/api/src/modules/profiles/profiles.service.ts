import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, UserPreference, UserProfile } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { GeoService } from '../geo/geo.service';
import { CommitmentsService } from '../commitments/commitments.service';
import { SalaryService } from '../salary/salary.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { OnboardingDto, UpdatePreferencesDto, UpdateProfileDto } from './dto/profile.dto';
import { checkDateOfBirth, normalizePhone } from './profile-rules';

/** Plain column values, valid for both create and update. */
type ProfileData = Omit<Prisma.UserProfileUncheckedCreateInput, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;

@Injectable()
export class ProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly salary: SalaryService,
    private readonly commitments: CommitmentsService,
    private readonly goals: SavingsGoalsService,
    private readonly audit: AuditService,
    private readonly geo: GeoService,
  ) {}

  async getProfile(userId: string) {
    const profile = await this.prisma.userProfile.upsert({ where: { userId }, create: { userId }, update: {} });
    return this.profileView(profile);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const data = await this.profileData(userId, dto);
    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    return this.profileView(profile);
  }

  async getPreferences(userId: string): Promise<UserPreference> {
    return this.prisma.userPreference.upsert({ where: { userId }, create: { userId }, update: {} });
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto): Promise<UserPreference> {
    const data = { ...dto };
    if (dto.budgetAlertLevels) {
      data.budgetAlertLevels = [...new Set(dto.budgetAlertLevels)].sort((a, b) => a - b);
      data.budgetThresholdPercent = data.budgetAlertLevels[0];
    }
    if (dto.dashboardOrder) data.dashboardOrder = [...new Set(dto.dashboardOrder)];
    if (dto.dashboardHidden) data.dashboardHidden = [...new Set(dto.dashboardHidden)];
    return this.prisma.userPreference.upsert({ where: { userId }, create: { userId, ...data }, update: data });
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
          const data = await this.profileData(userId, dto.profile, tx);
          await tx.userProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data });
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

  /**
   * Validates and normalises profile input: derives ageRange from dateOfBirth, checks country/state
   * against the geo data (storing the state's display name), and stores phone numbers as E.164.
   */
  private async profileData(userId: string, dto: UpdateProfileDto, db: Prisma.TransactionClient = this.prisma): Promise<ProfileData> {
    const { dateOfBirth, country, stateCode, phone, ...rest } = dto;
    const data: ProfileData = { ...rest };

    if (dateOfBirth === null) {
      data.dateOfBirth = null;
      data.ageRange = null;
    } else if (dateOfBirth !== undefined) {
      const dob = checkDateOfBirth(dateOfBirth);
      if ('error' in dob) throw new BadRequestException(dob.error);
      data.dateOfBirth = dob.date;
      data.ageRange = dob.ageRange;
    }

    if (country !== undefined) {
      if (!(await this.geo.getCountry(country))) throw new BadRequestException('Choose a country from the list');
      data.country = country;
    }
    if (stateCode === null) {
      data.stateCode = null;
      data.state = null;
    } else if (stateCode !== undefined) {
      const inCountry = country ?? (await db.userProfile.findUnique({ where: { userId }, select: { country: true } }))?.country ?? 'IN';
      const state = await this.geo.getState(inCountry, stateCode);
      if (!state) throw new BadRequestException('Choose a state from the list');
      data.stateCode = state.code;
      data.state = state.name;
    } else if (country !== undefined) {
      // A new country invalidates a state that belonged to the old one.
      const current = await db.userProfile.findUnique({ where: { userId }, select: { country: true } });
      if (current && current.country !== country) {
        data.stateCode = null;
        data.state = null;
      }
    }

    if (phone === null || phone?.trim() === '') data.phone = null;
    else if (phone !== undefined) {
      const e164 = normalizePhone(phone);
      if (!e164) throw new BadRequestException('Enter a valid phone number');
      data.phone = e164;
    }
    return data;
  }

  private profileView(p: UserProfile) {
    const { id: _id, userId: _userId, dateOfBirth, ...rest } = p;
    return { ...rest, dateOfBirth: dateOfBirth ? dateOfBirth.toISOString().slice(0, 10) : null };
  }
}
