import { Logger } from "@nestjs/common";
import { MailService } from "./mail.service";

describe("MailService", () => {
  it("logs the message when SMTP is not configured", async () => {
    const logged: unknown[] = [];
    jest.spyOn(Logger.prototype, "log").mockImplementation((message) => {
      logged.push(message);
    });
    const mail = new MailService({ get: () => undefined } as never);

    await expect(mail.send({
      to: "member@example.com",
      subject: "Join Moonrise",
      text: "https://localhost/accept-invite/token",
    })).resolves.toEqual({ delivered: false });

    expect(logged.join("\n")).toContain("https://localhost/accept-invite/token");
  });
});
