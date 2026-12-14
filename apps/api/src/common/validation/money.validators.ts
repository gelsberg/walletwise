import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsInt, Matches, Max, Min, registerDecorator, ValidationArguments } from 'class-validator';
import { parseDateOnly } from '../utils/period';

const MONEY_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;

interface MoneyOptions {
  /** Allow 0 (default false: must be > 0). */
  allowZero?: boolean;
}

/**
 * Money arrives as a JSON number or string and is normalised to a decimal string,
 * e.g. 33000 → "33000", "1499.5" → "1499.5". At most 12 integer digits and 2 decimals.
 */
export function IsMoney(options: MoneyOptions = {}) {
  return applyDecorators(
    Transform(({ value }) => (typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : value)),
    Matches(MONEY_PATTERN, { message: '$property must be a non-negative amount with at most 2 decimal places' }),
    (target: object, propertyName: string | symbol) => {
      registerDecorator({
        name: 'moneyPositive',
        target: target.constructor,
        propertyName: propertyName as string,
        validator: {
          validate(value: unknown) {
            if (typeof value !== 'string' || !MONEY_PATTERN.test(value)) return true; // handled by Matches
            return options.allowZero ? true : Number(value) > 0;
          },
          defaultMessage(args: ValidationArguments) {
            return `${args.property} must be greater than zero`;
          },
        },
      });
    },
  );
}

export function IsDateOnly() {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isDateOnly',
      target: target.constructor,
      propertyName: propertyName as string,
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          try {
            parseDateOnly(value);
            return true;
          } catch {
            return false;
          }
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} must be a valid date (YYYY-MM-DD)`;
        },
      },
    });
  };
}

export function IsYear() {
  return applyDecorators(Type(() => Number), IsInt(), Min(2000), Max(2100));
}

export function IsMonth() {
  return applyDecorators(Type(() => Number), IsInt(), Min(1), Max(12));
}
