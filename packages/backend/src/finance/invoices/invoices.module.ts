import { Module, forwardRef } from '@nestjs/common';
import { InvoicesService } from './invoices.service';
import { BookingCloseoutService } from './booking-closeout.service';
import { InvoicesController } from './invoices.controller';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { TasksModule } from '../../workflow/tasks/tasks.module';
import { NotificationsModule } from '../../platform/notifications/notifications.module';

@Module({
  imports: [forwardRef(() => TasksModule), NotificationsModule],
  controllers: [InvoicesController],
  providers: [InvoicesService, BookingCloseoutService, PrismaService],
  exports: [InvoicesService],
})
export class InvoicesModule { }
