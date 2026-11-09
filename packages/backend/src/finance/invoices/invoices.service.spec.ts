import { Test, TestingModule } from '@nestjs/testing';
import { InvoicesService } from './invoices.service';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { InquiryTasksService } from '../../workflow/tasks/inquiry/services/inquiry-tasks.service';
import { BookingCloseoutService } from './booking-closeout.service';

describe('InvoicesService', () => {
  let service: InvoicesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvoicesService,
        { provide: PrismaService, useValue: {} },
        { provide: InquiryTasksService, useValue: {} },
        { provide: BookingCloseoutService, useValue: { withdrawIfDepositUnpaid: jest.fn() } },
      ],
    }).compile();

    service = module.get<InvoicesService>(InvoicesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
