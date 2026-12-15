import type { User, UserPreference } from '@prisma/client';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  onboardingCompleted: boolean;
  /** A "try with sample data" account, deleted at demoExpiresAt. */
  isDemo: boolean;
  demoExpiresAt: Date | null;
  createdAt: Date;
  preferences: {
    currency: string;
    locale: string;
    timezone: string;
    yearBasis: string;
  };
}

export function toPublicUser(user: User & { preference?: UserPreference | null }): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    emailVerified: Boolean(user.emailVerifiedAt),
    onboardingCompleted: Boolean(user.onboardingCompletedAt),
    isDemo: Boolean(user.demoExpiresAt),
    demoExpiresAt: user.demoExpiresAt,
    createdAt: user.createdAt,
    preferences: {
      currency: user.preference?.currency ?? 'INR',
      locale: user.preference?.locale ?? 'en-IN',
      timezone: user.preference?.timezone ?? 'Asia/Kolkata',
      yearBasis: user.preference?.yearBasis ?? 'CALENDAR',
    },
  };
}
