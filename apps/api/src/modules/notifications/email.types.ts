export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailSendResult {
  provider: string;
  messageId: string;
}

export interface IEmailProvider {
  readonly name: string;
  verifyConnection(): Promise<{ ok: boolean; details: string }>;
  sendEmail(message: EmailMessage): Promise<EmailSendResult>;
}
