/**
 * Public contact details shown on the Contact page, the privacy policy and the cookie policy.
 *
 * Fill these in before launch. An empty value is never shown to visitors in production;
 * in development it appears as a dashed "not set" placeholder so it's easy to spot.
 */
export const SITE = {
  name: 'Walletwise',
  /** Legal name of the company or person that runs Walletwise. */
  operator: '',
  /** Where users write for help. */
  supportEmail: '',
  /** For privacy and data requests. Falls back to supportEmail when empty. */
  privacyEmail: '',
  /** Optional support phone number, e.g. "+91 98xxx xxxxx". */
  phone: '',
  /** Optional postal address. Use \n for line breaks. */
  address: '',
  /** When people can expect replies, e.g. "Monday to Friday, 10:00–18:00 IST". */
  supportHours: '',
  /** India (DPDP Act 2023): name of the person who handles privacy grievances. */
  grievanceOfficer: '',
  /** Shown at the top of both policies. Update whenever their text changes. */
  policiesUpdated: '8 December 2026',
} as const;

export const privacyContactEmail = SITE.privacyEmail || SITE.supportEmail;
