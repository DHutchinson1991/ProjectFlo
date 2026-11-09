import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as nodemailer from "nodemailer";

export interface OutboundMail {
  to: string;
  subject: string;
  text: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {}

  /** Sends when SMTP_HOST is set. Otherwise logs the message and reports that it was not delivered. */
  async send(message: OutboundMail): Promise<{ delivered: boolean }> {
    const host = this.config.get<string>("SMTP_HOST");
    if (!host) {
      this.logger.log(`Mail (no SMTP)\nTo: ${message.to}\nSubject: ${message.subject}\n${message.text}`);
      return { delivered: false };
    }

    const user = this.config.get<string>("SMTP_USER");
    const transport = nodemailer.createTransport({
      host,
      port: Number(this.config.get<string>("SMTP_PORT") ?? 587),
      secure: this.config.get<string>("SMTP_SECURE") === "true",
      auth: user
        ? { user, pass: this.config.get<string>("SMTP_PASS") ?? "" }
        : undefined,
    });

    await transport.sendMail({
      from: this.config.get<string>("MAIL_FROM") ?? "studio@localhost",
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
    return { delivered: true };
  }
}
