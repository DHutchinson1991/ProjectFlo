import { Test, TestingModule } from "@nestjs/testing";
import { UserAccountsController } from "./user-accounts.controller";
import { UserAccountsService } from "./user-accounts.service";
import { AuditService } from "../../audit/audit.service";

describe("UserAccountsController", () => {
  let controller: UserAccountsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserAccountsController],
      providers: [
        { provide: UserAccountsService, useValue: {} },
        { provide: AuditService, useValue: { log: jest.fn() } },
      ],
    }).compile();

    controller = module.get<UserAccountsController>(UserAccountsController);
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });
});
