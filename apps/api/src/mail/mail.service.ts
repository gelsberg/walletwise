import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';
import { AppConfig } from '../config/app-config.service';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Sends transactional email over SMTP. Without SMTP configuration (development),
 * messages are written to the server log instead so flows remain testable.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter?: Transporter;
  /** Last messages (development/test only) — lets e2e tests read links without SMTP. */
  readonly outbox: MailMessage[] = [];

  constructor(private readonly config: AppConfig) {
    const host = config.get('SMTP_HOST');
    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port: config.get('SMTP_PORT'),
        secure: config.get('SMTP_PORT') === 465,
        auth: config.get('SMTP_USER')
          ? { user: config.get('SMTP_USER'), pass: config.get('SMTP_PASSWORD') }
          : undefined,
      });
    }
  }

  get isConfigured(): boolean {
    return Boolean(this.transporter);
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.config.isProduction) {
      this.outbox.push(message);
      if (this.outbox.length > 50) this.outbox.shift();
    }
    if (!this.transporter) {
      if (this.config.isProduction) {
        // Never write tokens/links to production logs.
        this.logger.warn(`SMTP is not configured; email "${message.subject}" was not sent`);
      } else if (this.config.get('NODE_ENV') !== 'test') {
        this.logger.log(`[dev mail] To: ${message.to} | ${message.subject}\n${message.text}`);
      }
      return;
    }
    try {
      await this.transporter.sendMail({ from: this.config.get('SMTP_FROM'), ...message });
    } catch (error) {
      this.logger.error(`Failed to send "${message.subject}": ${(error as Error).message}`);
    }
  }
}
