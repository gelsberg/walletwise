import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

/**
 * Argon2id password hashing (the @node-rs/argon2 default algorithm), using the
 * OWASP-recommended baseline parameters: 19 MiB memory, 2 iterations, 1 lane.
 */
@Injectable()
export class PasswordService {
  private readonly options = { memoryCost: 19456, timeCost: 2, parallelism: 1, outputLen: 32 };
  private dummyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return hash(password, this.options);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  /** Burn comparable time when the account does not exist, to blunt user enumeration by timing. */
  async verifyDummy(password: string): Promise<void> {
    this.dummyHash ??= this.hash('dummy-password-for-timing-1');
    await this.verify(await this.dummyHash, password);
  }
}
